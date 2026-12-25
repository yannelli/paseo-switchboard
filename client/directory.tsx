import { FlatList } from "@getpaseo/plugin/client/ui";
import { useState } from "react";
import { View } from "react-native";
import type { Target } from "./network";
import { roster, type Activity } from "./roster";
import { Button, fill, Ink, Presence, row, useUI, type Panel } from "./ui";

type Group = ReturnType<typeof roster>[number];
type Item = { key: string; group: Group; agent?: Group["agents"][number] };
const filters = { all: "All", running: "Running", idle: "Idle" };

export function Directory({ panel, project, search, routes, compose }: {
  panel: Panel; project: string; search: string; routes: Target[]; compose: (target: Target) => void;
}) {
  const { tone, gutter, compact, base } = useUI();
  const { data, busy, save } = panel;
  const [activity, filter] = useState<Activity>("all");
  const groups = roster(data, routes, project, search, activity);
  const items: Item[] = groups.flatMap(group => [
    { key: group.host, group }, ...group.agents.map(agent => ({ key: [group.host, agent.project, agent.address].join(":"), group, agent })),
  ]);
  const empty = data.status !== "Connected" ? data.status :
    search || activity !== "all" ? "No matching agents" : "No agents in this project";
  return <View style={{ ...fill, alignSelf: "center", width: "100%", maxWidth: 896, paddingHorizontal: gutter }}>
    <View style={{ ...row, paddingTop: compact ? 12 : 24, paddingBottom: 8, gap: 8 }}>
      <Ink title>Agents</Ink><Ink muted>{items.length - groups.length}</Ink>
      <View style={fill} />
      <Button label="Refresh agents" icon="RefreshCw" iconOnly quiet disabled={busy || data.paused} onPress={() => save({ action: "refresh" })} />
    </View>
    <View style={{ ...row, gap: 8, paddingBottom: 4 }}>
      {(Object.keys(filters) as Activity[]).map(key => <Button key={key} label={filters[key]}
        selected={activity === key} onPress={() => filter(key)} />)}
    </View>
    <FlatList key={[project, search, activity].join(":")} style={fill} data={items} keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingBottom: 24 }} ListEmptyComponent={<Ink muted style={{ paddingTop: 24 }}>{empty}</Ink>}
      renderItem={({ item: { group, agent } }) => {
        if (!agent) return <View style={{ ...row, paddingTop: 20, paddingBottom: 10, gap: 10 }}>
          <Ink lines={1} style={{ fontSize: base, fontWeight: "600" }}>{group.name}</Ink>
          <Presence online={group.online} label={group.local ? "This host" : group.online ? "Online" : "Offline"} />
        </View>;
        const { title, address, status, target } = agent;
        const label = status ? filters[status] : group.online ? "Unknown" : "Offline";
        return <View style={{ ...row, gap: 12, paddingVertical: 14, borderTopColor: tone.divider, borderTopWidth: 1 }}>
          <View style={{ ...fill, gap: 4 }}>
            <Ink lines={2} style={{ fontWeight: "500", fontSize: base, lineHeight: base + 6 }}>{title}</Ink>
            <Ink lines={1} muted>{agent.project}{title !== address ? " · " + address : ""}</Ink>
            {compact && <Ink muted style={{ color: status === "running" ? tone.primary : tone.muted }}>{label}</Ink>}
          </View>
          {!compact && <Ink muted style={{ width: 88, color: status === "running" ? tone.primary : tone.muted }}>{label}</Ink>}
          {(!group.local || !compact) && <View style={{ width: compact ? 96 : 112, alignItems: "flex-end" }}>
            {target ? <Button label="Message" disabled={busy} onPress={() => compose(target)} /> :
              !group.local && <Ink muted>Receive only</Ink>}
          </View>}
        </View>;
      }} />
  </View>;
}
