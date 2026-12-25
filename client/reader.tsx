import { Icon, ScrollView } from "@getpaseo/plugin/client/ui";
import { useState, type ReactNode } from "react";
import { View } from "react-native";
import type { Compose } from "../shared/switchboard";
import { preview, symbol } from "./inbox";
import type { Target } from "./network";
import { age, canReply, type Thread } from "./threads";
import { Button, Field, fill, Ink, Row, row, useUI, type Panel } from "./ui";

function Reader({ back, heading, children, compose }: {
  back: () => void; heading: ReactNode; children: ReactNode; compose?: boolean;
}) {
  const { tone, compact, split } = useUI();
  return <View style={{ ...fill, backgroundColor: tone.paper, borderRadius: split ? 16 : 0,
    borderColor: tone.divider, borderWidth: split ? 1 : 0, overflow: "hidden" }}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: compact ? 16 : split ? 40 : 24, paddingBottom: 32 }}>
      <View style={{ ...row, minHeight: 56, gap: 8, borderColor: tone.divider, borderBottomWidth: 1 }}>
        {!split && <Button label="Back to inbox" icon="ArrowLeft" iconOnly quiet onPress={back} />}
        {heading}
        {compose && split && <Button label="Close composer" icon="X" iconOnly quiet onPress={back} />}
      </View>
      {children}
    </ScrollView>
  </View>;
}

type Props = { panel: Panel; back: () => void };
export function Conversation({ panel, thread, back, pin }: Props & { thread: Thread; pin: () => void }) {
  const { tone, compact } = useUI();
  const [text, setText] = useState("");
  const { latest, subject, peer, rows } = thread;
  const mark = symbol(latest.kind, tone);
  const reply = (kind: "result" | "reply") => panel.save({
    action: "reply", thread: latest.thread, project: latest.project, text, kind,
  }, () => setText(""));
  return <Reader back={back} heading={<>
    <Icon name={mark.icon} color={mark.color} size={18} />
    <Ink lines={1} style={fill}>{latest.project}</Ink>
    <Ink muted lines={1}>{latest.status}</Ink>
  </>}>
    <Ink title style={{ fontSize: compact ? 26 : 32, lineHeight: compact ? 32 : 40,
      letterSpacing: -0.9, marginTop: 24 }}>{subject}</Ink>
    <Ink muted style={{ fontSize: 14, marginTop: 12 }}>{mark.label}  ·  {age(latest.created)}</Ink>
    {latest.local !== "owner" && latest.address !== "owner" && <Ink muted style={{ marginTop: 8 }}>
      {latest.local}@{panel.data.self?.name} ↔ {peer}
    </Ink>}
    <View style={{ gap: 16, marginVertical: compact ? 24 : 32 }}>
      {rows.map(e => <View key={e.id} style={{ gap: 8, backgroundColor: e.incoming ? tone.subtle : "transparent",
        borderRadius: 12, padding: e.incoming ? 16 : 0 }}>
        <View style={{ ...row, gap: 8 }}>
          <Icon name={(e.incoming ? e.address : e.local) === "owner" ? "UserRound" : "Bot"} size={18} color={tone.copy} />
          <Ink style={{ fontWeight: "600", ...fill }}>{e.incoming ? peer : e.local === "owner" ? "You" : e.local}</Ink>
          <Ink muted>{new Date(e.created).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</Ink>
        </View>
        <Ink selectable style={{ fontSize: 17, lineHeight: 26, color: e.kind === "error" ? tone.red : tone.selectedInk }}>{preview(e)}</Ink>
      </View>)}
    </View>
    {canReply(panel.data, latest) && <>
      <Field label="Reply" placeholder="Your reply" value={text} onChangeText={value => { pin(); setText(value); }} multiline maxLength={5000} />
      <View style={{ marginTop: 24, paddingTop: 20, borderTopWidth: 1, borderColor: tone.divider }}>
        <Row><Button label="Reply" icon="Reply" primary disabled={!text.trim() || panel.busy} onPress={() => reply("reply")} />
          <Button label="Send result" icon="Check" disabled={!text.trim() || panel.busy} onPress={() => reply("result")} /></Row>
      </View>
    </>}
  </Reader>;
}

export function Composer({ panel, targets, initial, back }: Props & { targets: (Target & { name: string })[]; initial?: Target }) {
  const [recipient, select] = useState(initial ?? targets[0]);
  const [filter, search] = useState("");
  const matches = targets.filter(t => [t.name, t.address, t.project].join(" ").toLowerCase().includes(filter.toLowerCase()));
  const [kind, setKind] = useState<Compose["kind"]>("message");
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const target = targets.find(t => t.project === recipient?.project && t.address === recipient.address && t.peer === recipient.peer);
  return <Reader compose back={back} heading={<Ink title style={fill}>New message</Ink>}>
    <View style={{ paddingTop: 24, gap: 16 }}>
      <Ink>To</Ink>
      {targets.length > 8 && <Field label="Find recipient" value={filter} onChangeText={search} />}
      <Row>{matches.slice(0, 24).map(t => <Button key={[t.project, t.peer, t.address].join(":")} label={t.name + " · " + t.project}
        selected={target === t} onPress={() => select(t)} />)}</Row>
      {matches.length > 24 && <Ink muted>Showing 24 of {matches.length}. Search to narrow the list.</Ink>}
      {target && targets.length > 8 && <Ink>To: {target.name} · {target.address}</Ink>}
      {!target && <Ink danger>Select an available route.</Ink>}
      <Row>{(["message", "ask", "delegate"] as const).map(k => <Button key={k} label={{ message: "Message", ask: "Ask", delegate: "Delegate" }[k]}
        selected={kind === k} onPress={() => setKind(k)} />)}</Row>
      <Field label="Subject" value={title} onChangeText={setTitle} maxLength={120} />
      <Field label="Message" value={text} onChangeText={setText} multiline maxLength={5000} />
      <Row><Button label="Send" icon="Send" primary disabled={!title.trim() || !text.trim() || panel.busy || !target}
        onPress={() => target && panel.save({ action: "send", peer: target.peer, address: target.address,
          project: target.project, title, text, kind }, back)} />
        <Button label="Cancel" onPress={back} /></Row>
    </View>
  </Reader>;
}
