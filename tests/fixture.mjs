import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ts from "typescript";

export const load = createRequire(import.meta.url);
load.extensions[".ts"] = (module, path) => {
  const { outputText } = ts.transpileModule(readFileSync(path, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  module._compile(outputText, path);
};
const { project } = load("../shared/switchboard.ts");
const { Store } = load("../server/store.ts");
const { Host } = load("../server/host.ts");

export function fixture(t) {
  const home = mkdtempSync(join(tmpdir(), "switchboard-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const root = join(home, "bot");
  mkdirSync(root);
  const store = new Store(home);
  const agent = { id: "bot-id", cwd: root, status: "idle" };
  const route = { peer: "browser", address: "owner" };
  const p = project.parse({ project: "atlas", roots: [root], agents: [{ address: "bot", agentId: agent.id, prompt: true }],
    inbound: [route], outbound: [route], mode: "full", tools: [], dispatch: "", actions: false });
  const credentials = { id: "host", name: "studio", url: "https://example.invalid", key: "YQ==", token: "never-rpc", privateKey: {} };
  store.update({ credentials, projects: [p] });
  const base = { kind: "browser", key: "YQ==", name: "phone", platform: "test", seen: 1, online: true,
    description: "", tags: [], endpoints: [], projects: { atlas: "full" } };
  const state = { endpointReadOnly: true, self: { ...base, projects: { ...base.projects }, id: "host", kind: "host", endpoints: [{ project: "atlas", address: "bot", title: "Bot", capabilities: [] }] },
    peers: [{ ...base, id: "browser" }, { ...base, id: "other" }] };
  const packet = (seq, overrides = {}) => ({ seq, id: `id${seq}`, thread: `id${seq}`, project: "atlas", from: "browser", source: "owner",
    to: "host", target: "bot", created: Date.now(), expires: Date.now() + 60000, body: { title: "Work", text: "Question" },
    delivered: false, kind: "ask", ...overrides });
  const queued = [], sent = [], acks = [];
  const api = { agents: { list: async () => ({ entries: [{ agent: { ...agent, status: "idle" } }], pageInfo: {} }), ref: id => {
    assert.equal(id, agent.id);
    return { refresh: async () => ({ agent }), send: async (...args) => { queued.push(args); } };
  } } };
  const client = { state: async () => state, inbox: async () => [], ack: async ids => { acks.push(ids); }, send: async input => {
    sent.push(input);
    return packet(sent.length, { ...input, from: "host", thread: input.thread || `id${sent.length}` });
  } };
  const session = { store, client, state, check: () => {} };
  const host = new Host(store);
  host.client = client;
  return { home, root, store, p, agent, route, packet, queued, sent, acks, api, client, session, state, host };
}
