import { useState } from "react";
import { View } from "react-native";
import { sshJob } from "../shared/switchboard";
import { Button, Card, Field, Ink, Row, type Panel } from "./ui";

export function SSH({ data, save, busy, project }: Panel & { project: string }) {
  const [open, show] = useState(false);
  const [host, setHost] = useState("");
  const [name, setName] = useState("");
  const [command, setCommand] = useState("");
  const choices = Object.keys(data.self?.projects ?? {}).filter(p => data.self?.projects[p] === "full" && (!project || project === p));
  const [chosen, select] = useState("");
  const slug = choices.includes(chosen) ? chosen : choices[0];
  const parsed = sshJob.safeParse({ project: slug, host, name, command });
  const duplicate = data.ssh.some(j => j.project === slug && j.name === name.trim());
  return <Card title="SSH jobs" icon="Terminal">
    <Ink muted>Run saved commands on hosts without Paseo.</Ink>
    {data.ssh.filter(j => !project || j.project === project).map(j =>
      <Row key={j.project + ":" + j.name}>
        <View style={{ flex: 1, gap: 4 }}>
          <Ink>{j.name} · {j.host}</Ink>
          <Ink muted>{j.project}</Ink>
        </View>
        <Button label="Remove" danger disabled={busy} onPress={() => save({action:"ssh-remove", project:j.project, name:j.name})} />
      </Row>)}
    {!open ? <Button label="Add SSH job" icon="Plus" disabled={busy || !slug} onPress={() => show(true)} /> : <>
      <Row>{choices.map(p => <Button key={p} label={p} selected={p === slug} onPress={() => select(p)} />)}</Row>
      <Field label="SSH host" value={host} onChangeText={setHost} placeholder="lab-server" autoCapitalize="none" />
      <Field label="Job name" value={name} onChangeText={setName} placeholder="disk-space" autoCapitalize="none" />
      <Field label="Command" value={command} onChangeText={setCommand} placeholder="df -h" autoCapitalize="none" autoCorrect={false} />
      <Ink muted>Use a trusted OpenSSH alias. Agents in {slug} can run this command and read its output. Keep secrets out.</Ink>
      {duplicate && <Ink danger>Choose a different job name.</Ink>}
      <Row>
        <Button label="Cancel" onPress={() => show(false)} />
        <Button label="Allow command" primary disabled={busy || duplicate || !parsed.success}
          onPress={() => parsed.success && save({action:"ssh-add", job:parsed.data}, () => {
            setHost(""); setName(""); setCommand(""); show(false);
          })} />
      </Row>
    </>}
  </Card>;
}
