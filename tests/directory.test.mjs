import test from "node:test";
import assert from "node:assert/strict";
import { fixture, load } from "./fixture.mjs";

const { roster } = load("../client/roster.ts");
const { targets } = load("../client/threads.ts");

async function directory(t) {
  const { state, host } = fixture(t);
  state.allowAll = true;
  state.endpointStatus = true;
  state.self.name = "studio";
  state.self.projects.general = "full";
  const endpoint = { project: "atlas", address: "qa", title: "Test queue", status: "running", capabilities: ["message"] };
  const peer = { ...state.self, id: "two", name: "Beacon", endpoints: [endpoint,
    { ...endpoint, project: "general", status: "idle" }, { ...endpoint, address: "owner", title: "Inbox" }] };
  state.peers = [peer, { ...peer, id: "three", name: "Brook", online: false }, { ...peer, kind: "browser", id: "phone" }];
  host.state = state;
  host.status = "Connected";
  const data = await host.read();
  const list = (filter = "all", search = "", project = "") => roster(data, targets(data, project), project, search, filter);
  return { data, list };
}

test("directory groups hosts without owner inboxes, browser addresses or invented activity", async t => {
  const { list, data } = await directory(t);
  const groups = list();
  assert.deepEqual(groups.map(g => [g.name, g.agents.length]), [["studio", 1], ["Beacon", 2], ["Brook", 2]]);
  assert.equal(groups[0].agents[0].target, undefined);
  assert.equal(groups[0].agents[0].status, undefined);
  assert.ok(groups[2].agents.every(a => a.status === undefined));
  assert.deepEqual(list("running").map(g => g.host), ["two"]);
  assert.deepEqual(list("idle").map(g => g.host), ["two"]);
  const [match] = list("idle", "BEAcon test qa GENERAL");
  assert.deepEqual(match.agents[0].target, { peer: "two", address: "qa", project: "general", name: "Test queue@Beacon" });
  assert.deepEqual(list("idle", "", "atlas"), []);
  data.paused = true;
  assert.deepEqual(list(), []);
  data.paused = false;
  data.status = "Reconnecting";
  assert.deepEqual(list(), []);
});

test("a read-only endpoint requires a usable outbound route to appear", async t => {
  const { data, list } = await directory(t);
  data.peers[0].endpoints[0].readOnly = true;
  assert.equal(list("running")[0].agents[0].target.address, "qa");
  data.self.projects.atlas = "read";
  assert.deepEqual(list("running"), []);
  data.allowAll = false;
  data.projects[0].inbound = [{ peer: "two", address: "qa" }];
  assert.deepEqual(list("running"), []);
});

test("strict directory only shows current routes and only composes on outbound grants", async t => {
  const { data, list } = await directory(t);
  data.allowAll = false;
  const [p] = data.projects;
  assert.deepEqual(list("running"), []);
  p.inbound = [{ peer: "two", address: "qa" }];
  assert.equal(list("running")[0].agents[0].target, undefined);
  p.outbound = p.inbound;
  assert.equal(list("running")[0].agents[0].target.address, "qa");
  data.self.projects.atlas = "read";
  assert.equal(list("running")[0].agents[0].target, undefined);
  delete data.peers[0].projects.atlas;
  assert.deepEqual(list("running"), []);
  p.mode = "off";
  assert.deepEqual(list(), []);
});
