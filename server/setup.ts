import { lstatSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { changeRpc } from "../shared/switchboard";
import type { Host } from "./host";
import { report } from "./log";

export async function finishSetup(host: Host): Promise<void> {
  const dir = join(host.store.dir, "setup");
  const request = join(dir, "request");
  try {
    const folder = lstatSync(dir, { throwIfNoEntry: false });
    if (!folder?.isDirectory() || (process.getuid && (folder.uid !== process.getuid() || folder.mode & 0o077))) return;
    const file = lstatSync(request, { throwIfNoEntry: false });
    if (!file?.isFile() || file.size > 2048 || Date.now() - file.mtimeMs > 60000) return;
    const input = readFileSync(request, "utf8");
    unlinkSync(request);
    const { revision, change } = changeRpc.input.parse({ revision: host.store.current.revision, change: JSON.parse(input) });
    if (change.action !== "pair") throw new Error("Expected a pairing request");
    const { view, error } = await host.change(revision, change);
    const status = error || !view.device ? "failed" : view.status === "Awaiting approval" ? "pending" : "paired";
    writeFileSync(join(dir, "status"), status, { flag: "wx", mode: 0o600 });
    renameSync(join(dir, "status"), join(dir, "result"));
  } catch (error) {
    report("Setup pairing failed", error);
  }
}
