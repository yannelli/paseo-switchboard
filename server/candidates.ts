import type { RpcInput } from "@getpaseo/plugin";
import type { candidatesRpc } from "../shared/picker";
import { project } from "../shared/switchboard";
import { Denied, placement, validateProject, type Api } from "./access";
import { interactiveAgents } from "./projects";
import type { Store } from "./store";

// Only the native settings screen gets this local list, including denied candidates.
export async function candidates(store: Store, api: Api, input: RpcInput<typeof candidatesRpc>) {
  const others = store.current.projects.filter(p => p.project !== input.project);
  if (input.roots.length) {
    others.push(validateProject(others, project.parse({ ...input, mode: "off", tools: [], agents: [],
      inbound: [], outbound: [], dispatch: "", actions: false })));
  }
  const choices: { id: string; title: string }[] = [];
  for await (const agent of interactiveAgents(api)) {
    if (store.current.projects.some(p => p.project !== input.project && p.agents.some(a => a.agentId === agent.id))) continue;
    try {
      const { slug } = await placement(api, others, agent);
      if ((slug ?? "general") === input.project) choices.push({ id: agent.id, title: agent.title || agent.id });
    } catch (error) {
      if (!(error instanceof Denied)) throw error;
    }
  }
  return choices;
}
