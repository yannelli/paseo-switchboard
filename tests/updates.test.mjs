import assert from "node:assert/strict";
import { test } from "node:test";
import { fixture, load } from "./fixture.mjs";

const { manageRpc, dashboard } = load("../shared/management.ts");
const { version } = load("../package.json");

test("only explicit node IDs and closed update actions cross management RPC", async t => {
  const { host, client } = fixture(t);
  client.publish = async () => {};
  client.watch = () => () => {};
  const nodes = ["a".repeat(64)];
  const request = command => ({ host: "host", revision: 4, command });
  const valid = { action: "update-install", nodes };
  for (const command of [{ ...valid, nodes: [] }, { ...valid, nodes: [...nodes, ...nodes] },
    { ...valid, nodes: ["all"] }, { action: "update-stop", nodes }, { action: "update-enroll" },
    ...["version", "url", "command", "path", "script", "credentials"].map(k => ({ ...valid, [k]: "ignored" }))]) {
    assert.equal(manageRpc.input.safeParse(request(command)).success, false);
  }
  for (const command of [valid, { action: "update-check", nodes }, { action: "update-stop" }]) {
    client.manage = async payload => {
      assert.deepEqual(payload, { revision: 4, ...command });
      return { message: "queued" };
    };
    const result = await host.manage(manageRpc.input.parse(request(command)));
    assert.equal(result.message, "queued");
  }
  assert.ok(dashboard.shape.Updates.safeParse(undefined).success);
});

test("announce the package version once per pairing only on a capable hub", async t => {
  const { host, client, state } = fixture(t);
  const reports = [];
  client.publish = async () => {};
  client.watch = () => () => {};
  client.reportVersion = async value => reports.push(value);
  await host.refresh();
  assert.deepEqual(reports, []);
  state.updates = true;
  await host.refresh();
  await host.refresh();
  assert.equal(reports.length, 1);
  assert.equal(reports[0].version, version);
  assert.match(reports[0].boot, /^[a-f0-9-]{36}$/);
  assert.deepEqual(Object.keys(reports[0]).sort(), ["boot", "platform", "version"]);
  host.stop();
});
