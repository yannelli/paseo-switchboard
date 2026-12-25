import { createHash } from "node:crypto";
import { agentAccess, type AgentRules } from "../shared/agent-rules";
import type { Project, Route } from "../shared/switchboard";
import { Denied, placement, type ActiveProject, type Actor, type Api } from "./access";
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

export function updatedRules(store: Store, project: string, rules: AgentRules) {
  const next = store.current.agentRules.filter(row => row.project !== project);
  if (rules.fallback !== "full" || rules.exceptions.length) next.push({ project, rules });
  if (next.length > 64) throw new Denied("Too many project rules.");
  return next;
}

function access(store: Store, state: State, project: string, id: string) {
  if (!Object.hasOwn(state.self.projects, project)) return "off";
  const rules = store.current.agentRules.find(row => row.project === project)?.rules;
  return agentAccess(rules, id, state.self.projects[project]);
}

async function automatic(store: Store, state: State, api: Api, agent: Actor & { title?: string | null }) {
  if (!state.allowAll || store.current.projects.some(p => p.agents.some(a => a.agentId === agent.id))) return;
  const { cwd, slug } = await placement(api, store.current.projects, agent);
  const project = slug ?? "general";
  if (access(store, state, project, agent.id) === "off") return;
  const address = "agent-" + createHash("sha256").update(agent.id).digest("hex").slice(0, 12);
  const title = Array.from(agent.title?.trim() || "").slice(0, 45).join("");
  return { project, cwd, address, title };
}

export async function register(store: Store, state: State, api: Api, agent: Actor, check: () => void): Promise<void> {
  const entry = await automatic(store, state, api, agent);
  check();
  store.opened.delete(agent.id);
  if (entry) store.opened.set(agent.id, entry);
}

export async function* interactiveAgents(api: Api) {
  let cursor: string | undefined;
  do {
    const { entries, pageInfo } = await api.agents.list({
      filter: { statuses: ["idle", "running"], excludeSubagents: true, includeArchived: false },
      includeBackground: false, order: "updated_at", page: { limit: 100, cursor },
    });
    for (const { agent } of entries) {
      if (!agent.background && !agent.archivedAt && !agent.internal && !agent.providerUnavailable &&
          ["idle", "running"].includes(agent.status)) yield agent;
    }
    const after = pageInfo.hasMore ? pageInfo.nextCursor ?? undefined : undefined;
    if (after && after === cursor) throw new Error("Paseo repeated an agent page");
    cursor = after;
  } while (cursor);
}

// Publish only interactive destinations. Never fetch a transcript or publish a folder.
export async function discover(store: Store, state: State, api: Api, check: () => void): Promise<void> {
  if (!state.allowAll) return;
  const next: Store["opened"] = new Map();
  for await (const agent of interactiveAgents(api)) {
    check();
    try {
      const entry = await automatic(store, state, api, agent);
      if (entry) next.set(agent.id, entry);
    } catch (error) {
      // Old worktrees can be removed while their chats still exist in Paseo.
      if (!(error instanceof Denied)) throw error;
    }
    if (next.size > 3700) throw new Error("Too many agent addresses");
  }
  check();
  store.opened.clear();
  for (const [id, entry] of next) store.opened.set(id, entry);
}

// Never add discovered working directories to the trusted roots of a saved grant.
export function projectsFor(store: Store, state?: State): ActiveProject[] {
  const configured = store.current.projects;
  if (!state?.allowAll) return configured;
  const names = new Set([...Object.keys(state.self.projects), ...configured.map(p => p.project)]);
  return Array.from(names, project => {
    const p = configured.find(p => p.project === project);
    const agents: Project["agents"] = [];
    const automatic = new Set<string>();
    const readers = new Set<string>();
    const add = (agentId: string, address: string) => {
      const level = access(store, state, project, agentId);
      if (level === "off") return;
      if (level === "read") readers.add(address);
      agents.push({ address, agentId, prompt: level === "full" });
    };
    for (const a of p?.agents ?? []) add(a.agentId, a.address);
    for (const [agentId, open] of store.opened) {
      if (open.project !== project || p?.agents.some(a => a.address === open.address) ||
          configured.some(c => c.agents.some(a => a.agentId === agentId))) continue;
      add(agentId, open.address);
      automatic.add(agentId);
    }
    return { project, roots: p?.roots ?? [], automatic, readers, mode: "full", tools: [], agents,
      permissions: [], inbound: [], outbound: [], observers: p?.observers ?? [], dispatch: p?.dispatch ?? "", actions: !!p?.dispatch };
  });
}
