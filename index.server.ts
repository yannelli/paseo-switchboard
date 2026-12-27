import type { PluginHandlerContext, PluginHookAgent, PluginServerContext } from "@getpaseo/plugin/server";
import { candidatesRpc } from "./shared/picker";
import { candidates } from "./server/candidates";
import { attachAgents } from "./server/agents";
import { finishSetup } from "./server/setup";
import type { Api } from "./server/access";
import { Host } from "./server/host";
import { releaseRpc } from "./shared/hub-release";
import { hubRpc, manageRpc } from "./shared/management";
import { changeRpc, viewRpc } from "./shared/switchboard";

export default function contribute(server: PluginServerContext) {
  // Paseo 0.21 has no server.paseo; its handler APIs stay usable after the handler returns.
  const host = new Host(undefined, (server as Partial<{ paseo: Api }>).paseo);
  server.handle(candidatesRpc, (input, { paseo }) => candidates(host.store, paseo, input));
  server.handle(viewRpc, (_, { paseo }) => {
    host.attach(paseo);
    return host.read();
  });
  server.handle(changeRpc, ({ revision, change }, { paseo }) => {
    host.attach(paseo);
    return host.change(revision, change);
  });
  server.handle(releaseRpc, ({ host: id }) => host.release(id));
  server.handle(hubRpc, ({ host: id }) => host.hub(id));
  server.handle(manageRpc, input => host.manage(input));
  attachAgents(server, host);
  for (const hook of ["agent.turn.before", "agent.turn.after", "agent.archive.after", "agent.close.after"] as const) {
    server.addHook(hook, async ({ agent }: { agent: PluginHookAgent }, { paseo }: PluginHandlerContext) => {
      if (agent.background || agent.parentAgentId) return;
      host.attach(paseo);
      void host.refresh(true);
    });
  }
  host.start();
  void finishSetup(host);
  return () => host.stop();
}
