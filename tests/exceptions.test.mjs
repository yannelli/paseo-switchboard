import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { fixture, load } from "./fixture.mjs";

const { attachAgents } = load("../server/agents.ts");
const { placement } = load("../server/access.ts");
const { candidates } = load("../server/candidates.ts");
const { agentAccess } = load("../shared/agent-rules.ts");
const { projectsFor, discover } = load("../server/projects.ts");
const { Store } = load("../server/store.ts");
const { ingest, transmit } = load("../server/messages.ts");
const { receive } = load("../server/receive.ts");
const { permit } = load("../server/remote.ts");
const { changeRpc } = load("../shared/switchboard.ts");

function network(t) {
  const f = fixture(t);
  const { host, agent, api, store, client, state, p } = f;
  state.allowAll = true;
  state.self.projects.general = "full";
  Object.assign(agent, { title: "Synthetic chat", status: "idle" });
  Object.assign(state.peers[1], { kind: "host",
    endpoints: [{ project: "atlas", address: "peer", title: "Worker", capabilities: [] }] });
  client.publish = async profile => { state.self.endpoints = profile.endpoints; };
  client.watch = () => () => {};
  let hook;
  attachAgents({ addHook: (_, fn) => { hook = fn; } }, host);
  const ctx = { agent, paseo: api };
  const open = () => hook({ request: { ...agent, purpose: "interactive", agentId: agent.id, tools: [],
    capabilities: { tools: true, disabledTools: [] } } }, ctx);
  const save = async (fallback, exceptions = []) => {
    const { revision } = store.current;
    const change = { action: "agent-rules", project: p.project, rules: { fallback, exceptions } };
    assert.ok(changeRpc.input.safeParse({ revision, change }).success);
    const result = await host.change(revision, change);
    assert.equal(result.error, "");
    return result.view;
  };
  host.attach(api);
  t.after(() => host.stop());
  return { ...f, open, ctx, save };
}

test("local rules cap existing tools and never overwrite Strict or expose history", async t => {
  const { host, state, p, store, open, ctx, save, agent, session, packet, sent, home, route, queued } = network(t);
  const old = structuredClone(p);
  store.update({ ssh: [{ project: "atlas", name: "disk", host: "test", command: "command-not-exposed" }] });
  await host.refresh();
  const { tools } = await open();
  const run = (key, input = {}) => tools.find(t => t.name === "switchboard_" + key).execute(input, ctx);
  assert.ok((await run("find")).structuredContent.controls.length);
  ingest(session, [packet(1)]);
  const read = await save("off", [{ agentId: agent.id, access: "read" }]);
  assert.equal(read.self.endpoints.find(e => e.address === "bot").readOnly, true);
  assert.deepEqual((await open()).tools.map(t => t.name), ["switchboard_find", "switchboard_status"]);
  const find = (await run("find")).structuredContent;
  assert.deepEqual(find.controls, []);
  assert.ok(find.endpoints.every(e => !e.outbound));
  assert.equal((await run("status")).structuredContent.entries.length, 1);
  for (const name of ["send", "ask", "delegate"]) {
    assert.ok((await run(name, { ...route, title: "Title", text: "Text" })).isError);
  }
  const remote = { peer: "other", address: "peer", operation: "reload" };
  assert.ok((await run("reply", { thread: "id1", kind: "reply", text: "Answer" })).isError);
  assert.ok((await run("ssh")).isError);
  assert.ok((await run("remote", remote)).isError);
  assert.equal(permit(state, projectsFor(store, state)[0], "bot", "inbound", remote), undefined);
  assert.equal(sent.length, 0);
  assert.equal(queued.length, 0);
  const denied = await save("full", [{ agentId: agent.id, access: "off" }]);
  assert.ok(!denied.self.endpoints.some(e => e.address === "bot"));
  assert.equal(denied.entries.length, 0);
  assert.ok((await run("status")).isError);
  assert.equal(await open(), undefined);
  const restored = new Store(home);
  assert.deepEqual(restored.current.projects, [old]);
  assert.equal(projectsFor(restored, state)[0].agents.length, 0);
  assert.deepEqual(projectsFor(restored, { ...state, allowAll: false }), [old]);
  await save("full");
  assert.equal(store.current.agentRules.length, 0);
  assert.ok((await run("send", { ...route, title: "Title", text: "Text" })).structuredContent);
});

