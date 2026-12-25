import { useRpc } from "@getpaseo/plugin/client";
import { useQuery } from "@tanstack/react-query";
import { useContext, useState } from "react";
import { View } from "react-native";
import { agentAccess, type AgentRules, type Level } from "../shared/agent-rules";
import { candidatesRpc } from "../shared/picker";
import { slug } from "../shared/switchboard";
import { labels, Levels } from "./levels";
import { Button, Card, Field, Host, Ink, Row } from "./ui";

export function AgentExceptions({ rules, set, project, roots, grant }: {
  rules: AgentRules; set: (value: AgentRules) => void; project: string; roots: string[]; grant: Level;
}) {
  const { host } = useContext(Host)!;
  const read = useRpc(candidatesRpc);
  const [search, filter] = useState("");
  const [open, show] = useState(false);
  const { fallback, exceptions } = rules;
  const valid = slug.safeParse(project).success;
  const list = useQuery({ queryKey: ["switchboard", host.id, "candidates", project, roots],
    queryFn: () => read({ project, roots }), enabled: valid && (open || exceptions.length > 0), gcTime: 0, retry: false });
  const available = list.data?.filter(a => !exceptions.some(e => e.agentId === a.id) &&
    (a.title + " " + a.id).toLowerCase().includes(search.toLowerCase()));
  function choice(agentId: string, access?: Level) {
    const agent = list.data?.find(a => a.id === agentId);
    const rest = exceptions.filter(e => e.agentId !== agentId);
    const effective = agentAccess(rules, agentId, grant);
    return <View key={agentId} style={{ gap: 8 }}>
      <Ink style={{ fontWeight: "600" }}>{agent?.title || agentId}</Ink>
      <Ink muted>{agent ? agentId.slice(0, 12) + " · Effective: " + labels[effective] :
        list.isSuccess ? "Outside this project or unavailable" : "Checking access…"}</Ink>
      <Levels value={access} remove={access && (() => set({ fallback, exceptions: rest }))}
        set={next => {
          set({ fallback, exceptions: [...rest, { agentId, access: next }] });
          filter(""); show(false);
        }} />
    </View>;
  }
  return <Card title="Agents on this host" icon="MessagesSquare">
    <Row>{(["full", "read", "off"] as const).map(level =>
      <Button key={level} label={{ full: "Allow all", read: "Read only", off: "Allowlist" }[level]}
        selected={fallback === level} onPress={() => set({ fallback: level, exceptions })} />)}</Row>
    <Ink muted>{fallback === "off" ? "Only agents with Allow or Read can connect." :
      fallback === "read" ? "Unlisted agents can only find and check status." : "Choose Deny to hide an agent and disable its tools."}</Ink>
    <Ink>Unlisted agents · {labels[agentAccess(rules, "", grant)]}</Ink>
    <Ink muted>Read receives messages without prompts or remote control. Hub restrictions always win.</Ink>
    {exceptions.map(e => choice(e.agentId, e.access))}
    {list.isError && <Ink danger>Couldn’t check agents. Check the folders and retry.</Ink>}
    <Row>
      <Button disabled={!valid} label={open ? "Close agents" : "Add exception"} icon={open ? "ChevronUp" : "Plus"} onPress={() => show(!open)} />
      {(exceptions.length > 0 || fallback !== "full") &&
        <Button label="Reset agents" danger quiet onPress={() => set({ fallback: "full", exceptions: [] })} />}
    </Row>
    {open && <>
      <Field label="Find agent" value={search} onChangeText={filter} />
      {list.isLoading && <Ink muted>Loading agents…</Ink>}
      {available?.slice(0, 6).map(a => choice(a.id))}
      {available && available.length > 6 && <Ink muted>Showing 6 of {available.length}. Refine your search.</Ink>}
      {!available?.length && list.isSuccess && <Ink muted>No matching active agents in this project.</Ink>}
    </>}
  </Card>;
}
