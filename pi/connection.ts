import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import type { Connection } from "./switchboard.ts";

export function settingsFile(): string {
  const dir = process.env.PI_CODING_AGENT_DIR?.trim() || "~/.pi/agent";
  const root = dir === "~" || dir.startsWith("~/") ? join(homedir(), dir.slice(1)) : dir;
  return join(root, "ext", "switchboard", "connection.json");
}

export function loadConnection(file: string): { origin: string; token: string } | undefined {
  try {
    const data = JSON.parse(readFileSync(file, "utf8"));
    if (typeof data.origin !== "string" || !validToken(data.token)) throw new Error("Invalid Switchboard settings.");
    return { origin: data.origin, token: data.token };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}

export function validToken(value: unknown): value is string {
  return typeof value === "string" && /^sb1_[A-Za-z0-9_-]{43}$/.test(value);
}

export function saveConnection(file: string, next: Connection): void {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const temp = file + "." + randomUUID();
  writeFileSync(temp, JSON.stringify({ origin: next.url.origin, token: next.token }), { mode: 0o600, flag: "wx" });
  try {
    renameSync(temp, file);
  } catch (error) {
    unlinkSync(temp);
    throw error;
  }
}

export async function checkConnection({ url, token }: Connection): Promise<string | undefined> {
  try {
    const response = await fetch(new URL("/mcp", url), {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(10000),
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-11-25" } }),
    });
    if (response.status === 401) return "Token rejected. Copy a valid agent token.";
    if (response.status === 403) return "Access denied. Check whether the token is paused.";
    if (response.status === 409) return "Approve the token in Agent tokens and try again.";
    if (response.status === 503) return "Hub unavailable. Check whether the hub is locked.";
    if (response.ok) {
      const data = await response.json() as { result?: { serverInfo?: { name?: string } } };
      if (data?.result?.serverInfo?.name === "switchboard") return;
    }
  } catch {
    return "Couldn’t connect. Check the hub URL and try again.";
  }
  return "This URL didn’t return a Switchboard hub.";
}
