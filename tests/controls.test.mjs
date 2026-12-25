import { test } from "node:test";
import assert from "node:assert/strict";
import { fixture, load } from "./fixture.mjs";

const { inbox, canReply } = load("../client/threads.ts");
const { transmit, ingest } = load("../server/messages.ts");
const { receive } = load("../server/receive.ts");
const { allowedTools, validateProject } = load("../server/access.ts");
const { attachAgents } = load("../server/agents.ts");
const { Store } = load("../server/store.ts");
const { remote } = load("../shared/switchboard.ts");

function network(t) {
  const f = fixture(t);
  const { p, state, agent, api, packet } = f;
  const route = { peer: "other", address: "worker" };
  const peer = state.peers[1];
  peer.kind = "host";
  peer.endpoints = [{ project: "atlas", address: "worker", title: "Worker", capabilities: [] }];
  p.inbound.push(route);
  p.outbound.push(route);
  const caller = { agent, api, alias: "bot" };
  agent.status = "idle";
  agent.pendingPermissions = [];
  const reloads = [];
  api.agents.ref = () => ({ refresh: async () => ({agent}), reload: async () => reloads.push(agent.id) });
  const rule = { ...route, operation: "reload", local: "bot", direction: "inbound" };
  const request = (seq, ref = "reload", deadline = Date.now()+120000) =>
    packet(seq, { kind: "remote", from: "other", source: "worker", body: { title: "Ignore", text: "Ignore", ref, revision: deadline } });
  return { ...f, route, peer, caller, reloads, rule, request };
}

test("agent threads are separate; only opted-in outgoing agent messages reach browsers", async t => {
  const { session, caller, p, route, sent, state, store, packet } = network(t);
  const send = to => transmit(session, "atlas", { ...to, kind: "ask", title: "Build", text: "Done?" }, caller);
  await send(route);
  assert.equal(sent.length, 1);
  p.observers = ["browser"];
  const next = await send(route);
  assert.equal(sent.length, 3);
  assert.deepEqual(sent[2], { to: "browser", kind: "observe", project: "atlas", source: "bot", target: "owner",
    thread: next.thread, body: { title: "Build", text: "Done?", ref: "other", owner: "worker", status: "ask", itemId: next.id } });
  ingest(session, [packet(4, { kind: "result", from: "other", source: "worker", thread: next.thread })]);
  const data = { ...state, projects: [p], entries: store.current.entries };
  assert.deepEqual(inbox(data, "", "", false), []);
  const thread = inbox(data, "", "worker", false, true).flatMap(group => group.threads)
    .find(t => t.latest.thread === next.thread);
  assert.equal(thread.rows.length, 2);
  assert.equal(canReply(data, thread.latest), false);
  p.outbound = [route];
  await send(route);
  assert.equal(sent.length, 4);
  assert.throws(() => validateProject([], p), /browser/);
});

test("both directions, exact caller, target, action and script name are mandatory", async t => {
  const { p, session, rule, caller, route, sent, peer } = network(t);
  const request = { ...route, operation: "start", script: "test" };
  assert.equal(allowedTools(p).includes("remote"), false);
  await assert.rejects(transmit(session, "atlas", request, caller));
  assert.equal(remote.safeParse({ ...request, script: "-bad" }).success, false);
  assert.equal(remote.safeParse({ ...request, args: ["other"] }).success, false);
  p.permissions = [{ ...rule, direction: "outbound", operation: "start", script: "test" }];
  validateProject([], p);
  await assert.rejects(transmit(session, "atlas", request));
  await assert.rejects(transmit(session, "atlas", { ...request, script: "web" }, caller));
  await assert.rejects(transmit(session, "atlas", { ...request, operation: "stop" }, caller));
  await transmit(session, "atlas", request, caller);
  assert.equal(sent[0].kind, "remote");
  assert.equal(sent[0].body.owner, "test");
  peer.projects.atlas = "read";
  await assert.rejects(transmit(session, "atlas", request, caller));
  assert.throws(() => validateProject([], { ...p, inbound: [] }));
});

test("agent tools respect custom and provider restrictions and recheck current settings", async t => {
  const { p, api, agent, host, rule, route } = network(t);
  p.permissions = [{ ...rule, direction: "outbound" }];
  let open;
  attachAgents({ addHook: (_, fn) => { open = fn; } }, host);
  const request = { provider: "pi", purpose: "interactive", agentId: agent.id, cwd: agent.cwd,
    capabilities: { tools: true, disabledTools: ["switchboard_remote"] }, tools: [] };
  const ctx = { paseo: api, agent };
  assert.ok(!(await open({request},ctx)).tools.some(t => t.name === "switchboard_remote"));
  request.capabilities.disabledTools = [];
  const { tools } = await open({request},ctx);
  const tool = tools.find(t => t.name === "switchboard_remote");
  assert.ok(tool);
  const input = { ...route, operation: "reload" };
  assert.ok((await tool.execute(input,ctx)).structuredContent.thread);
  p.mode = "custom";
  p.tools = ["find"];
  assert.equal((await tool.execute(input,ctx)).isError, true);
});

test("receiver checks fresh grants, ignores stale requests and persists attempts before reload", async t => {
  const { p, session, rule, api, request, reloads, home, sent, store } = network(t);
  ingest(session, [request(1)]);
  assert.equal(store.current.entries.length, 0);
  p.permissions = [rule];
  ingest(session, [request(2, "status"), request(3, "reload", Date.now()-1), request(4)]);
  assert.equal(store.current.entries.length, 1);
  await receive(session, api);
  assert.equal(sent[0].kind, "remote-result");
  assert.equal(sent[0].target, "worker");
  assert.equal(sent[0].thread, "id4");
  assert.deepEqual(reloads, ["bot-id"]);
  const restored = new Store(home);
  assert.equal(restored.current.entries[0].remote, undefined);
  await receive({ ...session, store: restored }, api);
  assert.equal(reloads.length, 1);
});

test("no execution after host revocation, agent change, lost grant or busy session", async t => {
  for (const option of ["peer","changed","grant","busy"]) {
    const { p, session, rule, api, request, agent, client, state, reloads } = network(t);
    p.permissions = [rule];
    ingest(session, [request(1)]);
    if (option === "peer") client.state = async () => ({ ...state, peers: [] });
    if (option === "changed") p.agents[0].agentId = "replacement";
    if (option === "grant") p.permissions = [];
    if (option === "busy") agent.status = "running";
    await receive(session, api);
    assert.equal(reloads.length, 0);
  }
});

test("bounded diagnostic output omits secrets and summarizes repeated failures", t => {
  const { report } = load("../server/log.ts");
  const lines = [];
  t.mock.method(console, "error", (...args) => lines.push(args.join(" ")));
  let now = 100000;
  t.mock.method(Date, "now", () => now);
  for (let i=0;i<10000;i++) report("Test failure", new Error("private payload"));
  assert.equal(lines.length, 1);
  now += 60000;
  report("Test failure", { status: 503 });
  assert.match(lines[1], /503.*9999/);
  assert.doesNotMatch(lines.join(" "), /private payload/);
});
