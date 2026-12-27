import type { PluginHandlerContext } from "@getpaseo/plugin/server";
import { realpathSync, statSync } from "node:fs";
import { isAbsolute, parse, relative, resolve, sep } from "node:path";
import { homedir } from "node:os";
import { tools, type Project, type Route, type Tool } from "../shared/switchboard";
import { report } from "./log";
import type { Peer, State } from "./device.js";

export type Api = PluginHandlerContext["paseo"];
export type Actor = { id: string; cwd: string; workspaceId?: string | null };
export class Denied extends Error {}

export function contains(root: string, cwd: string): boolean {
  const part = relative(root, cwd);
  return part !== ".." && !part.startsWith(".." + sep) && !isAbsolute(part);
}

function directory(path: string): string {
  if (path && isAbsolute(path)) {
    try {
      const real = realpathSync(path);
      if (statSync(real).isDirectory()) return real;
    } catch (error) {
      report("Folder unavailable", error);
    }
  }
  throw new Denied("Choose an existing absolute project folder.");
}

export function validateProject(others: Project[], input: Project, allowAll = false): Project {
  const roots = input.roots.map(directory);
  const occupied = others.flatMap(p => p.roots);
  for (const root of roots) {
    if (root === parse(root).root || contains(root, homedir())) throw new Denied("Choose a narrower project folder.");
    if (occupied.some(other => contains(root, other) || contains(other, root))) throw new Denied("Project folders cannot overlap.");
    occupied.push(root);
  }
  const ids = new Set(others.flatMap(p => p.agents.map(a => a.agentId)));
  const aliases = new Set<string>();
  for (const agent of input.agents) {
    if (ids.has(agent.agentId) || aliases.has(agent.address)) throw new Denied("Use unique aliases and agent IDs.");
    aliases.add(agent.address);
    ids.add(agent.agentId);
  }
  for (const rule of input.permissions) {
    if ((rule.local !== "owner" && !aliases.has(rule.local)) ||
        (rule.direction === "inbound" ? rule.local : rule.address) === "owner" ||
        !includes(input.inbound, rule.peer, rule.address) || !includes(input.outbound, rule.peer, rule.address)) {
      throw new Denied("Remote controls need a local endpoint and a two-way route to a host agent.");
    }
    if (["start", "stop"].includes(rule.operation) !== !!rule.script) throw new Denied("Specify a name only for script controls.");
  }
  if (new Set(input.observers).size !== input.observers.length ||
      !allowAll && input.observers.some(peer => !includes(input.outbound, peer, "owner"))) throw new Denied("Sharing needs an outbound browser route.");
  if (input.dispatch && others.some(p => p.dispatch === input.dispatch)) throw new Denied("Dispatch project already mapped.");
  if (input.actions && !input.dispatch) throw new Denied("Enter the Dispatch project ID first.");
  if (others.length >= 32 || ids.size + others.length + 1 > 256) throw new Denied("Too many endpoints.");
  return { ...input, roots };
}

export type ActiveProject = Project & { automatic?: Set<string>; readers?: Set<string> };

export async function authorizeActor(api: Api, projects: Project[], actor: Actor, project: ActiveProject): Promise<string> {
  const grant = project.agents.find(a => a.agentId === actor.id);
  if (project.mode === "off" || !grant) throw new Denied("Agent not granted access.");
  const { slug } = await placement(api, projects, actor);
  if ((slug ?? (project.automatic?.has(actor.id) ? "general" : undefined)) !== project.project) {
    throw new Denied("Agent outside the project folders.");
  }
  return grant.address;
}

