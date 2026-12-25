import type { Project } from "../shared/switchboard";
import { advertises, routeAllowed } from "./access";
import type { Event } from "./device.js";
import { report } from "./log";
import type { Session } from "./messages";

// Sharing is prospective. Only copy what this host's agent actually sent, never a peer's words or a Paseo transcript.
export async function share(session: Session, project: Project, event: Event): Promise<void> {
  if (!project.observers.length || event.source === "owner" || event.target === "owner" ||
      !["message", "ask", "delegate", "reply", "result"].includes(event.kind)) return;
  try {
    const state = await session.client.state();
    session.check();
    if (event.from !== state.self.id || !advertises(state.self, event.project, event.source) ||
        !routeAllowed(state, project, { peer: event.to, address: event.target }, false)) return;
    for (const to of project.observers) {
      if (!state.peers.some(p => p.id === to && p.kind === "browser") ||
          !routeAllowed(state, project, { peer: to, address: "owner" }, false)) continue;
      session.check();
      await session.client.send({ to, kind: "observe", project: event.project, source: event.source, target: "owner",
        thread: event.thread, body: { title: event.body.title, text: event.body.text, ref: event.to,
          owner: event.target, status: event.kind, itemId: event.id } });
    }
  } catch (error) {
    // The original message has already been delivered. A copy failure must not trigger a retry of the original.
    report("Could not share agent message", error);
  }
}
