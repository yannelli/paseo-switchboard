import { randomUUID } from "node:crypto";
import { chmodSync, lstatSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { priority, entry, profile, project, projectRules, sshJob } from "../shared/switchboard";
import type { Credentials, Event, Workspace, Chat } from "./device.js";

const record = entry.extend({
  priority: priority.optional(), agentId: z.string().nullable(), seq: z.number(), remote: z.custom<Event>().optional(), action: z.custom<Event>().optional(),
});
export type RecordEntry = z.infer<typeof record>;
const database = z.object({
  agentRules: z.array(projectRules).max(64).default([]),
  ssh: z.array(sshJob).max(64).default([]),
  credentials: z.custom<Credentials>().nullable(), revision: z.number(), paused: z.boolean(),
  profile, projects: z.array(project), entries: z.array(record), cursor: z.number(), acks: z.array(z.string()),
  limits: z.array(z.object({ agentId: z.string(), at: z.number(), inbound: z.boolean(), thread: z.string() })),
});
type Data = z.infer<typeof database>;

export function initial(revision = 0): Data {
  return { agentRules: [], ssh: [], credentials: null, revision, paused: false, projects: [], entries: [], cursor: 0, acks: [], limits: [],
    profile: { description: "", tags: [], notes: "", instructions: "" } };
}

export class Store {
  readonly dir: string;
  chats: Chat[] = [];
  workspaces: Workspace[] = [];
  readonly opened = new Map<string, { project: string; address: string; title: string; workspace?: string; provider?: string; status: "running" | "idle" }>();
  private readonly path: string;
  private data: Data;

  constructor(home = process.env.PASEO_HOME || join(homedir(), ".paseo")) {
    this.dir = join(home, "plugin-data", "paseo-switchboard");
    mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    const dir = lstatSync(this.dir);
    if (!dir.isDirectory() || (process.getuid && dir.uid !== process.getuid())) {
      throw new Error("Switchboard needs a private data folder.");
    }
    // Paseo creates plugin-data/<id> with the default umask before this runs, and mkdirSync keeps an existing mode.
    if (process.getuid && dir.mode & 0o077) chmodSync(this.dir, 0o700);
    this.path = join(this.dir, "host.json");
    try {
      const file = lstatSync(this.path);
      if (!file.isFile() || (process.getuid && (file.uid !== process.getuid() || file.mode & 0o077))) {
        throw new Error("Switchboard needs a private host file.");
      }
      this.data = database.parse(JSON.parse(readFileSync(this.path, "utf8")));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      this.data = initial();
    }
  }

  get current(): Readonly<Data> { return this.data; }

  update(change: Partial<Data>): void {
    const data = { ...this.data, ...change };
    const now = Date.now();
    data.entries = data.entries.filter(e => e.expires > now).slice(-500);
    data.limits = data.limits.filter(limit => limit.at > now - 3600000);
    const temp = this.path + "." + randomUUID();
    try {
      writeFileSync(temp, JSON.stringify(data), { mode: 0o600, flag: "wx", flush: true });
      renameSync(temp, this.path);
      this.data = data;
    } finally {
      rmSync(temp, { force: true });
    }
  }

  setStatus(id: string, status: RecordEntry["status"]): void {
    this.update({ entries: this.data.entries.map(e => e.id === id ? { ...e, status, action: undefined, remote: undefined } : e) });
  }
}
