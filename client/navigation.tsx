import { Icon, ScrollView, TextInput } from "@getpaseo/plugin/client/ui";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { switchboardIcon } from "../shared/mark";
import { Button, fill, Ink, row, useUI } from "./ui";

const destinations = { Inbox: "Inbox", Work: "ListTodo", Agents: "Bot", Threads: "MessagesSquare", Network: "Network" };
export type Queue = keyof typeof destinations;

type Props = {
  queue: Queue; go: (value: Queue) => void; count: number;
};

export function Navigation({ queue, go, count }: Props) {
  const { tone, meta, compact, gutter, split } = useUI();
  const narrow = split && queue !== "Agents" && queue !== "Network";
  return <View style={{ ...row, paddingHorizontal: narrow ? 12 : gutter, justifyContent: "space-between",
    ...(!compact && !narrow ? { alignSelf: "center", width: "100%", maxWidth: 896 } : {}),
    minHeight: compact ? 68 : 56, gap: compact ? 4 : 8, borderColor: tone.divider,
    borderTopWidth: compact ? 1 : 0, borderBottomWidth: !compact && !split ? 1 : 0 }}>
    {(Object.keys(destinations) as Queue[]).map(key => {
      const active = queue === key;
      const color = active ? tone.selectedInk : tone.muted;
      return <Pressable key={key} accessibilityRole="tab" accessibilityState={{ selected: active }}
        accessibilityLabel={key} onPress={() => go(key)} style={({ pressed }) => ({
          flexDirection: compact ? "column" : "row", alignItems: "center", justifyContent: "center",
          minHeight: 44, minWidth: 44, gap: compact ? 4 : 6, opacity: pressed ? 0.65 : 1,
        })}>
        {!narrow && <Icon name={destinations[key]} size={compact ? 20 : 18} color={active && compact ? tone.accent : color} />}
        <Ink style={{ color, fontSize: compact ? meta : 15, fontWeight: active ? "600" : "500" }}>{key}</Ink>
        {!compact && !split && key === "Inbox" && count > 0 && <Ink style={{ fontSize: meta, color, fontWeight: "600", textAlign: "center",
          backgroundColor: tone.field, minWidth: 20, paddingHorizontal: 4, lineHeight: 20, borderRadius: 6 }}>{count}</Ink>}
      </Pressable>;
    })}
  </View>;
}

export function Brand() {
  const { tone, compact } = useUI();
  return <View style={{ ...row, gap: 8, minWidth: 0, flex: 1 }}>
    <Icon icon={switchboardIcon} size={32} color={tone.accent} />
    <Ink title lines={1} style={{ letterSpacing: -0.8, fontSize: compact ? 22 : 24, lineHeight: 32 }}>Switchboard</Ink>
  </View>;
}

export function Projects({ projects, project, select, settings }: {
  projects: string[]; project: string; select: (slug: string) => void; settings: () => void;
}) {
  const { gutter, tone, compact } = useUI();
  return <View style={{ ...row, borderBottomWidth: 1, borderColor: tone.divider, height: 49, paddingRight: gutter - 8 }}>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={fill}
      contentContainerStyle={{ paddingHorizontal: gutter, gap: compact ? 20 : 32 }}>
      {["", ...projects].map(slug => {
        const current = slug === project;
        const color = current ? tone.selectedInk : tone.muted;
        return <Pressable key={slug} accessibilityRole="tab" accessibilityLabel={slug || "All"}
          accessibilityState={{ selected: current }} onPress={() => select(slug)}
          style={({ pressed }) => ({ ...row, height: 48, gap: 8, maxWidth: 220, opacity: pressed ? 0.65 : 1 })}>
          <Icon name={slug ? "Folder" : "Layers"} size={16} color={color} />
          <Ink lines={1} style={{ color, fontSize: 15, fontWeight: current ? "600" : "400" }}>{slug || "All"}</Ink>
          {current && <View style={{ position: "absolute", height: 3, bottom: 0, left: 0, right: 0, borderRadius: 2, backgroundColor: tone.accent }} />}
        </Pressable>;
      })}
    </ScrollView>
    <Button label="Project settings" onPress={settings} iconOnly quiet icon="SlidersHorizontal" />
  </View>;
}

export function Header({ search, setSearch, compose, disabled, agents }: {
  compose: () => void; disabled: boolean; agents: boolean;
  search: string | null; setSearch: (value: string | null) => void;
}) {
  const { compact, gutter } = useUI();
  const label = agents ? "Search agents" : "Search inbox";
  return <View style={{ ...row, paddingHorizontal: gutter, height: compact ? 60 : 64, gap: 12 }}>
    {(!compact || search === null) && <Brand />}
    {compact && search === null ? <Button label={label} icon="Search" iconOnly quiet onPress={() => setSearch("")} />
      : <Search search={search} setSearch={setSearch} label={label} />}
    {(!compact || search === null) && <Button label="New message" icon="Plus" primary={compact} iconOnly={compact} disabled={disabled} onPress={compose} />}
  </View>;
}

function Search({ search, setSearch, label }: {
  label: string;
  search: string | null; setSearch: (value: string | null) => void;
}) {
  const { c, tone, sm, compact: phone } = useUI();
  const [focused, focus] = useState(false);
  return <View style={{ ...row, flex: 1, minWidth: 0, maxWidth: search === null ? 224 : 560, borderRadius: 8, borderWidth: 1,
    paddingLeft: 12, paddingRight: 4, gap: 8, height: phone ? 44 : 36,
    borderColor: focused && search !== null ? tone.primary : tone.outline, backgroundColor: tone.paper }}>
    {search === null ? <Pressable accessibilityRole="button" accessibilityLabel={label}
      style={{ ...row, ...fill, alignSelf: "stretch", paddingRight: 10 }}
      onPress={() => setSearch("")}>
      <Icon name="Search" color={tone.muted} size={16} />
      <Ink muted style={{ ...fill, marginLeft: 8 }}>{label}</Ink>
      {!phone && <View style={{ borderWidth: 1, borderColor: tone.outline, borderRadius: 5, paddingHorizontal: 6 }}>
        <Ink muted>/</Ink>
      </View>}
    </Pressable> : <>
      <Icon name="Search" color={tone.muted} size={16} />
      <TextInput autoFocus accessibilityLabel={label} autoCorrect={false} autoCapitalize="none"
        onFocus={() => focus(true)} onBlur={() => focus(false)} onChangeText={setSearch} value={search}
        placeholder={label} placeholderTextColor={tone.muted}
        style={{ ...fill, padding: 0, color: c.foreground, fontSize: phone ? 16 : sm }}
        onKeyPress={({ nativeEvent }) => { if (nativeEvent.key === "Escape") setSearch(null); }} />
      <Button quiet iconOnly icon="X" label="Close search" onPress={() => { focus(false); setSearch(null); }} />
    </>}
  </View>;
}
