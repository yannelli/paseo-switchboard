import { randomUUID } from "node:crypto";
import { existsSync, lstatSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { fingerprint } from "./device.js";
import { report } from "./log";
import type { Client } from "./messages";
import type { Store } from "./store";

const lease = z.strictObject({ fingerprint: z.string().regex(/^[A-F0-9]{20}$/), version: z.uuid() });
const snapshot = z.object({
  ...lease.shape,
  board: z.looseObject({ items: z.array(z.looseObject({
    id: z.string(), status: z.string(), revision: z.number().int().positive(),
  })) }),
  receipt: z.object({ id: z.uuid(), ok: z.boolean() }).optional(),
});
const edit = z.strictObject({ id: z.uuid(), version: z.uuid(), expires: z.number().int(), change: z.unknown() });

function readLease(dir: string) {
  const marker = join(dir, "lease.json");
  const file = join(dir, "snapshot.json");
  if (!existsSync(marker) || !existsSync(file)) return;
  const folder = lstatSync(dir);
  const info = lstatSync(file);
  const heartbeat = lstatSync(marker);
  if (!folder.isDirectory() || !info.isFile() || info.size > 6_000_000 ||
      !heartbeat.isFile() || heartbeat.size > 256 ||
      (process.getuid && [folder, info, heartbeat].some(s => s.uid !== process.getuid!() || s.mode & 0o077))) {
    throw new Error("Invalid phone snapshot.");
  }
  if (Math.abs(Date.now() - heartbeat.mtimeMs) > 8000) return;
  return lease.parse(JSON.parse(readFileSync(marker, "utf8")));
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
    const local = client && !store.current.paused && !this.stopped ? readLease(dir) : undefined;
    if (!local || !client) {
      if (this.active) {
        await this.active.dispatch({ fingerprint: "" });
        this.active = undefined;
        this.inbox.clear();
      }
      return;
    }
    const { fingerprint: pin, version } = local;
    const valid = () => {
      const latest = readLease(dir);
      return !this.stopped && client === getClient() && !store.current.paused &&
        latest?.version === version && latest.fingerprint === pin;
    };
    const previous = this.active;
    this.active = client;
    const state = await client.dispatch({ fingerprint: pin });
    if (!state.key || (state.version === version && !state.edit)) return;
    if (await fingerprint(state.key) !== pin) throw new Error("Wrong phone.");
    const box = await client.dispatchBox(state.key, version);
    if (state.edit && state.version === version) {
      const request = edit.parse(await box.open("edit", state.edit));
      if (valid() && request.version === version && request.expires > Date.now()) deliver(dir, request);
      return;
    }
    if (!valid()) return;
    const data = snapshot.parse(JSON.parse(readFileSync(join(dir, "snapshot.json"), "utf8")));
    if (data.version !== version || data.fingerprint !== pin) return;
    const { board, receipt } = data;
    const inbox = new Set(board.items.filter(i => i.status === "inbox" || i.status === "decision")
      .map(i => i.id + ":" + i.revision));
    const payload = await box.seal("board", { board, receipt });
    if (!valid()) return;
    const notify = previous === client && !!state.version && [...inbox].some(k => !this.inbox.has(k));
    const reply = await client.dispatch({ fingerprint: pin, version, board: payload, notify });
    // An edit sent during the upload targets the old board and cannot be applied.
    if (reply.edit) report("Dispatch edit superseded", null);
    this.inbox = inbox;
  }
}
