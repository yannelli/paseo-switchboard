import test from "node:test";
import assert from "node:assert/strict";
import { fixture, load } from "./fixture.mjs";

const { attachAgents } = load("../server/agents.ts");

test("local chat lookup, delivery policy and private replies", async t => {
  const { host, store, api, client, state, agent, queued, sent } = fixture(t);
  t.after(() => host.stop());
  store.update({ projects: [] });
  state.directory = state.allowAll = state.endpointStatus = true;
  state.self.projects = { general: "full" };
  Object.assign(agent, { title: "Author", workspaceId: "one" });
  const second = { ...agent, id: "reviewer", title: "Review", provider: "pi", status: "running" };
  api.workspaces = { list: async ({ page }) => ({
    entries: [{ id: page.cursor || "one", name: page.cursor ? "Empty" : "Main", workspaceDirectory: agent.cwd }],
    pageInfo: page.cursor ? {} : { hasMore: true, nextCursor: "two" },
  }) };
  api.agents.list = async () => ({ entries: [{ agent }, { agent: second }], pageInfo: {} });
  api.agents.ref = id => ({ refresh: async () => ({ agent: id === second.id ? second : agent }),
    send: async (_, options) => queued.push([id, options.activeTurnBehavior]) });
  client.publish = async profile => Object.assign(state.self, profile);
  client.watch = () => () => {};
  host.attach(api);
  await host.refresh();
  let open;
  attachAgents({ addHook: (_, fn) => { open = fn; } }, host);
  async function tools(actor) {
    const ctx = { agent: actor, paseo: api };
    const result = await open({ request: { purpose: "interactive", agentId: actor.id, cwd: actor.cwd, tools: [],
      capabilities: { tools: true, disabledTools: [] } } }, ctx);
    return async (name, args) => {
      const response = await result.tools.find(t => t.name === "switchboard_" + name).execute(args, ctx);
      assert.ok(!response.isError, response.text);
      return response.structuredContent;
    };
  }
  const a = await tools(agent), b = await tools(second);
  const { workspaces, endpoints: [dest] } = await a("find", { peer: "host" });
  assert.equal(workspaces.length, 2);
  assert.equal(dest.workspace, workspaces.find(w => w.name === "Main").id);
  assert.equal(dest.provider, "pi");
  assert.equal(dest.title, "Review");
  assert.equal(dest.local, true);
  const send = () => a("send", { peer: dest.peer, address: dest.address, title: "Read", text: "Hello", priority: "interrupt" });
  const { thread } = await send();
  await host.refresh();
  assert.deepEqual(queued, [[second.id, "queue"]]);
  store.update({ profile: { ...store.current.profile, delivery: "steer" } });
  await b("reply", { thread, kind: "reply", text: "Hi" });
  await host.refresh();
  assert.deepEqual(queued.at(-1), [agent.id, "steer"]);
  assert.deepEqual((await a("status", { thread })).entries.map(e => e.text), ["Hello", "Hi"]);
  store.update({ profile: { ...store.current.profile, senderPriority: true } });
  await send();
  await host.refresh();
  assert.deepEqual(queued.at(-1), [second.id, "interrupt"]);
  assert.equal(sent.length, 0);
  const status = await a("status", {});
  assert.equal(status.threads.length, 2);
  assert.deepEqual((await a("status", { offset: 1 })).threads, [thread]);
});
