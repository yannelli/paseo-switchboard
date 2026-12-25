import test from "node:test";
import assert from "node:assert/strict";
import { fixture, load } from "./fixture.mjs";

const { attachAgents } = load("../server/agents.ts");

function roster(t) {
  const f = fixture(t);
  const { store, state, agent, api, host, client } = f;
  store.update({ projects: [] });
  state.allowAll = state.endpointStatus = true;
  state.self.projects = state.peers[0].projects = { general: "full" };
  const published = [];
  const listed = [Object.assign(agent, { title: "Review", metadata: { note: "private" }, lastError: "private" })];
  api.agents.list = async () => ({ entries: listed.map(agent => ({ agent })), pageInfo: {} });
  client.watch = () => () => {};
  client.publish = async profile => { published.push(structuredClone(profile)); Object.assign(state.self, profile); };
  host.attach(api);
  t.after(() => host.stop());
  return { ...f, listed, published };
}

test("only real activity is public and updates do not republish the same roster", async t => {
  const { host, state, agent, listed, published } = roster(t);
  listed.push({ ...agent, id: "second", title: "Check", status: "running" });
  for (const extra of [{ status: "initializing" }, { status: "closed" }, { status: "error" }, { parentAgentId: "parent" },
    { providerUnavailable: true }, { background: true }, { internal: true }, { archivedAt: "today" }]) {
    listed.push({ ...agent, id: "hidden" + listed.length, title: "private", ...extra });
  }
  await host.refresh();
  const endpoints = (await host.read()).self.endpoints;
  assert.equal(endpoints.length, 3);
  assert.deepEqual(Object.fromEntries(endpoints.map(e => [e.title, e.status])), { Inbox: undefined, Review: "idle", Check: "running" });
  assert.doesNotMatch(JSON.stringify(published), /private|bot-id|second|cwd|metadata|lastError/);
  listed.reverse();
  await host.change(0, { action: "refresh" });
  assert.equal(published.length, 1);
  agent.status = "running";
  await host.refresh(true);
  assert.equal(published.length, 2);
  assert.equal(state.self.endpoints.find(e => e.title === "Review").status, "running");
  agent.providerUnavailable = true;
  await host.refresh(true);
  assert.equal(published.length, 3);
  assert.deepEqual(state.self.endpoints.map(e => e.title), ["Inbox", "Check"]);
  state.endpointStatus = undefined;
  await host.refresh();
  assert.ok(published.at(-1).endpoints.every(e => !("status" in e)));
  await host.refresh(true);
  assert.equal(published.length, 4);
});

test("independent status and read negotiation never publishes a writable fallback", async t => {
  const { state, host, store, published } = roster(t);
  store.update({ agentRules: [{ project: "general", rules: { fallback: "read", exceptions: [] } }] });
  await host.refresh();
  const endpoint = () => state.self.endpoints.find(e => e.address !== "owner");
  assert.equal(endpoint().readOnly, true);
  assert.equal(endpoint().status, "idle");
  state.endpointStatus = undefined;
  await host.refresh(true);
  assert.ok(endpoint().readOnly && !("status" in endpoint()));
  state.endpointReadOnly = undefined;
  await host.refresh(true);
  assert.equal(endpoint(), undefined);
  state.endpointStatus = true;
  await host.refresh(true);
  assert.equal(endpoint(), undefined);
  assert.equal(published.length, 3);
  state.endpointReadOnly = true;
  await host.refresh(true);
  assert.ok(endpoint().readOnly);
  assert.equal(endpoint().status, "idle");
  await host.refresh(true);
  assert.equal(published.length, 4);
});

test("activity cleanup cannot restore denied agents after a failed discovery", async t => {
  const { state, host, api, agent, store } = roster(t);
  await host.refresh();
  api.agents.list = async () => { throw new Error("unavailable"); };
  await host.change(store.current.revision, { action: "agent-rules", project: "general",
    rules: { fallback: "full", exceptions: [{ agentId: agent.id, access: "off" }] } });
  assert.deepEqual(state.self.endpoints.map(e => e.address), ["owner"]);
  assert.equal(store.opened.size, 0);
});

test("named aliases never disclose titles or discover in strict mode", async t => {
  const { host, store, state, p, api, listed } = roster(t);
  store.update({ projects: [p] });
  state.self.projects = { atlas: "full", general: "full" };
  listed.push({ ...listed[0], id: "other", title: "Automatic" });
  await host.refresh();
  const named = state.self.endpoints.find(e => e.address === "bot");
  assert.equal(named.status, "idle");
  assert.equal(named.title, "bot");
  state.allowAll = false;
  api.agents.list = async () => assert.fail("strict discovery");
  await host.refresh(true);
  assert.deepEqual(state.self.endpoints.map(e => e.title), ["Inbox", "bot"]);
  assert.ok(state.self.endpoints.every(e => !("status" in e)));
});

test("opening prepares tools but cannot publish a session missing from discovery", async t => {
  const { host, listed, api, agent, state } = roster(t);
  listed.length = 0;
  let open;
  attachAgents({ addHook: (_, fn) => { open = fn; } }, host);
  const ctx = { agent, paseo: api };
  const request = { purpose: "interactive", agentId: agent.id, title: agent.title, cwd: agent.cwd, tools: [],
    capabilities: { tools: true, disabledTools: ["switchboard_reply"] } };
  const { tools } = await open({ request }, ctx);
  assert.ok(!tools.some(t => t.name === "switchboard_reply"));
  await host.refresh();
  assert.deepEqual(state.self.endpoints.map(e => e.address), ["owner"]);
  const find = tools.find(t => t.name === "switchboard_find");
  assert.ok((await find.execute({}, ctx)).isError);
  listed.push(agent);
  await host.refresh(true);
  assert.ok((await find.execute({}, ctx)).structuredContent);
  agent.providerUnavailable = true;
  assert.ok((await find.execute({}, ctx)).isError);
});

test("pause, startup without Paseo and discovery errors withdraw stale activity", async t => {
  const { host, state, api, store } = roster(t);
  await host.refresh();
  const alias = state.self.endpoints[1].address;
  await host.change(0, { action: "pause", paused: true });
  assert.equal(state.self.endpoints[1].status, undefined);
  assert.equal(store.opened.size, 0);
  await host.change(1, { action: "pause", paused: false });
  await host.refresh();
  assert.equal(state.self.endpoints[1].status, "idle");
  host.api = undefined;
  await host.refresh();
  assert.equal(state.self.endpoints[1].status, undefined);
  assert.equal(state.self.endpoints[1].address, alias);
  host.api = api;
  await host.refresh(true);
  api.agents.list = async () => { throw new Error("unavailable"); };
  await host.refresh(true);
  assert.equal(state.self.endpoints[1].status, undefined);
});

test("delivery rechecks the actor and current peer after discovery", async t => {
  for (const change of ["unavailable", "closed", "blocked"]) {
    const { host, agent, api, state, packet, client, queued } = roster(t);
    await host.refresh();
    client.inbox = async () => [packet(1, { project: "general", target: state.self.endpoints[1].address })];
    if (change === "unavailable") agent.providerUnavailable = true;
    if (change === "closed") agent.status = "closed";
    if (change === "blocked") {
      const ref = api.agents.ref(agent.id);
      api.agents.ref = () => ({ ...ref, refresh: async () => {
        client.state = async () => ({ ...state, peers: [] });
        return { agent };
      } });
    }
    await host.refresh();
    assert.equal(queued.length, 0);
  }
});
