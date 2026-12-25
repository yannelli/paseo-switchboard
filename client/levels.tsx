import type { Level } from "../shared/agent-rules";
import { Button, Row } from "./ui";

export const labels = { full: "Allow", read: "Read", off: "Deny" };

export function Levels({ value, set, remove, busy }: {
  value?: Level; set: (level: Level) => void; remove?: () => void; busy?: boolean;
}) {
  return <Row>
    {(["full", "read", "off"] as const).map(level =>
      <Button key={level} label={labels[level]} selected={value === level} icon={value === level ? "Check" : undefined}
        disabled={busy} onPress={() => value !== level && set(level)} />)}
    {remove && <Button label="Remove" danger quiet disabled={busy} onPress={remove} />}
  </Row>;
}
