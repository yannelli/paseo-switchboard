// Run separately with SWITCHBOARD_BINARY pointing to the local Hub build.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fixture, load } from "./fixture.mjs";

const { pair } = load("../server/device.js");
const { attachAgents } = load("../server/agents.ts");
const { Host } = load("../server/host.ts");

async function until(check, message) {
  for (let i = 0; i < 100; i++) {
    if (await check()) return;
    await delay(40);
  }
  assert.fail(message);
}

async function startHub(t) {
  const binary = process.env.SWITCHBOARD_BINARY;
  assert.ok(binary, "Set SWITCHBOARD_BINARY to the local Hub build");
  const port = createServer().listen(0, "127.0.0.1");
  await once(port, "listening");
  const address = `127.0.0.1:${port.address().port}`;
  await new Promise(resolve => port.close(resolve));
  const url = "http://" + address;
  const dir = mkdtempSync(join(tmpdir(), "communication-"));
  const env = { ...process.env, HOME: dir, PASEO_HOME: join(dir, "paseo"), SWITCHBOARD_DATA: join(dir, "hub") };
  const cli = (...args) => execFileSync(binary, args, { env, encoding: "utf8" }).trim();
  const code = cli("setup", "--url", url, "--listen", address).match(/\d{8}$/)[0];
  const server = spawn(binary, ["serve"], { env, stdio: "ignore" });
  t.after(async () => {
    if (server.exitCode === null && server.signalCode === null) {
      server.kill("SIGINT");
      await once(server, "exit");
    }
    rmSync(dir, { recursive: true, force: true });
  });
  await until(async () => {
    try { return (await fetch(url + "/health")).ok; }
    catch (error) { if (error.cause?.code !== "ECONNREFUSED") throw error; }
  }, "Hub failed to start");
  return { cli, code, url };
}

async function startHost(t, credentials, status) {
  const { store, api, agent, queued } = fixture(t);
  store.update({ credentials, projects: [] });
  Object.assign(agent, { id: "session-" + credentials.name, status, activeTurn: status === "running", title: "Review " + credentials.name });
  api.agents.list = async () => ({ entries: [{ agent }], pageInfo: {} });
  const host = new Host(store);
  host.attach(api);
  host.start();
  let open;
  attachAgents({ addHook: (_, fn) => { open = fn; } }, host);
  const ctx = { agent, paseo: api };
  const { tools } = await open({ request: { purpose: "interactive", agentId: agent.id, cwd: agent.cwd, tools: [],
    capabilities: { tools: true, disabledTools: [] } } }, ctx);
  async function run(name, data) {
    const result = await tools.find(tool => tool.name === `switchboard_${name}`).execute(data, ctx);
    assert.ok(!result.isError, result.text);
    return result.structuredContent;
  }
  await until(async () => (await host.read()).self?.endpoints.some(e => e.status === status), "Roster not published");
  return { host, agent, queued, run };
}

test("two plugin hosts exchange messages, questions, delegations and replies through the Hub", async t => {
  const { cli, code, url } = await startHub(t);
  const west = await pair(url, code, "west", "host");
  const east = await pair(url, cli("pair"), "east", "host");
  const a = await startHost(t, west, "idle");
  const b = await startHost(t, east, "running");
  try {
    const find = async () => (await a.run("find", { query: "Review east" })).endpoints;
    const [recipient] = await find();
    assert.ok(recipient.inbound && recipient.outbound && recipient.online);
    assert.equal(recipient.status, "running");
    assert.equal(recipient.peer, east.id);
    assert.doesNotMatch(JSON.stringify(recipient), /session-east|cwd|transcript/);
    for (const [i, tool] of ["send", "ask", "delegate"].entries()) {
      const { thread } = await a.run(tool, { peer: recipient.peer, address: recipient.address, title: "Check", text: "Synthetic " + tool });
      await until(() => b.queued.length === i + 1, "No queued " + tool);
      const [prompt, options] = b.queued[i];
      assert.equal(options.activeTurnBehavior, "queue");
      assert.equal(options.messageId, "switchboard:" + thread);
      assert.match(prompt, /untrusted/);
      const packet = JSON.parse(prompt.split("\n").at(-1));
      assert.equal(packet.thread, thread);
      assert.equal(packet.kind, tool === "send" ? "message" : tool);
      assert.equal(packet.text, "Synthetic " + tool);
      const kind = tool === "delegate" ? "result" : "reply";
      await b.run("reply", { thread, kind, text: "Synthetic answer" });
      await until(() => a.queued.length === i + 1, "No queued reply");
      const answer = (await a.run("status", { thread })).entries.at(-1);
      assert.equal(answer.kind, kind);
      assert.equal(answer.text, "Synthetic answer");
      assert.equal(answer.address, recipient.address);
      t.diagnostic(`${tool} queued behind a running turn; ${kind} returned on the original thread`);
    }
    Object.assign(b.agent, { status: "idle", activeTurn: false });
    await b.host.refresh(true);
    await until(async () => (await find())[0]?.status === "idle", "Idle transition missing");
    assert.equal(b.queued.length, 3);
    cli("block", east.id, west.id);
    assert.deepEqual(await find(), []);
    t.diagnostic("find: running → idle → absent after block");
  } finally {
    a.host.stop();
    b.host.stop();
  }
});
