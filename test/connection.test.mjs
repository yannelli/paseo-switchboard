import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { checkConnection, loadConnection, saveConnection, settingsFile, validToken } from "../connection.ts";

const token = "sb1_" + "a".repeat(43);
const url = new URL("https://hub.example.org");

function tempSettings(t) {
  const dir = mkdtempSync(join(tmpdir(), "pi-switchboard-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return join(dir, "private", "connection.json");
}

test("Pi profiles keep connections in separate directories", t => {
  const previous = process.env.PI_CODING_AGENT_DIR;
  t.after(() => {
    if (previous === undefined) delete process.env.PI_CODING_AGENT_DIR;
    else process.env.PI_CODING_AGENT_DIR = previous;
  });
  process.env.PI_CODING_AGENT_DIR = join(tmpdir(), "profile");
  assert.equal(settingsFile(), join(tmpdir(), "profile", "ext", "switchboard", "connection.json"));
});

test("save and replace the private connection without leaving a second copy", t => {
  const file = tempSettings(t);
  assert.equal(loadConnection(file), undefined);
  saveConnection(file, { url, token });
  assert.deepEqual(loadConnection(file), { origin: url.origin, token });
  const next = "sb1_" + "b".repeat(43);
  saveConnection(file, { url, token: next });
  assert.equal(loadConnection(file).token, next);
  assert.deepEqual(readdirSync(dirname(file)), ["connection.json"]);
  if (process.platform !== "win32") {
    assert.equal(statSync(file).mode & 0o077, 0);
    assert.equal(statSync(dirname(file)).mode & 0o077, 0);
  }
});

test("reject incomplete tokens and unreadable settings", t => {
  assert(validToken(token));
  for (const value of [token.slice(1), token + "x", "", undefined, 42]) assert(!validToken(value));
  const file = tempSettings(t);
  saveConnection(file, { url, token });
  writeFileSync(file, JSON.stringify({ origin: url.origin, token: "invalid" }));
  assert.throws(() => loadConnection(file), /Invalid Switchboard settings/);
});

test("verify the configured hub without following redirects or sending the token in the URL", async t => {
  t.mock.method(globalThis, "fetch", async (endpoint, options) => {
    assert.equal(endpoint.href, url.origin + "/mcp");
    assert.equal(options.redirect, "error");
    assert.equal(options.headers.Authorization, "Bearer " + token);
    assert.equal(JSON.parse(options.body).method, "initialize");
    return Response.json({ result: { serverInfo: { name: "switchboard" } } });
  });
  assert.equal(await checkConnection({ url, token }), undefined);
});

test("reject other MCP servers and explain access failures without echoing server data", async t => {
  const response = t.mock.method(globalThis, "fetch", async () => Response.json({ result: { serverInfo: { name: "other" } } }));
  assert.match(await checkConnection({ url, token }), /Switchboard hub/);
  for (const [status, expected] of [[401, /rejected/], [403, /paused/], [409, /Approve/], [503, /locked/]]) {
    response.mock.mockImplementation(async () => new Response(token, { status }));
    const error = await checkConnection({ url, token });
    assert.match(error, expected);
    assert(!error.includes(token));
  }
  response.mock.mockImplementation(async () => { throw new Error(token); });
  assert.match(await checkConnection({ url, token }), /Check the hub URL/);
});
