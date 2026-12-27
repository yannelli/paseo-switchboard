import type { Entry, View } from "../shared/switchboard";

export type Thread = { id: string; rows: Entry[]; latest: Entry; subject: string; peer: string; section: string };

export function address(name: string, alias: string): string {
  return alias === "owner" ? name : alias + "@" + name;
}

export function age(created: number): string {
  const minutes = Math.floor((Date.now() - created) / 60000);
  if (minutes < 1) return "now";
  if (minutes < 60) return minutes + "m";
  if (minutes < 1440) return Math.floor(minutes / 60) + "h";
  return Math.floor(minutes / 1440) + "d";
}

export function targets(data: View, project: string) {
  if (data.allowAll) return data.peers.flatMap(peer => Object.keys(peer.projects).flatMap(slug => {
    if ((project && project !== slug) || data.self?.projects[slug] !== "full") return [];
    const aliases = new Set([...(peer.external ? [] : ["owner"]), ...peer.endpoints.filter(e => e.project === slug).map(e => e.address)]);
    return [...aliases].map(alias => ({ project: slug, peer: peer.id, address: alias, name: address(peer.name, alias === "owner" ? alias :
      peer.endpoints.find(e => e.project === slug && e.address === alias)?.title || alias) }));
  }));
  return data.projects.flatMap(p => (project && project !== p.project) || data.self?.projects[p.project] !== "full" ||
    !["full", "custom"].includes(p.mode) ? [] : p.outbound.flatMap(route => {
      const peer = data.peers.find(peer => peer.id === route.peer && Object.hasOwn(peer.projects, p.project));
      if (!peer || (route.address !== "owner" && !peer.endpoints.some(e => e.project === p.project && e.address === route.address))) return [];
      return [{ ...route, project: p.project, name: address(peer.name, route.address) }];
    }));
}

export function canReply(data: View, latest: Entry): boolean {
  const { project, peer, address } = latest;
  const grant = data.projects.find(p => p.project === project);
  return latest.incoming && latest.local === "owner" && ["message", "ask", "delegate", "reply"].includes(latest.kind) &&
    (data.allowAll || !!grant?.inbound.some(r => r.peer === peer && r.address === address)) &&
    targets(data, project).some(t => t.peer === peer && t.address === address);
}

const sections = ["Requests", "Messages", "Sent", "Results", "Dispatch"];

function category(row: Entry): string {
  if (row.kind === "action") return "Dispatch";
  if (["error", "result"].includes(row.kind)) return "Results";
  if (!row.incoming) return "Sent";
  if (["ask", "delegate"].includes(row.kind)) return "Requests";
  return "Messages";
}

export function inbox(data: View, project: string, search: string, work: boolean, agents = false) {
  const groups = new Map<string, Entry[]>();
  const terms = search.toLowerCase().trim().split(/\s+/);
  for (const e of data.entries) {
    if (project && project !== e.project) continue;
    if (e.peer === data.self?.id && e.local > e.address) continue;
    const betweenAgents = e.local !== "owner" && e.address !== "owner" && !["remote", "remote-result"].includes(e.kind);
    if (betweenAgents !== agents) continue;
    const id = JSON.stringify([e.project, e.peer, e.address, e.local, e.thread]);
    const history = groups.get(id) ?? [];
    history.push(e);
    groups.set(id, history);
  }
  const threads: Thread[] = [];
  for (const [id, rows] of groups) {
    if (work && !rows.some(r => ["ask", "delegate", "action", "result", "remote", "remote-result"].includes(r.kind))) continue;
    const latest = rows[rows.length - 1];
    const remote = latest.peer === data.self?.id ? data.self : data.peers.find(p => p.id === latest.peer);
    if (!remote) continue;
    const peer = address(remote.name, latest.address);
    const text = [peer, data.self?.name ?? "", latest.project, latest.local, ...rows.flatMap(r => [r.title, r.text, r.kind])].join(" ").toLowerCase();
    if (!terms.every(t => text.includes(t))) continue;
    threads.push({ id, rows, latest, peer, subject: rows[0].title || "Conversation", section: category(latest) });
  }
  threads.sort((a, b) => b.latest.created - a.latest.created);
  return sections.map(title => ({ title, threads: threads.filter(t => t.section === title) })).filter(group => group.threads.length);
}
