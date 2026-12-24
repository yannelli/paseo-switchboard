import type { PluginScreenProps } from "@getpaseo/plugin/client";
import { Icon, TextInput } from "@getpaseo/plugin/client/ui";
import { createContext, useContext, useState, type ReactNode } from "react";
import { Platform, Pressable, Text, View, type TextInputProps, type TextStyle } from "react-native";
import type { Change, View as Data } from "../shared/switchboard";
import { palette } from "./palette";

export const Host = createContext<PluginScreenProps | null>(null);
export const Frame = createContext({ gutter: 16, compact: true, split: false });
export type Panel = { data: Data; save: (change: Change, success?: () => void) => void; busy: boolean };
export const fill = { flex: 1, minWidth: 0, minHeight: 0 } as const;
export const row = { flexDirection: "row", alignItems: "center" } as const;

export function useUI() {
  const host = useContext(Host)!;
  const frame = useContext(Frame);
  const { colors: c, fontSize: size } = host.theme;
  const sm = Math.max(14, size?.sm ?? 14);
  return { c, ...frame, tone: palette(c.surface0), sm, meta: Math.max(13, sm - 1),
    base: Math.max(16, size?.base ?? 16), hit: frame.compact || host.layout.platform !== "web" ? 44 : 36 };
}

const wrap = Platform.OS === "web" ? { overflowWrap: "anywhere" } as TextStyle : undefined;

export function Ink({ children, muted, title, selectable, lines, danger, style }: {
  children: ReactNode; muted?: boolean; title?: boolean; selectable?: boolean; lines?: number; danger?: boolean; style?: TextStyle;
}) {
  const { tone, sm, meta } = useUI();
  return <Text selectable={selectable} numberOfLines={lines} accessibilityRole={title ? "header" : undefined}
    style={[{ flexShrink: 1, color: danger ? tone.red : muted ? tone.muted : tone.selectedInk, fontVariant: ["tabular-nums"],
      fontWeight: title ? "600" : "400", fontSize: title ? 20 : muted ? meta : sm,
      letterSpacing: title ? -0.45 : 0, lineHeight: title ? 28 : 20 }, wrap, style]}>{children}</Text>;
}

export function Row({ children }: { children: ReactNode }) {
  return <View style={{ ...row, flexWrap: "wrap", gap: 8 }}>{children}</View>;
}

export function Split({ children }: { children: ReactNode }) {
  const { compact } = useUI();
  return <View style={{ flexDirection: compact ? "column" : "row", flexWrap: compact ? "nowrap" : "wrap", width: "100%",
    alignItems: compact ? "stretch" : "flex-start", gap: 16 }}>{children}</View>;
}

export function Card({ children, title, icon }: { children: ReactNode; title?: string; icon?: string }) {
  const { tone, compact } = useUI();
  return <View style={{ backgroundColor: tone.paper, padding: compact ? 16 : 24, borderRadius: 16, gap: 16,
    borderColor: tone.divider, borderWidth: 1, minWidth: 0, ...(compact ? { width: "100%" } : { flexGrow: 1, flexBasis: 320 }) }}>
    {!!title && <Row>{icon && <Icon name={icon} size={20} color={tone.muted} />}<Ink title>{title}</Ink></Row>}
    {children}
  </View>;
}

export function Button({ label, onPress, icon, primary, disabled, selected, danger, quiet, iconOnly }: {
  label: string; onPress: () => void; icon?: string; primary?: boolean; selected?: boolean; danger?: boolean;
  disabled?: boolean; quiet?: boolean; iconOnly?: boolean;
}) {
  const { tone, hit, sm } = useUI();
  const [focus, setFocus] = useState(false);
  const [hover, setHover] = useState(false);
  const color = primary ? tone.onPrimary : danger ? tone.red : quiet ? tone.muted : tone.primary;
  return <Pressable accessibilityRole="button" accessibilityState={{ selected, disabled }} accessibilityLabel={label}
    onHoverIn={() => setHover(true)} onHoverOut={() => setHover(false)}
    onFocus={() => setFocus(true)} onBlur={() => setFocus(false)} onPress={onPress} disabled={disabled}
    style={({ pressed }) => ({ ...row, justifyContent: "center", flexShrink: iconOnly ? 0 : 1, minWidth: iconOnly ? hit : undefined,
      minHeight: primary ? Math.max(hit, 40) : hit, gap: 8, paddingHorizontal: iconOnly ? 0 : 12, paddingVertical: 6,
      borderRadius: iconOnly && primary ? 12 : 8, borderWidth: 1,
      borderColor: focus ? tone.primary : primary || quiet ? "transparent" : selected ? tone.muted : tone.outline,
      opacity: disabled ? 0.46 : pressed ? 0.68 : hover && primary ? 0.88 : 1,
      backgroundColor: primary ? tone.primary : selected ? tone.selected : hover ? tone.field : "transparent" })}>
    {icon && <Icon name={icon} size={iconOnly ? 20 : 17} color={color} />}
    {!iconOnly && <Text style={{ color, fontSize: sm, fontWeight: selected || primary ? "600" : "500", flexShrink: 1 }}>{label}</Text>}
  </Pressable>;
}

export function Toggle({ label, value, set }: { label: string; value: boolean; set: (value: boolean) => void }) {
  return <Button label={label} icon={value ? "CheckSquare" : "Square"} selected={value} onPress={() => set(!value)} />;
}

export function Field({ label, ...props }: TextInputProps & { label: string }) {
  const { tone, compact, base, sm, hit } = useUI();
  const [focus, setFocus] = useState(false);
  return <View style={{ gap: 8 }}>
    <Ink style={{ fontWeight: "500" }}>{label}</Ink>
    <TextInput accessibilityLabel={label} autoCapitalize="none" autoCorrect={false} placeholderTextColor={tone.muted}
      onFocus={() => setFocus(true)} onBlur={() => setFocus(false)} style={{ color: tone.selectedInk, fontSize: compact ? base : sm,
        borderRadius: 8, minWidth: 0, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: tone.subtle,
        minHeight: props.multiline ? 88 : hit, textAlignVertical: "top", borderColor: focus ? tone.primary : tone.divider }} {...props} />
  </View>;
}

export function Presence({ online, label }: { online: boolean; label: string }) {
  const { c, tone } = useUI();
  return <View style={{ ...row, gap: 8, flexShrink: 1 }}>
    <View style={{ backgroundColor: online ? c.statusSuccess : tone.muted, width: 8, height: 8, borderRadius: 4 }} />
    <Ink muted lines={1}>{label}</Ink></View>;
}
