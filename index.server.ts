import type { PluginServerContext } from "@getpaseo/plugin/server";
import { candidatesRpc } from "./shared/picker";
import { candidates } from "./server/candidates";
import { attachAgents } from "./server/agents";
import { finishSetup } from "./server/setup";
import { Host } from "./server/host";
import { hubRpc, manageRpc } from "./shared/management";
import { changeRpc, viewRpc } from "./shared/switchboard";

export default function contribute(server: PluginServerContext) {
  const host = new Host();
  server.handle(candidatesRpc, (input, { paseo }) => candidates(host.store, paseo, input));
  server.handle(viewRpc, (_, { paseo }) => {
    host.attach(paseo);
    return host.read();
  });
  server.handle(changeRpc, ({ revision, change }, { paseo }) => {
    host.attach(paseo);
    return host.change(revision, change);
  });
  server.handle(hubRpc, ({ host: id }) => host.hub(id));
  server.handle(manageRpc, input => host.manage(input));
  attachAgents(server, host);
  host.start();
  void finishSetup(host);
  return () => host.stop();
}
