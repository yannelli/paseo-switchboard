import { createHash } from "node:crypto";
import { realpathSync } from "node:fs";
import { type Project, type Route } from "../shared/switchboard";
import { contains, type Actor, type Api } from "./access";
import type { State } from "./device.js";
import type { Store } from "./store";

export function routes(state: State, p: Project): Route[] {
  if (!state.allowAll) return [...p.inbound, ...p.outbound];
  return state.peers.flatMap(peer => {
    if (!Object.hasOwn(peer.projects, p.project)) return [];
    const names = new Set(["owner", ...peer.endpoints.filter(e => e.project === p.project).map(e => e.address)]);
    return [...names].map(address => ({ peer: peer.id, address }));
  });
}

type Destination = { project: string; address: string; cwd: string; title: string };

function destination(store: Store, state: State, agent: Actor & { title?: string | null }): Destination | undefined {
  const cwd = realpathSync(agent.cwd);
  const mapped = store.current.projects.find(p => p.agents.some(a => a.agentId === agent.id));
  if (mapped) {
    const { project } = mapped;
    if (!Object.hasOwn(state.self.projects, project) || !mapped.roots.some(root => contains(root, cwd))) return;
    const address = mapped.agents.find(a => a.agentId === agent.id)!.address;
    return { project, address, cwd, title: "" };
  }
  const local = store.current.projects.find(p => p.roots.some(root => contains(root, cwd)));
  const project = local?.project ?? "general";
  if (!Object.hasOwn(state.self.projects, project)) return;
  const address = "agent-" + createHash("sha256").update(agent.id).digest("hex").slice(0, 12);
  const title = Array.from(agent.title?.trim() || "").slice(0, 45).join("");
  return { project, cwd, address, title };
}

type SessionInfo = {
  status: string; archivedAt?: string | null; background?: boolean; internal?: boolean;
  providerUnavailable?: boolean; parentAgentId?: string | null;
};

export function eligible<T extends SessionInfo>(agent: T): agent is T & { status: "running" | "idle" } {
  return !agent.background && !agent.internal && !agent.archivedAt && !agent.providerUnavailable &&
    !agent.parentAgentId && (agent.status === "running" || agent.status === "idle");
}

// Publish only interactive destinations. Never fetch a transcript or publish a folder.
export async function discover(store: Store, state: State, api: Api, check: () => void): Promise<void> {
  if (!state.allowAll) return;
  const next: Store["opened"] = new Map();
  let cursor: string | undefined;
  do {
    const { entries, pageInfo } = await api.agents.list({
      filter: { statuses: ["idle", "running"], excludeSubagents: true, includeArchived: false },
      includeBackground: false, order: "updated_at", page: { limit: 100, cursor },
    });
    check();
    for (const { agent } of entries) {
      if (!eligible(agent)) continue;
      try {
        const entry = destination(store, state, agent);
        if (entry) next.set(agent.id, { ...entry, status: agent.status });
      } catch (error) {
        // Old worktrees can be removed while their chats still exist in Paseo.
        if (!["ENOENT", "EACCES", "ENOTDIR"].includes((error as NodeJS.ErrnoException).code ?? "")) throw error;
      }
    }
    if (next.size > 3700) throw new Error("Too many agent addresses");
    const after = pageInfo.hasMore ? pageInfo.nextCursor ?? undefined : undefined;
    if (after && after === cursor) throw new Error("Paseo repeated an agent page");
    cursor = after;
  } while (cursor);
  store.opened.clear();
  for (const [id, entry] of next) store.opened.set(id, entry);
}

// Keep strict settings intact. Effective permissions follow the current hub state,
// including on the first connection after an upgrade.
export function projectsFor(store: Store, state?: State, opening?: Actor): Project[] {
  const configured = store.current.projects;
  if (!state?.allowAll) return configured;
  // An open hook can prepare tools before the agent is listed. Only discovery publishes it.
  const candidate = opening && destination(store, state, opening);
  const opened: Map<string, Destination> = candidate ? new Map(store.opened) : store.opened;
  if (opening && candidate) opened.set(opening.id, candidate);
  const names = new Set([...Object.keys(state.self.projects), ...configured.map(p => p.project)]);
  return Array.from(names, project => {
    const p = configured.find(p => p.project === project);
    const agents = p?.agents.map(a => ({ ...a, prompt: true })) ?? [];
    const roots = [...(p?.roots ?? [])];
    for (const [agentId, open] of opened) {
      if (open.project !== project || agents.some(a => a.address === open.address) ||
          configured.some(c => c.agents.some(a => a.agentId === agentId))) continue;
      agents.push({ address: open.address, agentId, prompt: true });
      if (!roots.includes(open.cwd)) roots.push(open.cwd);
    }
    return { project, roots, mode: "full", tools: [], agents, permissions: [], inbound: [], outbound: [],
      observers: p?.observers ?? [], dispatch: p?.dispatch ?? "", actions: !!p?.dispatch };
  });
}
