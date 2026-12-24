import { createHash, randomUUID } from "node:crypto";
import { existsSync, lstatSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { z } from "zod";
import type { connect, Event, State } from "./device.js";

const snapshot = z.object({
  project: z.string(), itemId: z.string(), revision: z.number().int().positive(), status: z.string(),
  title: z.string(), text: z.string(), owner: z.string().optional(), history: z.array(z.string()).optional(),
  url: z.string().optional(), ref: z.string().optional(), actions: z.boolean().default(false),
});
const board = z.object({ items: z.array(snapshot), updatedAt: z.number() });
const marker = z.record(z.string(), z.object({ revision: z.number(), actions: z.boolean().optional(), at: z.number() }));

function root(): string {
  return join(process.env.PASEO_HOME || join(homedir(), ".paseo"), "plugin-data", "paseo-dispatch", "switchboard");
}

function checkDirectory(dir: string): void {
  const stat = lstatSync(dir);
  if (!stat.isDirectory() || (process.getuid && (stat.uid !== process.getuid() || (stat.mode & 0o077)))) {
    throw new Error("Dispatch sync folder must be private.");
  }
}

function readBoard(): z.infer<typeof board> {
  const dir = root();
  checkDirectory(dir);
  const file = join(dir, "board.json");
  if (!lstatSync(file).isFile()) throw new Error("Invalid Dispatch export.");
  const data = board.parse(JSON.parse(readFileSync(file, "utf8")));
  if (Math.abs(Date.now() - data.updatedAt) > 40_000) throw new Error("Dispatch sync is stale.");
  return data;
}

function write(file: string, data: unknown): void {
  const temp = file + "." + randomUUID() + ".tmp";
  try {
    writeFileSync(temp, JSON.stringify(data), { mode: 0o600, flag: "wx", flush: true });
    renameSync(temp, file);
  } finally {
    rmSync(temp, { force: true });
  }
}

function threadFor(host: string, project: string, itemId: string): string {
  return createHash("sha256").update(JSON.stringify([host, project, itemId])).digest("hex");
}

export async function syncDispatch(client: ReturnType<typeof connect>, state: State,
    projects: Record<string, string>, dir: string, allowActions: (project: string, peer: string) => boolean): Promise<void> {
  const mappings = Object.entries(projects);
  if (!mappings.length) return;
  const { items } = readBoard();
  const file = join(dir, "dispatch-sync.json");
  const sent = existsSync(file) ? marker.parse(JSON.parse(readFileSync(file, "utf8"))) : {};
  const active = new Set<string>();
  for (const [project, local] of mappings) {
    if (state.self.projects[project] !== "full") continue;
    for (const peer of state.peers) {
      if (peer.kind !== "browser" || !Object.hasOwn(peer.projects, project)) continue;
      for (const item of items) {
        if (item.project !== local) continue;
        const { project: _, ...body } = item;
        const thread = threadFor(state.self.id, project, item.itemId);
        const key = peer.id + ":" + thread;
        active.add(key);
        body.actions = item.actions && allowActions(project, peer.id);
        if (sent[key]?.revision === item.revision && sent[key].actions === body.actions &&
            Date.now() - sent[key].at < 5 * 86400000) continue;
        await client.send({ to: peer.id, project, source: "owner", target: "owner", thread, body,
          kind: body.status === "decision" ? "decision" : "dispatch" });
        sent[key] = { revision: item.revision, actions: body.actions, at: Date.now() };
        write(file, sent);
      }
    }
  }
  const stale = Object.keys(sent).filter(key => !active.has(key));
  if (stale.length) {
    for (const key of stale) delete sent[key];
    write(file, sent);
  }
}

export async function dispatchAction(event: Event, projects: Record<string, string>): Promise<void> {
  const { action, itemId, revision, note } = event.body;
  if (!Object.hasOwn(projects, event.project) || event.kind !== "action" || event.target !== "owner" ||
      event.source !== "owner" || !itemId || !revision || (action !== "done" && action !== "answer") ||
      event.thread !== threadFor(event.to, event.project, itemId)) throw new Error("Unknown Dispatch action.");
  const project = projects[event.project];
  if (!readBoard().items.some(i => i.project === project && i.itemId === itemId && i.revision === revision)) {
    throw new Error("Dispatch item changed. Refresh and retry.");
  }
  const requests = join(root(), "requests");
  const replies = join(root(), "replies");
  checkDirectory(requests);
  checkDirectory(replies);
  const name = randomUUID() + ".json";
  const path = join(replies, name);
  const request = join(requests, name);
  write(request, { project, itemId, revision, action, note });
  try {
    for (let attempt = 0; attempt < 50; attempt++) {
      await wait(150);
      if (!existsSync(path)) continue;
      const reply = z.object({ ok: z.boolean(), error: z.string().optional() }).parse(JSON.parse(readFileSync(path, "utf8")));
      if (!reply.ok) throw new Error(reply.error || "Dispatch rejected the change.");
      return;
    }
    throw new Error("Change unconfirmed. Check Dispatch before retrying.");
  } finally {
    rmSync(request, { force: true });
    rmSync(path, { force: true });
  }
}