// Only the daemon can establish a checkout's parent. Never infer it from a name or .git file.
export async function placement(api: Api, projects: Project[], actor: Actor) {
  const cwd = directory(actor.cwd);
  if (!projects.some(p => p.roots.length)) return { cwd, slug: undefined };
  const paths = [cwd];
  if (projects.some(p => p.roots.some(root => contains(root, actor.cwd) && !contains(root, cwd)))) {
    throw new Denied("Agent outside the project folders.");
  }
  if (actor.workspaceId) {
    const ws = await api.workspaces.ref(actor.workspaceId).refresh().catch(error => {
      report("Workspace unavailable", error);
      throw new Denied("Workspace unavailable.");
    });
    if (!ws || ws.id !== actor.workspaceId || ws.archivingAt || !ws.projectRootPath) throw new Denied("Workspace unavailable.");
    const root = directory(ws.projectRootPath);
    const checkout = ws.workspaceDirectory ? directory(ws.workspaceDirectory) : root;
    if (!contains(checkout, cwd)) throw new Denied("Workspace unavailable.");
    if (ws.workspaceKind === "worktree") {
      if (!ws.workspaceDirectory) throw new Denied("Worktree unavailable.");
      paths.push(resolve(root, relative(checkout, cwd)));
    } else if (!contains(root, cwd)) throw new Denied("Workspace unavailable.");
  }
  const matches = projects.flatMap(p => p.roots.filter(root => paths.some(path => contains(root, path)))
    .map(root => ({ root, slug: p.project })));
  if (matches.length > 1 || matches.some(m => directory(m.root) !== m.root)) throw new Denied("Check the project folders.");
  return { cwd, slug: matches[0]?.slug };
}

export function allowedTools(project: Project, allowAll = false): readonly Tool[] {
  if (allowAll) return tools;
  switch (project.mode) {
    case "full": return project.permissions.some(p => p.direction === "outbound" && p.local !== "owner")
      ? tools : tools.filter(key => key !== "remote");
    case "read": return ["find", "status"];
    case "custom": return project.tools;
    case "off": return [];
  }
}

export function agentTools(state: State, project: ActiveProject, alias: string): readonly Tool[] {
  const tools = allowedTools(project, state.allowAll);
  if (!Object.hasOwn(state.self.projects, project.project) || !project.agents.some(a => a.address === alias)) return [];
  if (state.self.projects[project.project] === "read" || project.readers?.has(alias) || readOnly(state.self, project.project, alias)) {
    return tools.filter(key => key === "find" || key === "status");
  }
  return tools;
}

export function includes(routes: Route[], peer: string, address: string): boolean {
  return routes.some(route => route.peer === peer && route.address === address);
}

export function readOnly(peer: Peer, project: string, address: string): boolean {
  return peer.endpoints.some(e => e.project === project && e.address === address && e.readOnly);
}

export function advertises(peer: Peer, project: string, address: string): boolean {
  return Object.hasOwn(peer.projects, project) && (address === "owner" && !peer.external || (peer.kind === "host" &&
    peer.endpoints.some(e => e.project === project && e.address === address)));
}

export function routeAllowed(state: State, p: ActiveProject, route: Route & { local?: string }, inbound: boolean): boolean {
  const local = route.peer === state.self.id;
  const peer = local ? state.self : state.peers.find(other => other.id === route.peer);
  return !!peer && (!local || !!state.allowAll && route.address !== "owner" && route.local !== "owner" && route.local !== route.address) && p.mode !== "off" && Object.hasOwn(state.self.projects, p.project) &&
    (inbound ? peer.projects[p.project] === "full" && !readOnly(peer, p.project, route.address) :
      !p.readers?.has(route.local ?? "owner") && p.mode !== "read" && state.self.projects[p.project] === "full") &&
    (state.allowAll || includes(inbound ? p.inbound : p.outbound, peer.id, route.address)) && advertises(peer, p.project, route.address);
}

export function dispatchState(projects: Project[], state: State): State {
  return { ...state, peers: state.peers.filter(peer => peer.kind === "browser").map(peer => ({ ...peer,
    projects: Object.fromEntries(Object.entries(peer.projects).filter(([slug]) => projects.some(p =>
      p.project === slug && !!p.dispatch && routeAllowed(state, p, { peer: peer.id, address: "owner" }, false)))),
  })) };
}
