import { useRpc, type PluginScreenProps } from "@getpaseo/plugin/client";
import { ScrollView } from "@getpaseo/plugin/client/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { changeRpc, viewRpc } from "../shared/switchboard";
import { Access } from "./access";
import { Directory } from "./directory";
import { Hub } from "./hub";
import { Inbox } from "./inbox";
import { Connection, Network, Pairing, Profile, type Target } from "./network";
import { Brand, Header, Navigation, Projects, type Queue } from "./navigation";
import { Composer, Conversation } from "./reader";
import { inbox, targets } from "./threads";
import { Button, fill, Frame, Host, Ink, Presence, Row, row, useUI, type Panel } from "./ui";
import { shortcuts } from "./web";

function Screen({ hostId }: { hostId: string }) {
  const { tone, gutter } = useUI();
  const [error, setError] = useState("");
  const read = useRpc(viewRpc);
  const write = useRpc(changeRpc);
  const queryKey = ["switchboard", hostId, "view"];
  const cache = useQueryClient();
  const query = useQuery({ queryKey, queryFn: () => read({}), retry: false, gcTime: 0, refetchInterval: 5000 });
  const pending = useRef(false);
  const mutation = useMutation({ mutationFn: write, retry: false, networkMode: "always", gcTime: 0,
    onSuccess: async result => {
      await cache.cancelQueries({ queryKey });
      cache.setQueryData(queryKey, result.view);
      setError(result.error);
    },
    onError: () => { setError("Could not confirm this change. Refresh before retrying."); },
    onSettled: () => { pending.current = false; },
  });
  const data = query.data;
  const busy = mutation.isPending || query.isPaused || query.isError;
  const save: Panel["save"] = (change, success) => {
    if (!data || busy || pending.current) return;
    pending.current = true;
    setError("");
    mutation.mutate({ revision: data.revision, change }, { onSuccess: result => { if (!result.error) success?.(); } });
  };
  const panel = data && { data, busy, save };
  const waiting = data?.status === "Awaiting approval" || data?.status === "Connecting";
  return <View style={{ ...fill, backgroundColor: tone.canvas }}>
    {query.isLoading && <Ink muted style={{ padding: gutter }}>Loading Switchboard…</Ink>}
    {(query.isError || query.isPaused) && <Row><Ink danger>Host unavailable.</Ink><Button label="Retry" onPress={() => void query.refetch()} /></Row>}
    {!!(error || data?.warning) && <View accessibilityRole="alert" style={{ paddingHorizontal: gutter, paddingVertical: 8 }}>
      <Ink danger>{error || data?.warning}</Ink></View>}
    {panel && (!data?.device || waiting ? <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: gutter }}>
      <View style={{ maxWidth: 484, width: "100%", alignSelf: "center", gap: 24, paddingTop: 24 }}>
        <View style={row}><Brand /></View>
        {waiting && data?.device ? <>
          <Connection {...panel} />
          <Button label="Check approval" primary icon="RefreshCw" disabled={busy} onPress={() => save({ action: "refresh" })} />
        </> : <Pairing {...panel} />}
      </View>
    </ScrollView> : <Workspace panel={panel} unavailable={query.isError || query.isPaused} clear={() => setError("")} />)}
  </View>;
}

