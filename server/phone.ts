import { randomUUID } from "node:crypto";
import { existsSync, lstatSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { fingerprint } from "./device.js";
import { report } from "./log";
import type { Client } from "./messages";
import type { Store } from "./store";

const snapshot = z.object({
  fingerprint: z.string().regex(/^[A-F0-9]{20}$/), version: z.uuid(),
  board: z.looseObject({ items: z.array(z.looseObject({
    id: z.string(), status: z.string(), revision: z.number().int().positive(),
  })) }),
  receipt: z.object({ id: z.uuid(), ok: z.boolean() }).optional(),
});
const edit = z.strictObject({ id: z.uuid(), version: z.uuid(), expires: z.number().int(), change: z.unknown() });

function read(dir: string) {
  const file = join(dir, "snapshot.json");
  if (!existsSync(file)) return;
  const folder = lstatSync(dir);
  const info = lstatSync(file);
  if (!folder.isDirectory() || !info.isFile() || info.size > 6_000_000 ||
    (process.getuid && [folder, info].some(s => s.uid !== process.getuid!() || s.mode & 0o077))) {
    throw new Error("Invalid phone snapshot.");
  }
  if (Math.abs(Date.now() - info.mtimeMs) > 8000) return;
  return snapshot.parse(JSON.parse(readFileSync(file, "utf8")));
}

function deliver(dir: string, value: unknown): void {
  const file = join(dir, "edit.json");
  if (existsSync(file)) throw new Error("Phone edit pending.");
  const temp = file + "." + randomUUID();
  try {
    writeFileSync(temp, JSON.stringify(value), { mode: 0o600, flag: "wx", flush: true });
    renameSync(temp, file);
  } finally {
    rmSync(temp, { force: true });
  }
}

// Intentionally independent of project mappings, inbox, agent discovery and prompting.
export class PhoneRelay {
  private timer?: ReturnType<typeof setInterval>;
  private active?: Client;
  private inbox = new Set<string>();
  private stopped = false;

  start(store: Store, getClient: () => Client | undefined): void {
    let running = false;
    this.timer = setInterval(async () => {
      if (running) return;
      running = true;
      try { await this.sync(store, getClient); }
      catch (error) { report("Dispatch phone sync failed", error); }
      finally { running = false; }
    }, 2000);
  }

  stop(): void {
    this.stopped = true;
    clearInterval(this.timer);
  }

  async sync(store: Store, getClient: () => Client | undefined): Promise<void> {
    const client = getClient();
    const dir = join(store.dir, "..", "paseo-dispatch", "phone");
    const local = client && !store.current.paused && !this.stopped ? read(dir) : undefined;
    if (!local || !client) {
      if (this.active) {
        await this.active.dispatch({ fingerprint: "" });
        this.active = undefined;
        this.inbox.clear();
      }
      return;
    }
    const { fingerprint: pin, version, board, receipt } = local;
    const valid = () => !this.stopped && client === getClient() && !store.current.paused &&
      read(dir)?.version === version;
    const previous = this.active;
    this.active = client;
    const state = await client.dispatch({ fingerprint: pin });
    if (!state.key) return;
    if (await fingerprint(state.key) !== pin) throw new Error("Wrong phone.");
    const box = await client.dispatchBox(state.key, version);
    if (state.edit && state.version === version) {
      const request = edit.parse(await box.open("edit", state.edit));
      if (valid() && request.version === version && request.expires > Date.now()) deliver(dir, request);
      return;
    }
    const inbox = new Set(board.items.filter(i => i.status === "inbox" || i.status === "decision")
      .map(i => i.id + ":" + i.revision));
    if (state.version !== version) {
      const payload = await box.seal("board", { board, receipt });
      if (!valid()) return;
      const notify = previous === client && !!state.version && [...inbox].some(k => !this.inbox.has(k));
      const reply = await client.dispatch({ fingerprint: pin, version, board: payload, notify });
      // An edit sent during the upload targets the old board and cannot be applied.
      if (reply.edit) report("Dispatch edit superseded", null);
    }
    this.inbox = inbox;
  }
}
