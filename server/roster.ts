import { platform } from "node:os";
import { isDeepStrictEqual } from "node:util";
import type { Endpoint, Profile, State } from "./device.js";
import type { Client, Session } from "./messages";
import { projectsFor } from "./projects";

// Keep addresses for queued mail without claiming the last observed activity is still current.
export async function clearActivity(client: Client, state: State): Promise<void> {
  const { description, tags, platform, endpoints } = state.self;
  if (!state.endpointStatus || !endpoints.some(e => e.status)) return;
  const inactive = endpoints.map(({ status, ...endpoint }) => endpoint);
  await client.publish({ description, tags, platform, endpoints: inactive });
  state.self.endpoints = inactive;
}

export async function publishRoster({ store, state, client, check }: Session): Promise<void> {
  const { profile: { description, tags }, paused } = store.current;
  const endpoints: Endpoint[] = [];
  for (const p of projectsFor(store, state)) {
    if (paused || p.mode === "off" || state.excluded?.includes(p.project) ||
        (!state.allowAll && !Object.hasOwn(state.self.projects, p.project))) continue;
    if (state.allowAll && !p.agents.length && p.project !== "general" &&
        !store.current.projects.some(saved => saved.project === p.project)) continue;
    const capabilities = ["message", "ask", "delegate", "reply"];
    endpoints.push({ project: p.project, address: "owner", title: "Inbox", capabilities });
    for (const { address, agentId } of p.agents) {
      const open = state.allowAll ? store.opened.get(agentId) : undefined;
      endpoints.push({ project: p.project, address, title: open?.title || address, capabilities,
        // Older hubs reject unknown fields on publish.
        ...(state.endpointStatus && open ? { status: open.status } : {}) });
    }
  }
  // Paseo orders by last update. Activity unrelated to the directory must not cause a publish.
  endpoints.sort((a, b) => a.project.localeCompare(b.project) || Number(b.address === "owner") - Number(a.address === "owner") ||
    a.address.localeCompare(b.address));
  const profile: Profile = { description, tags, platform: platform(), endpoints };
  const self = state.self;
  if (isDeepStrictEqual(profile, { description: self.description, tags: self.tags, platform: self.platform, endpoints: self.endpoints })) return;
  await client.publish(profile);
  check();
  Object.assign(self, profile);
}