test("canonical scope follows trusted worktrees but never falls back on missing or ambiguous roots", async t => {
  const { host, home, root, p, agent, api, state, store, open, save } = network(t);
  p.agents = [];
  const checkout = join(home, "checkout");
  mkdirSync(checkout);
  Object.assign(agent, { workspaceId: "ws", cwd: checkout });
  const ws = { id: "ws", workspaceKind: "worktree", workspaceDirectory: checkout, projectRootPath: root };
  api.workspaces = { ref: () => ({ refresh: async () => ws }) };
  await host.refresh();
  const options = await candidates(store, api, { project: p.project, roots: [root] });
  assert.deepEqual(options, [{ id: agent.id, title: agent.title }]);
  const profile = { endpoints: state.self.endpoints };
  assert.equal(profile.endpoints.find(e => e.title === agent.title).project, "atlas");
  assert.ok(!JSON.stringify(profile).includes(home));
  const alias = store.opened.get(agent.id).address;
  const { tools } = await open();
  await save("off");
  assert.ok(!state.self.endpoints.some(e => e.address === alias || e.title === agent.title));
  assert.equal(await open(), undefined);
  await save("off", [{ agentId: agent.id, access: "full" }]);
  const find = tools.find(t => t.name === "switchboard_find");
  assert.ok((await find.execute({}, { agent, paseo: api })).structuredContent);
  const other = { ...p, project: "other", roots: [checkout] };
  await assert.rejects(placement(api, [p, other], agent));
  store.update({ projects: [p, other] });
  await discover(store, state, api, () => {});
  assert.equal(store.opened.size, 0);
  store.update({ projects: [p] });
  for (const patch of [{ id: "wrong" }, { archivingAt: 1 }, { workspaceDirectory: root },
    { projectRootPath: join(home, "missing") }, { projectRootPath: "" }, { workspaceDirectory: undefined }]) {
    const before = { ...ws };
    Object.assign(ws, patch);
    await assert.rejects(placement(api, [p], agent));
    await discover(store, state, api, () => {});
    assert.equal(store.opened.size, 0);
    assert.ok((await find.execute({}, { agent, paseo: api })).isError);
    Object.assign(ws, before, { archivingAt: undefined });
  }
  symlinkSync(checkout, join(root, "escape"));
  await assert.rejects(placement(api, [p], { id: "test", cwd: join(root, "escape") }));
  delete state.self.projects.atlas;
  await discover(store, state, api, () => {});
  assert.equal(store.opened.size, 0);
  assert.equal(await open(), undefined);
});

test("agent deny wins independent of order and Hub permission caps an explicit allow", () => {
  const full = { agentId: "a", access: "full" }, off = { agentId: "a", access: "off" };
  for (const exceptions of [[full, off], [off, full]]) {
    assert.equal(agentAccess({ fallback: "full", exceptions }, "a", "full"), "off");
  }
  for (const permission of ["off", "read", "full"]) {
    assert.equal(agentAccess({ fallback: "off", exceptions: [full] }, "a", permission), permission);
  }
  assert.equal(agentAccess({ fallback: "off", exceptions: [full] }, "b", "full"), "off");
});

test("revocation while a prompt waits stops delivery and read endpoints cannot control agents", async t => {
  const { session, client, packet, state, store, api, queued, p } = network(t);
  ingest(session, [packet(1)]);
  client.state = async () => ({ ...state, peers: [] });
  await receive(session, api);
  assert.equal(queued.length, 0);
  assert.equal(store.current.entries[0].status, "Blocked");
  state.peers[1].endpoints[0].readOnly = true;
  const target = { peer: "other", address: "peer", operation: "status" };
  await assert.rejects(transmit(session, p.project, target));
  ingest(session, [packet(2, { source: "peer", from: "other" })]);
  assert.equal(store.current.entries.length, 1);
});

test("a queued browser action rechecks the project before Dispatch", async t => {
  const { session, client, packet, state, store, api, sent } = network(t);
  ingest(session, [packet(1, { kind: "action", target: "owner" })]);
  client.state = async () => ({ ...state, self: { ...state.self, projects: { atlas: "read" } } });
  await receive(session, api);
  assert.equal(store.current.entries[0].status, "Blocked");
  assert.deepEqual(sent, []);
});

test("find and SSH recheck Hub access after looking up an open agent", async t => {
  const { host, client, state, agent, api, open, ctx, store } = network(t);
  store.update({ ssh: [{ project: "atlas", name: "disk", host: "test", command: "demo" }] });
  await host.refresh();
  const { tools } = await open();
  await host.refresh();
  const execute = name => tools.find(tool => tool.name === "switchboard_" + name).execute({}, ctx);
  let latest;
  api.agents.ref = () => ({ refresh: async () => {
    client.state = async () => latest;
    return { agent };
  } });
  latest = { ...state, peers: [] };
  assert.deepEqual((await execute("find")).structuredContent.endpoints, []);
  client.state = async () => state;
  latest = { ...state, self: { ...state.self, projects: { atlas: "read" } } };
  assert.ok((await execute("ssh")).isError);
  client.state = async () => state;
  latest = { ...state, self: { ...state.self, projects: {} } };
  assert.ok((await execute("find")).isError);
});

test("discovering another chat never grants a named alias its folder", async t => {
  const { api, state, store, home, agent, host, open } = network(t);
  agent.cwd = home;
  await host.refresh();
  assert.equal(await open(), undefined);
  assert.ok(!state.self.endpoints.some(e => e.address === "bot"));
});
