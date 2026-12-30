import assert from "node:assert/strict";
import { test } from "node:test";
import { fixture, load } from "./fixture.mjs";

const { attachAgents } = load("../server/agents.ts");
const { transmit, ingest, canPrompt } = load("../server/messages.ts");
const { projectsFor } = load("../server/projects.ts");
const { permit } = load("../server/remote.ts");
const { targets, canReply } = load("../client/threads.ts");
const { manageRpc } = load("../shared/management.ts");

test("Allow all activates old settings without overwriting strict grants", async t => {
  const { store, state, session, agent, api, route, p, host, packet } = fixture(t);
  const old = { ...p, mode: "off", agents: [{...p.agents[0], prompt: false}], inbound: [], outbound: [] };
  store.update({ projects: [old] });
  state.allowAll = true;
  state.admin = true;
  host.state = state;
  const view = await host.read();
  assert.ok(view.allowAll && view.admin);
  assert.equal(targets(view, "").length, 2);
  assert.ok(canReply(view, { ...route, incoming: true, project: "atlas", kind: "ask", local: "owner" }));
  assert.equal(JSON.stringify(view).includes("never-rpc"), false);
  ingest(session, [packet(1)]);
  assert.ok(canPrompt(state, projectsFor(store, state)[0], store.current.entries[0]));
  const input = { ...route, kind: "message", title: "Build", text: "Ready?" };
  await transmit(session, "atlas", input, { agent, api, alias: "bot" });
  assert.equal(store.current.projects[0], old);
  state.allowAll = false;
  await assert.rejects(transmit(session, "atlas", input), /Project unavailable/);
  assert.deepEqual(targets(await host.read(), ""), []);
  assert.deepEqual((await host.read()).entries, []);
});

test("a fresh host can send and receive without a local project", async t => {
  const { store, state, route, session, packet, host } = fixture(t);
  state.allowAll = true;
  host.state = state;
  store.update({ projects: [] });
  ingest(session, [packet(1, { target: "owner" })]);
  assert.equal((await host.read()).entries.length, 1);
  await transmit(session, "atlas", { ...route, kind: "ask", title: "Build", text: "Ready?" });
  state.self.projects.atlas = "read";
  await assert.rejects(transmit(session, "atlas", { ...route, kind: "ask", title: "Build", text: "Again?" }));
  delete state.self.projects.atlas;
  assert.equal((await host.read()).entries.length, 0);
});

test("interactive tools and remote controls follow the hub mode", async t => {
  const { store, state, host, agent, api, client } = fixture(t);
  state.allowAll = true;
  state.self.projects = { general: "full" };
  const peer = state.peers[0];
  peer.kind = "host";
  peer.projects = { general: "full" };
  peer.endpoints = [{ project: "general", address: "test", title: "Test", capabilities: [] }];
  store.update({ projects: [] });
  client.publish = async profile => { state.self.endpoints = profile.endpoints; };
  client.watch = () => () => {};
  let open;
  attachAgents({ addHook: (_, fn) => { open = fn; } }, host);
  const request = { purpose: "interactive", provider: "pi", agentId: agent.id, cwd: agent.cwd,
    capabilities: { tools: true, disabledTools: ["switchboard_send"] }, tools: [] };
  assert.equal(await open({request: {...request, background: true}}, {paseo: api}), undefined);
  const { tools } = await open({request}, {paseo: api});
  await host.refresh();
  assert.ok(!tools.some(t => t.name === "switchboard_send"));
  const find = tools.find(t => t.name === "switchboard_find");
  const result = await find.execute({}, {agent, paseo: api});
  const { alias, controls } = result.structuredContent;
  assert.ok(alias.startsWith("agent-"));
  assert.ok(controls[0].operations.includes("reload"));
  const [project] = projectsFor(store, state);
  const target = { peer: peer.id, address: "test", operation: "start" };
  assert.ok(permit(state, project, alias, "outbound", { ...target, script: "build" }));
  assert.equal(permit(state, project, alias, "outbound", target), undefined);
  state.allowAll = false;
  assert.equal((await find.execute({}, {agent, paseo: api})).isError, true);
  assert.equal(await open({request}, {paseo: api}), undefined);
  host.stop();
});

test("management is scoped to this pairing and cannot pass arbitrary commands", async t => {
  const { host, client } = fixture(t);
  let calls = 0;
  client.manage = async input => {
    calls++;
    assert.deepEqual(input, { revision: 8, action: "pair" });
    throw Object.assign(new Error("never-rpc"), { status: 409 });
  };
  const input = { host: "host", revision: 8, command: { action: "pair" } };
  await assert.rejects(host.manage({ ...input, host: "other" }), /Pairing changed/);
  const result = await host.manage(input);
  assert.match(result.error, /settings changed/);
  assert.equal(calls, 1);
  for (const command of [{ action: "pair-admin" }, { action: "pair", admin: true }, { action: "restore" }]) {
    assert.equal(manageRpc.input.safeParse({ ...input, command }).success, false);
  }
});

test("the hub disclaimer accepts only explicit on and off commands", () => {
  const valid = command => manageRpc.input.safeParse({ host: "desk", revision: 1, command }).success;
  const action = "message-disclaimer";
  assert.ok(valid({ action, value: "on" }));
  assert.ok(valid({ action, value: "off" }));
  assert.ok(!valid({ action, value: false }));
  assert.ok(!valid({ action, value: "on", id: "desk" }));
});

test("token names and browser grants have closed management inputs", () => {
  const valid = command => manageRpc.input.safeParse({host:"desk",revision:1,command}).success;
  assert.ok(valid({action:"agent-token",value:"review-1"}));
  assert.ok(valid({action:"token-manager",id:"phone",value:"on"}));
  for (const value of [""," agent name ","-bot","a".repeat(41)]) assert.ok(!valid({action:"agent-token",value}));
  assert.ok(!valid({action:"agent-token",value:"bot",admin:true}));
  assert.ok(!valid({action:"token-manager",id:"phone",value:"full"}));
});
