import assert from "node:assert/strict";
import { test } from "node:test";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fixture, load } from "./fixture.mjs";

const { composeCommand, needsUpgrade, releaseRpc } = load("../shared/hub-release.ts");
const hash = text => createHash("sha256").update(text).digest("hex");
const info = { latest: "1.10.0", installed: "1.9.0", healthy: true, kit: hash("kit"), helper: hash("helper") };
const url = "https://hub.example.org";

test("Compose command pins both assets and passes only the helper interface", t => {
  const { home } = fixture(t);
  for (const invalid of ["", "a;ls", "-x", "bad/dir", "$(id)", "a\nb", "a".repeat(64)]) {
    assert.equal(composeCommand(info, url, invalid), undefined);
  }
  for (const origin of ["http://localhost", url + ":1234", url + "/path", url + ";ls", "https://a..com"]) {
    assert.equal(composeCommand(info, origin, "lab"), undefined);
  }
  for (const change of [{ helper: undefined }, { helper: "bad" }, { kit: "bad" }, { healthy: false },
    { latest: "1.2.3;ls" }, { latest: "1.9.0" }, { latest: "1.10.0-beta" }]) {
    assert.equal(composeCommand({ ...info, ...change }, url, "lab"), undefined);
  }
  assert.ok(needsUpgrade(info));
  const command = composeCommand(info, url, "lab-1");
  const env = { PATH: home + ":/usr/bin:/bin", HOME: home, TMPDIR: home };
  const stub = (name, text) => {
    writeFileSync(join(home, name), "#!/bin/sh\nset -eu\n" + text);
    chmodSync(join(home, name), 0o700);
  };
  stub("curl", `case "$9" in
  https://github.com/yannelli/paseo-switchboard-hub/releases/download/v1.10.0/upgrade-compose.py) printf helper > "$8";;
  https://github.com/yannelli/paseo-switchboard-hub/releases/download/v1.10.0/switchboard-setup.zip) printf kit > "$8";;
  *) exit 42;;
esac`);
  stub("python3", 'echo "$@" > "$HOME/invocation"');
  const run = input => execFileSync("/bin/sh", ["-c", input], { env, stdio: "pipe" });
  for (const digest of [info.kit, info.helper]) assert.throws(() => run(command.replaceAll(digest, "0".repeat(64))));
  assert.throws(() => readFileSync(join(home, "invocation")), { code: "ENOENT" });
  run(command);
  assert.equal(readFileSync(join(home, "invocation"), "utf8").trim(),
    "-I upgrade-compose.py 1.10.0 " + info.kit + " lab-1 hub.example.org");
});

test("legacy hub checks authenticate first and never forward pairing credentials", async t => {
  const { host, client, store } = fixture(t);
  const origin = store.current.credentials.url;
  const base = "https://github.com/yannelli/paseo-switchboard-hub/releases/";
  const meta = { draft: false, prerelease: false, tag_name: "v1.10.0", html_url: base + "tag/v1.10.0",
    assets: ["switchboard-setup.zip", "upgrade-compose.py"].map((name, i) => ({
      name, size: 100, state: "uploaded", digest: "sha256:" + (i ? info.helper : info.kit),
      browser_download_url: base + "download/v1.10.0/" + name,
    })) };
  assert.equal(releaseRpc.input.safeParse({ host: "host", url }).success, false);
  const calls = [];
  t.mock.method(globalThis, "fetch", async (target, options) => {
    calls.push(target);
    assert.equal(options.redirect, "error");
    assert.equal(options.headers, undefined);
    if (target === origin + "/health") return new Response(null, { status: 204 });
    assert.equal(target, "https://api.github.com/repos/yannelli/paseo-switchboard-hub/releases/latest");
    return Response.json(meta);
  });
  client.manage = async () => { throw new Error("denied"); };
  await assert.rejects(host.release("host"), /denied/);
  assert.equal(calls.length, 0);
  client.manage = async () => ({ Strict: true, Locked: false, URL: origin, Version: "1.9.0", Revision: 1,
    InviteExpires: 0, Devices: [], Audit: [], Projects: [], Pending: 0, Delivered: 0, Expiring: 0 });
  assert.deepEqual(await host.release("host"), info);
  meta.assets.push(meta.assets[0]);
  await assert.rejects(host.release("host"));
  meta.assets.pop();
  meta.prerelease = true;
  await assert.rejects(host.release("host"));
});
