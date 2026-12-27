import { platform } from "node:os";
import { isDeepStrictEqual } from "node:util";
import { authorizeActor, type Api } from "./access";
import type { Endpoint, Profile, State } from "./device.js";
import { report } from "./log";
import type { Client, Session } from "./messages";
import { eligible, projectsFor } from "./projects";
import type { Store } from "./store";

// Older hubs reject unknown fields. Never publish a restricted alias as writable.
function endpoint(state: State, entry: Endpoint, read: boolean): Endpoint[] {
  if (read && !state.endpointReadOnly && state.self.projects[entry.project] !== "read") return [];
  return [{ ...entry, ...(read && state.endpointReadOnly ? { readOnly: true } : {}) }];
}

async function publish(client: Client, state: State, profile: Profile): Promise<void> {
  const { description, tags, platform, endpoints, workspaces, chats } = state.self;
  if (isDeepStrictEqual(profile, { description, tags, platform, endpoints, ...(workspaces ? { workspaces } : {}), ...(chats ? { chats } : {}) })) return;
  await client.publish(profile);
  Object.assign(state.self, profile);
}

// Keep queued addresses without replaying stale activity or a superseded grant.
export async function clearActivity(client: Client, state: State, store: Store): Promise<void> {
  const { description, tags, platform, endpoints } = state.self;
  const projects = projectsFor(store, state);
  const inactive = endpoints.flatMap(({ status, readOnly, ...entry }) => {
    const p = projects.find(p => p.project === entry.project);
    if (!p || p.mode === "off" || !Object.hasOwn(state.self.projects, entry.project) || state.excluded?.includes(entry.project)) return [];
    if (entry.address === "owner") return [entry];
    const restricted = !state.allowAll || store.current.projects.length > 0 ||
      store.current.agentRules.some(row => row.project === entry.project);
    if (restricted && !p.agents.some(a => a.address === entry.address)) return [];
    return endpoint(state, entry, !!readOnly || p.mode === "read" || !!p.readers?.has(entry.address));
  });
  await publish(client, state, { description, tags, platform, endpoints: inactive });
}

export async function publishRoster({ store, state, client, check }: Session, api?: Api): Promise<void> {
  const { profile: { description, tags }, paused } = store.current;
  const endpoints: Endpoint[] = [];
  const projects = projectsFor(store, state);
  for (const p of projects) {
    if (paused || p.mode === "off" || state.excluded?.includes(p.project) ||
        (!state.allowAll && !Object.hasOwn(state.self.projects, p.project))) continue;
    if (state.allowAll && !p.agents.length && p.project !== "general" &&
        !store.current.projects.some(saved => saved.project === p.project)) continue;
    const capabilities = ["message", "ask", "delegate", "reply"];
    endpoints.push({ project: p.project, address: "owner", title: "Inbox", capabilities });
    for (const { address, agentId } of p.agents) {
      const open = state.allowAll ? store.opened.get(agentId) : undefined;
      if (state.allowAll) {
        if (!open || open.project !== p.project || open.address !== address) continue;
      } else if (api) {
        // Strict never enumerates chats or publishes their titles or activity.
        try {
          const agent = (await api.agents.ref(agentId).refresh())?.agent;
          if (!agent || agent.id !== agentId || !eligible(agent) ||
              await authorizeActor(api, projects, agent, p) !== address) continue;
        } catch (error) {
          report("Alias unavailable", error);
          continue;
        }
      }
      const read = p.mode === "read" || !!p.readers?.has(address);
      endpoints.push(...endpoint(state, { project: p.project, address, title: open?.title || address,
        capabilities: read ? ["message", "ask", "delegate"] : capabilities,
        ...(state.directory && open?.workspace ? { workspace: open.workspace } : {}),
        ...(state.directory && open?.provider ? { provider: open.provider } : {}),
        ...(state.endpointStatus && open ? { status: open.status } : {}) }, read));
    }
  }
  // Paseo orders by last update. Activity unrelated to the directory must not cause a publish.
  endpoints.sort((a, b) => a.project.localeCompare(b.project) || Number(b.address === "owner") - Number(a.address === "owner") ||
    a.address.localeCompare(b.address));
  check();
  const workspaces = state.allowAll && state.directory && !paused
    ? store.workspaces.filter(w => Object.hasOwn(state.self.projects, w.project) && !state.excluded?.includes(w.project)) : [];
  const chats = state.allowAll && state.chatDirectory && !paused
    ? store.chats.filter(c => Object.hasOwn(state.self.projects, c.project) && !state.excluded?.includes(c.project)) : [];
  await publish(client, state, { description, tags, platform: platform(), endpoints, ...(chats.length ? { chats } : {}), ...(workspaces.length ? { workspaces } : {}) });
}
