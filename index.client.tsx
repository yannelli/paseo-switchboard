import type { PluginClientContext, PluginSidebarItemProps } from "@getpaseo/plugin/client";
import { SidebarRow } from "@getpaseo/plugin/client/ui";
import { switchboardIcon } from "./shared/mark";
import { Switchboard } from "./client/screen";

const screenId = "switchboard";
function Sidebar({ currentScreen, openScreen }: PluginSidebarItemProps) {
  return <SidebarRow icon={switchboardIcon} active={currentScreen?.screenId === screenId} onPress={() => openScreen({ screenId })} />;
}

export default function contribute(client: PluginClientContext) {
  client.addScreen({ id: screenId, title: "Switchboard", Component: Switchboard });
  client.addSidebarHeaderItem({ id: screenId, title: "Switchboard", Component: Sidebar });
  client.addCommandCenterItem({ id: "open-switchboard", context: "global", icon: switchboardIcon, title: "Open Switchboard",
    keywords: ["network", "inbox", "agents", "messages"], onSelect: ({ openScreen }) => openScreen({ screenId }) });
  return () => {};
}
