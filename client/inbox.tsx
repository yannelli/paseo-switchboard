import { Icon, ScrollView } from "@getpaseo/plugin/client/ui";
import { useState } from "react";
import { Pressable, View } from "react-native";
import type { Entry } from "../shared/switchboard";
import { age, type Thread } from "./threads";
import { Button, fill, Ink, Presence, row, useUI, type Panel } from "./ui";

export function symbol(kind: string, tone: ReturnType<typeof useUI>["tone"]) {
  switch (kind) {
    case "ask": return { icon: "CircleHelp", label: "Question", color: tone.amber };
    case "delegate": return { icon: "ListTodo", label: "Request", color: tone.review };
    case "error": return { icon: "AlertTriangle", label: "Error", color: tone.red };
    case "remote": return { icon: "SlidersHorizontal", label: "Remote request", color: tone.review };
    case "remote-result":
    case "result": return { icon: "CheckCheck", label: "Result", color: tone.paper === "#FFFFFF" ? "#087C77" : "#55D0BA" };
    case "action": return { icon: "ClipboardCheck", label: "Dispatch", color: tone.review };
    case "reply": return { icon: "Reply", label: "Reply", color: tone.muted };
    default: return { icon: "MessageSquare", label: "Message", color: tone.muted };
  }
}

export function preview(item: Entry): string {
  if (item.kind === "action") return item.status === "Applied" ? "Confirmed by Dispatch" : item.status;
  return item.text;
}

function QueueRow({ thread, selected, last, choose }: {
  thread: Thread; selected: boolean; last: boolean; choose: (key: string) => void;
}) {
  const { tone, gutter, split, base, meta } = useUI();
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const { latest, peer, subject } = thread;
  const mark = symbol(latest.kind, tone);
  const inset = split ? 16 : 8;
  const text = preview(latest);
  return <Pressable accessibilityRole="button" accessibilityLabel={[mark.label, subject, peer, latest.project].join(", ")}
    accessibilityState={{ selected }} onPress={() => choose(thread.id)}
    onHoverIn={() => setHover(true)} onHoverOut={() => setHover(false)}
    onFocus={() => setFocus(true)} onBlur={() => setFocus(false)}
    style={({ pressed }) => ({ flexDirection: "row", gap: 12, marginHorizontal: gutter - inset, paddingHorizontal: inset,
      paddingVertical: 16, borderRadius: 12,
      backgroundColor: pressed || selected ? tone.selected : hover || focus ? tone.field : "transparent" })}>
    {!last && !selected && <View style={{ position: "absolute", bottom: 0, left: inset + 32, right: inset,
      height: 1, backgroundColor: tone.divider }} />}
    <View style={{ width: 20, height: 24, alignItems: "center", justifyContent: "center" }}>
      <Icon name={mark.icon} size={19} color={mark.color} />
    </View>
    <View style={{ ...fill, gap: 4 }}>
      <View style={{ ...row, alignItems: "flex-start", gap: 8 }}>
        <Ink lines={2} style={{ ...fill, fontWeight: "600", fontSize: base, letterSpacing: -0.25, lineHeight: base + 8 }}>{subject}</Ink>
        <Ink muted style={{ paddingTop: 2 }}>{age(latest.created)}</Ink>
      </View>
      {!!text && text !== subject && <Ink lines={2} style={{ fontSize: 15, lineHeight: 24, color: tone.copy }}>{text}</Ink>}
      <View style={{ ...row, gap: 8 }}>
        {mark.color !== tone.muted && <Ink style={{ fontSize: meta, fontWeight: "600", color: mark.color }}>{mark.label}</Ink>}
        {mark.color !== tone.muted && <Ink muted>·</Ink>}
        <Ink muted lines={1}>{latest.local !== "owner" ? latest.local + " ↔ " : ""}{peer}  ·  {latest.project}</Ink>
      </View>
    </View>
  </Pressable>;
}

export function Inbox({ panel, groups, choose, active, settings, searching }: {
  panel: Panel; groups: { title: string; threads: Thread[] }[]; choose: (id: string) => void;
  active?: string; settings: () => void; searching: boolean;
}) {
  const { gutter } = useUI();
  const { data, save, busy } = panel;
  const enabled = data.allowAll || data.projects.some(p => p.mode !== "off" && data.self?.projects[p.project]);
  return <>
    <ScrollView style={fill} contentContainerStyle={{ paddingBottom: 24 }}>
      {!groups.length && <View style={{ padding: gutter, gap: 12, alignItems: "flex-start" }}>
        <Ink title>{searching ? "No matches" : enabled ? "No messages yet" : "No active projects"}</Ink>
        {!enabled && !searching && <Button label="Project access" icon="Shield" onPress={settings} />}
      </View>}
      {groups.map(({ title, threads }) => <View key={title}>
        <View style={{ ...row, gap: 8, paddingHorizontal: gutter, paddingTop: 24, paddingBottom: 4 }}>
          <Ink title>{title}</Ink><Ink muted style={{ fontSize: 14 }}>{threads.length}</Ink>
        </View>
        {threads.map((thread, i) => <QueueRow key={thread.id} thread={thread} selected={thread.id === active}
          last={i === threads.length - 1} choose={choose} />)}
      </View>)}
    </ScrollView>
    <View style={{ ...row, minHeight: 48, paddingLeft: gutter, paddingRight: gutter - 8, justifyContent: "space-between" }}>
      <Presence online={data.status === "Connected"} label={[(data.self || data.device)?.name, data.status].join("  ·  ")} />
      <Button label="Refresh" icon="RefreshCw" iconOnly quiet disabled={busy} onPress={() => save({ action: "refresh" })} />
    </View>
  </>;
}
