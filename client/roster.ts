import type { Peer, View } from "../shared/switchboard";
import type { Target } from "./network";

type Endpoint = Peer["endpoints"][number];
export type Activity = "all" | NonNullable<Endpoint["status"]>;
type Agent = Pick<Endpoint, "address" | "title" | "project" | "status"> & { target?: Target };
type Group = { host: string; name: string; local: boolean; online: boolean; agents: Agent[] };

export function roster(data: View, routes: Target[], project: string, search: string, activity: Activity): Group[] {
  if (data.paused || !data.self || data.status !== "Connected") return [];
  const terms = search.trim().toLowerCase().split(/\s+/);
  const outbound = new Map(routes.map(t => [[t.peer, t.project, t.address].join(":"), t]));
  const groups: Group[] = [];
  for (const peer of [data.self, ...data.peers]) {
    if (peer.kind !== "host") continue;
    const local = peer.id === data.self.id;
    const agents: Agent[] = [];
    for (const endpoint of peer.endpoints) {
      const { project: slug, address } = endpoint;
      if (address === "owner" || (project && project !== slug) ||
          !Object.hasOwn(data.self.projects, slug) || !Object.hasOwn(peer.projects, slug)) continue;
      const target = local ? undefined : outbound.get([peer.id, slug, address].join(":"));
      if (!local && !target && (endpoint.readOnly || peer.projects[slug] !== "full")) continue;
      if (!data.allowAll) {
        const grant = data.projects.find(p => p.project === slug && p.mode !== "off");
        if (!grant) continue;
        if (local && !grant.agents.some(a => a.address === address)) continue;
        if (!local && !target && !grant.inbound.some(r => r.peer === peer.id && r.address === address)) continue;
      }
      const status = peer.online ? endpoint.status : undefined;
      if (activity !== "all" && status !== activity) continue;
      const title = endpoint.title || address;
      const text = [peer.name, title, slug, address].join(" ").toLowerCase();
      if (terms.every(term => text.includes(term))) agents.push({ title, address, project: slug, status, target });
    }
    if (agents.length) {
      agents.sort((a, b) => a.title.localeCompare(b.title) || a.address.localeCompare(b.address));
      groups.push({ host: peer.id, name: peer.name, local, online: peer.online, agents });
    }
  }
  return groups;
}
