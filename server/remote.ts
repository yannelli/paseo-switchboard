import { execFile } from "node:child_process";
import { realpathSync } from "node:fs";
import { statfs } from "node:fs/promises";
import { availableParallelism, freemem, totalmem } from "node:os";
import { resolve } from "node:path";
import { promisify } from "node:util";
import { remote, type Permission, type Project, type Remote } from "../shared/switchboard";
import { advertises, authorizeActor, Denied, readOnly, routeAllowed, type ActiveProject, type Api } from "./access";
import type { Event, State } from "./device.js";
import { eligible, projectsFor } from "./projects";
import { report } from "./log";
import type { Session } from "./messages";
import type { RecordEntry } from "./store";

export function permit(state: State, project: ActiveProject, local: string, direction: Permission["direction"],
    request: Remote): Permission | undefined {
  if ((local !== "owner" && !project.agents.some(a => a.address === local)) ||
      project.readers?.has(local) || readOnly(state.self, project.project, local) || state.self.kind !== "host" || !advertises(state.self, project.project, local) ||
      !state.peers.some(peer => peer.id === request.peer && !peer.external && peer.kind === "host") ||
      !routeAllowed(state, project, request, true) || !routeAllowed(state, project, request, false)) return;
  if (state.allowAll) {
    if ((direction === "inbound" ? local : request.address) === "owner" ||
        ["start", "stop"].includes(request.operation) !== !!request.script) return;
    return { ...request, local, direction };
  }
  return project.permissions.find(p => p.direction === direction && p.local === local && p.peer === request.peer &&
    p.address === request.address && p.operation === request.operation && p.script === request.script);
}

function incoming(event: Event): Remote | undefined {
  const data = remote.safeParse({ peer: event.from, address: event.source,
    operation: event.body.ref, script: event.body.owner });
  const deadline = event.body.revision;
  if (data.success && event.kind === "remote" && event.id === event.thread && event.target !== "owner" &&
      deadline && deadline > Date.now() && deadline <= event.created + 150_000 && event.expires > Date.now()) return data.data;
}

export function accepts(state: State, project: Project, event: Event): boolean {
  const request = incoming(event);
  return !!request && !!permit(state, project, event.target, "inbound", request);
}

function valid(session: Session, state: State, row: RecordEntry, event: Event): Permission {
  session.check();
  const project = projectsFor(session.store, state).find(p => p.project === event.project);
  const request = incoming(event);
  const grant = project && request && permit(state, project, event.target, "inbound", request);
  if (!grant || !project || state.self.id !== event.to || state.allowAll !== session.state.allowAll || session.store.current.paused ||
      !project.agents.some(a => a.agentId === row.agentId && a.address === event.target)) {
    throw new Denied("Remote permission unavailable.");
  }
  return grant;
}

async function run(session: Session, api: Api, row: RecordEntry, event: Event): Promise<string> {
  const { store, client } = session;
  const rule = valid(session, session.state, row, event);
  const projects = projectsFor(store, session.state);
  const project = projects.find(p => p.project === row.project)!;
  const handle = api.agents.ref(row.agentId!);
  const agent = (await handle.refresh())?.agent;
  if (!agent || agent.id !== row.agentId || !eligible(agent) ||
      await authorizeActor(api, projects, agent, project) !== rule.local) throw new Denied("Agent unavailable.");

  const script = rule.script;
  if (script) {
    if (!agent.workspaceId) throw new Denied("Workspace unavailable.");
    const ws = await api.workspaces.ref(agent.workspaceId).refresh();
    if (!ws || ws.id !== agent.workspaceId || ws.archivingAt || !ws.workspaceDirectory ||
        !project.roots.includes(realpathSync(ws.projectRootPath)) ||
        realpathSync(ws.workspaceDirectory) !== realpathSync(agent.cwd)) throw new Denied("Workspace unavailable.");
  }
  const state = await client.state();
  valid(session, state, row, event);
  const { limits, entries } = store.current;
  const now = Date.now();
  const recent = limits.filter(l => l.inbound && l.agentId === agent.id && l.at > now - 3600000);
  if (recent.length >= 12 || recent.some(l => l.thread === row.thread)) throw new Denied("Remote limit reached.");
  // Save before any effect. Interrupted requests must never start a job twice.
  store.update({ limits: [...limits, { agentId: agent.id, at: now, inbound: true, thread: row.thread }],
    entries: entries.map(e => e.id === row.id ? { ...e, remote: undefined, status: "Queue unconfirmed" } : e) });
  switch (rule.operation) {
    case "capacity": {
      const disk = await statfs(agent.cwd);
      const mb = (n: number) => Math.floor(n / 1048576);
      return `${availableParallelism()} CPUs · ${mb(freemem())} of ${mb(totalmem())} MiB RAM free · ${mb(disk.bavail * disk.bsize)} MiB disk free`;
    }
    case "status": return "Agent: " + agent.status;
    case "reload":
      if (agent.status !== "idle" || agent.activeTurn || agent.nextTurnPending || agent.pendingPermissions.length) {
        throw new Denied("Only idle agents can reload.");
      }
      await handle.reload();
      return "Agent reloaded.";
    case "start": case "stop": {
      if (!script || !agent.workspaceId) throw new Denied("Script not granted.");
      // Only locally stored, validated script names and a daemon-verified workspace. No command text or output crosses hosts.
      const env = { ...process.env };
      for (const name of ["PASEO_HOST", "PASEO_AGENT_ID", "PASEO_WORKSPACE_ID", "PASEO_AGENT_CWD"]) delete env[name];
      await promisify(execFile)("paseo", ["--home", resolve(store.dir, "../.."), "script", rule.operation, script,
        "--workspace", agent.workspaceId, "--json"], { env, timeout: 20_000, maxBuffer: 65536, windowsHide: true });
      return `${script}: ${rule.operation} accepted. Check the workspace for completion.`;
    }
  }
}

export async function executeRemote(session: Session, api: Api, row: RecordEntry): Promise<void> {
  const event = row.remote!;
  const { store, client, check } = session;
  let text: string;
  let success = false;
  try {
    text = await run(session, api, row, event);
    success = true;
  } catch (error) {
    check();
    if (!(error instanceof Denied)) report("Remote operation failed", error);
    text = error instanceof Denied ? error.message : "Operation unconfirmed. Check the workspace before retrying.";
  }
  check();
  store.setStatus(row.id, success ? "Applied" : "Failed");
  const state = await client.state();
  try {
    valid(session, state, row, event);
  } catch (error) {
    if (error instanceof Denied) return;
    throw error;
  }
  await client.send({ to: row.peer, source: row.local, target: row.address, thread: row.thread,
    project: row.project, kind: "remote-result", body: { title: success ? "Remote result" : "Remote request failed", text } });
}
