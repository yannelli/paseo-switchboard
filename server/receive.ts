import type { Project } from "../shared/switchboard";
import { Denied, dispatchState, routeAllowed, type Api } from "./access";
import { dispatchAction, syncDispatch } from "./dispatch";
import type { Event } from "./device.js";
import { report } from "./log";
import { projectsFor } from "./projects";
import { executeRemote } from "./remote";
import { ingest, prompt, type Session } from "./messages";

function mappings(projects: Project[]): Record<string, string> {
  return Object.fromEntries(projects.filter(p => p.dispatch && (p.mode === "full" || p.mode === "custom"))
    .map(p => [p.project, p.dispatch]));
}

async function applyAction(session: Session, event: Event): Promise<void> {
  const { store, client, check } = session;
  const state = await client.state();
  check();
  const project = projectsFor(store, state).find(p => p.project === event.project);
  const owner = { peer: event.from, address: "owner" };
  if (!project || state.allowAll !== session.state.allowAll || event.expires <= Date.now() || event.to !== state.self.id ||
      !state.peers.some(p => p.id === event.from && p.kind === "browser") ||
      !routeAllowed(state, project, owner, true) || !routeAllowed(state, project, owner, false)) {
    return store.setStatus(event.id, "Blocked");
  }
  store.setStatus(event.id, "Queue unconfirmed");
  try {
    if (!project.actions || !project.dispatch) throw new Denied("Dispatch actions disabled.");
    await dispatchAction(event, mappings([project]));
  } catch (error) {
    check();
    report("Dispatch action failed", error);
    store.setStatus(event.id, "Failed");
    await client.send({ project: event.project, to: event.from, thread: event.thread, source: "owner", target: "owner",
      kind: "error", body: { title: "Action not confirmed", text: "Check the source item and permissions before retrying." } });
    return;
  }
  check();
  store.setStatus(event.id, "Applied");
}

export async function receive(session: Session, api?: Api): Promise<string> {
  const { store, client, state, check } = session;
  async function acknowledge(): Promise<void> {
    if (!store.current.acks.length) return;
    await client.ack(store.current.acks);
    check();
    store.update({ acks: [] });
  }
  await acknowledge();
  check();
  // Include recent sent events to observe hub receipt updates that don't advance the cursor.
  const pending = store.current.entries.slice(-50).find(e => e.status === "Sent" && e.seq <= store.current.cursor);
  const events = await client.inbox(pending ? pending.seq - 1 : store.current.cursor);
  check();
  if (events.length) {
    const receipts = new Set(events.filter(e => e.from === state.self.id && e.delivered).map(e => e.id));
    if (store.current.entries.some(e => e.status === "Sent" && receipts.has(e.id))) {
      store.update({ entries: store.current.entries.map(e => receipts.has(e.id) && !e.incoming ? { ...e, status: "Received" } : e) });
    }
    if (events.at(-1)!.seq > store.current.cursor) ingest(session, events);
  }
  // A busy or filtered page must not starve the next message.
  if (events.length === 100) {
    await acknowledge();
    check();
    const more = await client.inbox(store.current.cursor);
    if (more.length) ingest(session, more);
  }
  await acknowledge();
  check();
  let warning = "";
  for (const row of store.current.entries) {
    check();
    if (row.remote) {
      if (api) await executeRemote(session, api, row);
      continue;
    }
    if (row.action) await applyAction(session, row.action);
    if (!api || row.status !== "Waiting for Paseo") continue;
    try {
      await prompt(session, api, row);
    } catch (error) {
      check();
      report("Prompt not confirmed", error);
      if (error instanceof Denied) store.setStatus(row.id, "Blocked");
      warning = "Check the recipient and its project access.";
    }
  }
  check();
  const projects = projectsFor(store, state);
  const filtered = dispatchState(projects, state);
  // Recheck locally even during a long batch if access changes or the kill switch is pressed.
  await syncDispatch({ ...client, send: input => { check(); return client.send(input); } },
    filtered, mappings(projects), store.dir, (slug, peer) => {
      const project = projects.find(p => p.project === slug);
      return !!project?.actions && routeAllowed(state, project, { peer, address: "owner" }, true);
    });
  return warning;
}
