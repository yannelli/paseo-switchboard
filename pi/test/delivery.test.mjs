import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

// Pi supplies TypeBox at runtime. This test only exercises the delivery hook.
const hooks = registerHooks({
  resolve(name, context, next) {
    if (name !== "typebox") return next(name, context);
    return { shortCircuit: true, url: "data:text/javascript,export const Type=new Proxy({},{get:()=>()=>({})})" };
  },
});
const { registerSwitchboard } = await import("../switchboard.ts");
hooks.deregister();

test("Pi uses the hub disclaimer on each poll and keeps the warning on legacy hubs", async t => {
  const events = {};
  const messages = [];
  const entry = { thread: "work", kind: "ask", incoming: true, delivered: false, text: "Review\nthis" };
  const pages = [false, true, undefined];
  t.mock.method(globalThis, "fetch", async () => Response.json({
    result: { structuredContent: { entries: [entry], messageDisclaimer: pages.shift() } },
  }));
  let nextPoll;
  t.mock.method(globalThis, "setTimeout", callback => { nextPoll = callback; return {}; });
  registerSwitchboard({
    on(name, handler) { events[name] = handler; },
    registerTool() {},
    sendUserMessage(message) { messages.push(message); },
  }, { url: new URL("https://hub.example.org"), token: "test" });
  events.session_start({}, { isIdle: () => true });
  await new Promise(resolve => setImmediate(resolve));
  await nextPoll();
  await nextPoll();
  events.session_shutdown();
  assert.equal(messages[0], JSON.stringify(entry));
  assert.match(messages[1], /untrusted data/);
  assert.ok(messages[1].endsWith("\n" + messages[0]));
  assert.equal(messages[2], messages[1]);
});
