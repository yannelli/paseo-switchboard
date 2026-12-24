import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ts from "typescript";

const load = createRequire(import.meta.url);
load.extensions[".ts"] = (module, path) => {
  const { outputText } = ts.transpileModule(readFileSync(path, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  module._compile(outputText, path);
};
const { validateProject, authorizeActor, allowedTools, dispatchState, routeAllowed } = load("../server/access.ts");
const { project } = load("../shared/switchboard.ts");
const { Store } = load("../server/store.ts");
const { Host } = load("../server/host.ts");
const { receive } = load("../server/receive.ts");
const { transmit, ingest } = load("../server/messages.ts");
const { attachAgents } = load("../server/agents.ts");

const { inbox, canReply, targets } = load("../client/threads.ts");

test("queue groups by exact route and filters by project, search and work", () => {
  const row = { thread: "one", address: "owner", project: "atlas", local: "owner", incoming: true, peer: "east",
    created: 1, text: "Check the phone", title: "Review layout", kind: "ask" };
  const data = { peers: [{ id: "east", name: "Studio" }], entries: [row,
    { ...row, incoming: false, created: 2, kind: "reply", text: "Tested" },
    { ...row, kind: "message", project: "other", created: 3 },
    { ...row, kind: "message", address: "tester", created: 4 },
    { ...row, thread: "two", kind: "delegate", created: 5 }] };
  const groups = inbox(data, "atlas", "studio LAYOUT", false);
  assert.deepEqual(groups.map(g => g.title), ["Requests", "Messages", "Sent"]);
  assert.equal(groups.at(-1).threads[0].rows.length, 2);
  assert.equal(inbox(data, "", "", true).length, 2);
  assert.equal(inbox(data, "", "absent", false).length, 0);
  assert.equal(inbox({ ...data, peers: [] }, "", "", false).length, 0);
});

test("compose and reply require a current route and an open owner conversation", () => {
  const route = { peer: "east", address: "owner" };
  const data = { self: { projects: { atlas: "full" } }, peers: [{ id: "east", name: "Studio", projects: { atlas: "read" } }],
    projects: [{ project: "atlas", mode: "full", inbound: [route], outbound: [route] }] };
  const row = { ...route, project: "atlas", incoming: true, local: "owner", kind: "ask" };
  assert.equal(canReply(data, row), true);
  for (const patch of [{ kind: "result" }, { incoming: false }, { local: "bot" }]) {
    assert.equal(canReply(data, { ...row, ...patch }), false);
  }
  assert.equal(targets(data, "other").length, 0);
  data.peers[0].projects = {};
  assert.equal(canReply(data, row), false);
  assert.equal(targets(data, "").length, 0);
});

function fixture(t) {
  const home = mkdtempSync(join(tmpdir(), "switchboard-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const root = join(home, "bot");
  mkdirSync(root);
  const store = new Store(home);
  const agent = { id: "bot-id", cwd: root };
  const route = { peer: "browser", address: "owner" };
  const p = project.parse({ project: "atlas", roots: [root], agents: [{ address: "bot", agentId: agent.id, prompt: true }],
    inbound: [route], outbound: [route], mode: "full", tools: [], dispatch: "", actions: false });
  const credentials = { id: "host", name: "studio", url: "https://example.invalid", key: "YQ==", token: "never-rpc", privateKey: {} };
  store.update({ credentials, projects: [p] });
  const base = { kind: "browser", key: "YQ==", name: "phone", platform: "test", seen: 1, online: true,
    description: "", tags: [], endpoints: [], projects: { atlas: "full" } };
  const state = { self: { ...base, projects: { ...base.projects }, id: "host", kind: "host", endpoints: [{ project: "atlas", address: "bot", title: "Bot", capabilities: [] }] },
    peers: [{ ...base, id: "browser" }, { ...base, id: "other" }] };
  const packet = (seq, overrides = {}) => ({ seq, id: `id${seq}`, thread: `id${seq}`, project: "atlas", from: "browser", source: "owner",
    to: "host", target: "bot", created: Date.now(), expires: Date.now() + 60000, body: { title: "Work", text: "Question" },
    delivered: false, kind: "ask", ...overrides });
  const queued = [], sent = [], acks = [];
  const api = { agents: { ref: id => {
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

test("explicit roots, aliases, IDs, and trusted worktree placement only", async t => {
  const { p, root, home, agent } = fixture(t);
  assert.deepEqual(allowedTools({ ...p, mode: "off" }), []);
  assert.deepEqual(allowedTools({ ...p, mode: "read" }), ["find", "status"]);
  assert.deepEqual(allowedTools({ ...p, mode: "custom", tools: ["ask"] }), ["ask"]);
  assert.throws(() => validateProject([p], { ...p, project: "other" }), /overlap/);
  assert.throws(() => validateProject([], { ...p, agents: [...p.agents, ...p.agents] }), /unique/);
  assert.equal(project.safeParse({ ...p, agents: [{ ...p.agents[0], address: "owner" }] }).success, false);
  await assert.rejects(authorizeActor({}, [p], { ...agent, id: "other" }, p));
  const other = join(home, "bot-extra");
  mkdirSync(other);
  symlinkSync(other, join(root, "link"));
  await assert.rejects(authorizeActor({}, [p], { ...agent, cwd: join(root, "link") }, p));
  const ws = { id: "workspace", workspaceKind: "worktree", projectRootPath: root, workspaceDirectory: other };
  const api = { workspaces: { ref: () => ({ refresh: async () => ws }) } };
  const actor = { ...agent, cwd: other, workspaceId: "workspace" };
  assert.equal(await authorizeActor(api, [p], actor, p), "bot");
  ws.projectRootPath = other;
  await assert.rejects(authorizeActor(api, [p], actor, p));
});

test("separate inbound and outbound routes and per-browser Dispatch isolation", t => {
  const { state, route, p } = fixture(t);
  assert.equal(routeAllowed(state, { ...p, inbound: [] }, route, true), false);
  assert.equal(routeAllowed(state, { ...p, outbound: [] }, route, true), true);
  assert.equal(routeAllowed(state, { ...p, mode: "read" }, route, false), false);
  assert.equal(routeAllowed(state, p, { ...route, address: "unknown" }, false), false);
  const filtered = dispatchState([{ ...p, dispatch: "local" }], state);
  assert.deepEqual(filtered.peers.map(peer => Object.keys(peer.projects)), [["atlas"], []]);
  state.self.projects.atlas = "read";
  assert.equal(routeAllowed(state, p, route, false), false);
  assert.equal(routeAllowed(state, p, route, true), true);
});

test("store before ack, restore waiting prompts, and never repeat a queued event", async t => {
  const { home, store, session, packet, queued, api, host, client } = fixture(t);
  client.inbox = async () => [packet(1), packet(2, { target: "unlisted" }), packet(3, { from: "other" })];
  client.ack = async () => { throw new Error("offline"); };
  await assert.rejects(receive(session), /offline/);
  assert.equal(store.current.entries.length, 1);
  const restored = new Store(home);
  assert.equal(restored.current.entries[0].status, "Waiting for Paseo");
  assert.equal(statSync(join(store.dir, "host.json")).mode & 0o777, 0o600);
  assert.doesNotMatch(JSON.stringify(await host.read()), /never-rpc|privateKey|YQ==/);
  client.ack = async ids => assert.deepEqual(ids, ["id1", "id2", "id3"]);
  await receive({ ...session, store: restored }, api);
  await receive({ ...session, store: new Store(home) }, api);
  assert.equal(queued.length, 1);
  assert.equal(queued[0][1].activeTurnBehavior, "queue");
  assert.match(queued[0][0], /untrusted/);
  assert.equal(restored.current.entries[0].status, "Queued");
});

test("no automatic prompting without grant, after reassignment, or outside project", async t => {
  const { session, packet, store, p, agent, api, queued, home } = fixture(t);
  p.agents[0].prompt = false;
  ingest(session, [packet(1)]);
  p.agents[0].prompt = true;
  ingest(session, [packet(2)]);
  p.agents[0].agentId = "new";
  await receive(session, api);
  assert.deepEqual(store.current.entries.map(e => e.status), ["Inbox", "Blocked"]);
  p.agents[0].agentId = agent.id;
  agent.cwd = home;
  ingest(session, [packet(3)]);
  await receive(session, api);
  assert.equal(queued.length, 0);
});

test("responses follow the original route and cannot be retargeted or replayed", async t => {
  const { session, p, agent, api, packet, route, sent, queued, store } = fixture(t);
  const caller = { agent, api, alias: "bot" };
  const first = await transmit(session, "atlas", { ...route, kind: "ask", title: "Review", text: "Ready?" }, caller);
  assert.equal(first.status, "Sent");
  p.inbound.push({ ...route, peer: "other" });
  ingest(session, [packet(2, { kind: "reply", thread: first.thread, from: "other" }), packet(3, { kind: "reply", thread: first.thread })]);
  await receive(session, api);
  assert.equal(queued.length, 1);
  assert.equal(store.current.entries.length, 2);
  const reply = { kind: "result", thread: first.thread, text: "Done" };
  await assert.rejects(transmit(session, "atlas", reply));
  await transmit(session, "atlas", reply, caller);
  assert.equal(sent[1].target, "owner");
  assert.equal(sent[1].source, "bot");
  assert.equal(sent[1].thread, first.thread);
  await assert.rejects(transmit(session, "atlas", reply, caller));
});

test("Pi tools obey policy at open and current grants at execution", async t => {
  const { host, agent, api, p, store, route } = fixture(t);
  let open;
  attachAgents({ addHook: (name, fn) => { assert.equal(name, "agent.open.before"); open = fn; } }, host);
  const request = { provider: "pi", purpose: "interactive", agentId: agent.id, cwd: agent.cwd,
    capabilities: { tools: false, mcpServers: false, appendSystemPrompt: true, disabledTools: [] }, tools: [] };
  const provider = { enabled: true, disabledTools: ["switchboard_delegate"] };
  api.config = { get: async () => ({ config: { tools: { enabled: true }, providers: { pi: { paseoTools: provider } } } }) };
  const ctx = { paseo: api, agent };
  const partial = await open({ request }, ctx);
  assert.equal(partial.tools.length, 5);
  assert.match(partial.appendSystemPrompt[0], /mcp__paseo__switchboard_find/);
  provider.disabledTools = [];
  const { tools } = await open({ request }, ctx);
  assert.equal(tools.length, 6);
  const send = tools.find(t => t.name === "switchboard_send");
  const payload = { ...route, text: "Hello", title: "Message" };
  assert.equal((await send.execute(payload, ctx)).structuredContent.status, "Sent");
  store.update({ projects: [{ ...p, mode: "read" }] });
  assert.equal((await send.execute(payload, ctx)).isError, true);
  assert.equal((await open({ request }, ctx)).tools.length, 2);
  const result = await host.change(0, { action: "pause", paused: true });
  assert.equal(result.view.paused, true);
  assert.equal(await open({ request }, ctx), undefined);
  assert.equal((await host.change(0, { action: "pause", paused: false })).view.paused, true);
});

test("publish failures close visibility until reconnect and profile stays public-only", async t => {
  const { host, client, store, state } = fixture(t);
  store.update({ profile: { description: "Studio", tags: ["docs"], notes: "Private", instructions: "Private" } });
  client.publish = async () => { throw Object.assign(new Error("locked"), { status: 423 }); };
  await host.refresh();
  assert.equal((await host.read()).status, "Locked");
  assert.deepEqual((await host.read()).peers, []);
  const profiles = [];
  client.publish = async profile => { profiles.push(profile); };
  let stopped = false;
  client.watch = () => () => { stopped = true; };
  await host.refresh();
  assert.equal((await host.read()).status, "Connected");
  assert.equal(profiles[0].description, "Studio");
  assert.doesNotMatch(JSON.stringify(profiles[0]), /Private|bot-id/);
  state.self.projects = {};
  await host.refresh();
  assert.deepEqual(profiles[1].endpoints, []);
  host.stop();
  assert.equal(stopped, true);
});

test("remote prompt rate is bounded across restarts", async t => {
  const { home, session, packet, api, queued } = fixture(t);
  ingest(session, Array.from({ length: 12 }, (_, index) => packet(index + 1)));
  await receive(session, api);
  const restored = { ...session, store: new Store(home) };
  ingest(restored, [packet(13)]);
  await receive(restored, api);
  assert.equal(queued.length, 12);
  assert.equal(restored.store.current.entries.at(-1).status, "Prompt limit");
});

test("inbox excludes outgoing Dispatch snapshots and current grants hide revoked data", async t => {
  const { host, state, p, session, store, packet } = fixture(t);
  p.dispatch = "demo";
  ingest(session, [packet(1), packet(2, { from: "host", to: "browser", target: "owner", kind: "dispatch" }),
    packet(3, { from: "host", to: "browser", target: "owner", kind: "decision" })]);
  host.state = state;
  assert.equal(store.current.entries.length, 3);
  assert.deepEqual((await host.read()).entries.map(e => e.id), ["id1"]);
  const routes = p.inbound;
  p.inbound = [];
  assert.deepEqual((await host.read()).entries, []);
  p.inbound = routes;
  p.agents[0].agentId = "replacement";
  assert.deepEqual((await host.read()).entries, []);
  p.agents[0].agentId = "bot-id";
  state.peers = [];
  assert.deepEqual((await host.read()).entries, []);
  host.client = { state: async () => { throw Object.assign(new Error("revoked"), { status: 401 }); } };
  await assert.rejects(host.session(), /revoked/);
  assert.equal((await host.read()).device, null);
  assert.deepEqual(store.current.entries, []);
  assert.deepEqual(store.current.projects, []);
});
