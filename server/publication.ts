import { platform } from "node:os";
import { authorizeActor, type Api } from "./access";
import type { Profile, State } from "./device.js";
import { report } from "./log";
import { projectsFor } from "./projects";
import type { Store } from "./store";

export async function publishable(store: Store, state: State, api?: Api): Promise<Profile> {
  const { profile: { description, tags }, paused } = store.current;
  const endpoints: Profile["endpoints"] = [];
  const projects = projectsFor(store, state);
  for (const p of projects) {
    if (paused || p.mode === "off" || state.excluded?.includes(p.project) ||
        (!state.allowAll && !Object.hasOwn(state.self.projects, p.project))) continue;
    if (state.allowAll && !p.agents.length && p.project !== "general" &&
        !store.current.projects.some(saved => saved.project === p.project)) continue;
    const capabilities = ["message", "ask", "delegate", "reply"];
    endpoints.push({ project: p.project, address: "owner", title: "Inbox", capabilities });
    for (const { agentId, address } of p.agents) {
      // Automatic destinations were checked in discovery. Named aliases can move too.
      if (!api && state.allowAll && store.current.agentRules.length) continue;
      if (api && !p.automatic?.has(agentId)) {
        try {
          const agent = (await api.agents.ref(agentId).refresh())?.agent;
          if (!agent || agent.id !== agentId || agent.archivedAt || agent.internal || agent.background ||
              agent.providerUnavailable || await authorizeActor(api, projects, agent, p) !== address) continue;
        } catch (error) {
          report("Alias unavailable", error);
          continue;
        }
      }
      const title = (state.allowAll && store.opened.get(agentId)?.title) || address;
      endpoints.push({ project: p.project, address, title, capabilities,
        ...(p.readers?.has(address) ? { readOnly: true } : {}) });
    }
  }
  return { description, tags, platform: platform(), endpoints };
}