function Workspace({ panel, clear, unavailable }: { panel: Panel; clear: () => void; unavailable: boolean }) {
  const { data, busy, save } = panel;
  const { compact, split, gutter, tone } = useUI();
  const [queue, setQueue] = useState<Queue>("Inbox");
  const [settings, configure] = useState<"Access" | "Profile" | "Hub" | null>(null);
  const [filter, setFilter] = useState("");
  const [search, setSearch] = useState<string | null>(null);
  const [id, select] = useState("");
  const [draft, setDraft] = useState<Target | null | undefined>();
  const projects = Object.keys(data.self?.projects ?? {}).sort();
  const project = projects.includes(filter) ? filter : "";
  const routes = targets(data, project);
  const directory = queue === "Agents";
  const groups = directory ? [] : inbox(data, project, search ?? "", queue === "Work", queue === "Threads");
  const threads = groups.flatMap(g => g.threads);
  const network = queue === "Network";
  const selected = threads.find(t => t.id === id) ?? (split ? threads[0] : undefined);
  const composing = draft !== undefined;
  const drilling = !split && !network && (composing || !!selected);
  function back() { select(""); setDraft(undefined); clear(); }
  function go(value: Queue) { back(); setSearch(null); setQueue(value); }
  function compose(t?: Target) { go("Inbox"); setDraft(t ?? null); }
  function find(value: string | null) { back(); if (network) setQueue("Inbox"); setSearch(value); }
  function openSettings() { clear(); configure("Access"); }
  useEffect(() => shortcuts(key => {
    if (busy) return false;
    if (key === "escape" && settings) { configure(null); clear(); }
    else if (settings) return false;
    else if (key === "escape" && (drilling || composing)) back();
    else if (composing) return false;
    else if (key === "escape" && search !== null) find(null);
    else if (key === "/" && !drilling) find("");
    else if (key === "c" && routes.length) compose();
    else if ((key === "j" || key === "k") && !network && !directory) {
      const index = selected ? threads.indexOf(selected) : -1;
      const next = threads[Math.max(0, index + (key === "j" ? 1 : -1))];
      if (!next) return false;
      select(next.id);
    } else return false;
    return true;
  }));
  const canManage = data.admin || data.status === "Hub lockdown" || data.paused;
  if (settings === "Hub") return <Hub key={data.device!.id} panel={panel} back={() => configure(null)} />;
  if (settings) return <>
    <View style={{ ...row, minHeight: 60, gap: 8, paddingHorizontal: gutter - 8, borderBottomWidth: 1, borderColor: tone.divider }}>
      <Button label="Back to Switchboard" icon="ArrowLeft" iconOnly quiet onPress={() => { configure(null); clear(); }} />
      <Button label="Access" icon="Shield" selected={settings === "Access"} onPress={() => configure("Access")} />
      <Button label="Profile" icon="Settings" selected={settings === "Profile"} onPress={() => configure("Profile")} />
    </View>
    <ScrollView key={settings} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: gutter }}>
      <View style={{ maxWidth: 1088, width: "100%", alignSelf: "center", gap: 24 }}>
        <View style={{ ...row, gap: 12, justifyContent: "space-between" }}>
          <Presence online={data.status === "Connected"} label={[(data.self || data.device)?.name, data.status].join("  ·  ")} />
          <Button label={data.paused ? "Resume" : "Pause all"} icon={data.paused ? "Play" : "Pause"} disabled={busy}
            onPress={() => save({ action: "pause", paused: !data.paused })} />
        </View>
        {canManage && <Row><Button label="Manage hub" icon="Settings" onPress={() => configure("Hub")} /></Row>}
        {settings === "Access" ? <Access {...panel} key={data.revision} /> : <Profile {...panel} key={data.revision} />}
      </View>
    </ScrollView>
  </>;
  const disabled = !routes.length || busy;
  const navigation = <Navigation queue={queue} go={go} count={inbox(data, project, "", false).find(g => g.title === "Requests")?.threads.length ?? 0} />;
  return <>
    {!drilling && <>
      <Header agents={directory} search={search} setSearch={find} compose={() => compose()} disabled={disabled} />
      <Projects projects={projects} project={project} select={slug => { back(); setFilter(slug); }} settings={openSettings} />
      {data.paused && <Row><Ink style={{ paddingLeft: gutter }}>Messaging paused</Ink>
        <Button label="Resume" icon="Play" disabled={busy} onPress={() => save({ action: "pause", paused: false })} /></Row>}
    </>}
    {directory ? <>
      {!compact && navigation}
      {unavailable ? <View style={fill} /> : <Directory panel={panel} project={project} search={search ?? ""} routes={routes} compose={compose} />}
    </> : network ? <>
      {!compact && navigation}
      <ScrollView contentContainerStyle={{ padding: gutter, gap: 16 }}>
        <View style={{ ...row, justifyContent: "space-between", gap: 8 }}>
          <Ink title>Network</Ink>
          {canManage && <Button label="Manage hub" icon="Settings" onPress={() => configure("Hub")} />}
        </View>
        <Network {...panel} project={project} compose={compose} />
      </ScrollView>
    </> : <View style={{ ...fill, flexDirection: "row", paddingVertical: split ? 16 : 0, paddingRight: split ? 16 : 0 }}>
      <View style={{ display: drilling ? "none" : "flex",
        ...(split ? { minHeight: 0, width: "36%", minWidth: 400, maxWidth: 464 } : fill) }}>
        {!compact && navigation}
        <Inbox panel={panel} groups={groups} active={composing ? undefined : selected?.id}
          settings={openSettings} searching={!!search} choose={key => { back(); select(key); }} />
      </View>
      {composing ? <Composer panel={panel} targets={routes} initial={draft ?? undefined} back={back} />
        : selected ? <Conversation panel={panel} thread={selected} key={selected.id} back={back} pin={() => select(selected.id)} />
        : split && <View style={{ ...fill, alignItems: "center", justifyContent: "center", borderRadius: 16,
          backgroundColor: tone.paper, borderColor: tone.divider, borderWidth: 1 }}>
          <Ink muted>{search ? "No matching conversations." : "No conversation selected."}</Ink>
        </View>}
    </View>}
    {compact && !drilling && navigation}
  </>;
}

export function Switchboard(props: PluginScreenProps) {
  const [width, setWidth] = useState(0);
  const compact = width < 640;
  const split = width >= 1024;
  return <Host.Provider value={props}>
    <Frame.Provider value={{ compact, split, gutter: compact ? 16 : split ? 32 : 24 }}>
      <View style={fill} onLayout={event => setWidth(event.nativeEvent.layout.width)}>
        <Screen key={props.host.id} hostId={props.host.id} />
      </View>
    </Frame.Provider>
  </Host.Provider>;
}
