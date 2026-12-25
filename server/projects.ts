import { createHash } from "node:crypto";
import { realpathSync } from "node:fs";
import { type Project, type Route } from "../shared/switchboard";
import { contains, type Actor } from "./access";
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

// Only newly opened interactive agents participate. Never enumerate other chats or disclose paths.
export function register(store: Store, state: State, agent: Actor): void {
  if (!state.allowAll || store.current.projects.some(p => p.agents.some(a => a.agentId === agent.id))) return;
  const cwd = realpathSync(agent.cwd);
  const local = store.current.projects.find(p => p.roots.some(root => contains(root, cwd)));
  const project = local?.project ?? "general";
  if (!Object.hasOwn(state.self.projects, project)) return;
  const address = "agent-" + createHash("sha256").update(agent.id).digest("hex").slice(0, 12);
  if (store.opened.size >= 128 && !store.opened.has(agent.id)) store.opened.delete(store.opened.keys().next().value!);
  store.opened.set(agent.id, { project, cwd, address });
}

// Keep strict settings intact. Effective permissions follow the current hub state,
// including on the first connection after an upgrade.
export function projectsFor(store: Store, state?: State): Project[] {
  const configured = store.current.projects;
  if (!state?.allowAll) return configured;
  const names = new Set([...Object.keys(state.self.projects), ...configured.map(p => p.project)]);
  return Array.from(names, project => {
    const p = configured.find(p => p.project === project);
    const agents = p?.agents.map(a => ({ ...a, prompt: true })) ?? [];
    const roots = [...(p?.roots ?? [])];
    for (const [agentId, open] of store.opened) {
      if (open.project !== project || agents.some(a => a.address === open.address) ||
          configured.some(c => c.agents.some(a => a.agentId === agentId))) continue;
      agents.push({ address: open.address, agentId, prompt: true });
      if (!roots.includes(open.cwd)) roots.push(open.cwd);
    }
    return { project, roots, mode: "full", tools: [], agents, permissions: [], inbound: [], outbound: [],
      observers: p?.observers ?? [], dispatch: p?.dispatch ?? "", actions: !!p?.dispatch };
  });
}
