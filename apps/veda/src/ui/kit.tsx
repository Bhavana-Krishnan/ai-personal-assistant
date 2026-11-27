import React from "react";
import {
  ActivityIndicator, Pressable, ScrollView, Text, TextInput, View,
  type PressableProps, type StyleProp, type TextInputProps, type TextStyle, type ViewStyle,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { radius, space, type, useTheme } from "./theme";

export type IconName = React.ComponentProps<typeof Ionicons>["name"];

export function Screen({ children, scroll = true, padded = true, bottomInset = 120 }: { children: React.ReactNode; scroll?: boolean; padded?: boolean; bottomInset?: number }) {
  const t = useTheme();
  const inner = <View style={{ paddingHorizontal: padded ? space.l : 0, paddingTop: space.m, paddingBottom: bottomInset, maxWidth: 760, width: "100%", alignSelf: "center" }}>{children}</View>;
  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: t.bg }}>
      {scroll ? <ScrollView keyboardShouldPersistTaps="handled" contentInsetAdjustmentBehavior="automatic">{inner}</ScrollView> : inner}
    </SafeAreaView>
  );
}

export function T({ children, v = "body", color, style, numberOfLines }: { children: React.ReactNode; v?: keyof typeof type; color?: string; style?: StyleProp<TextStyle>; numberOfLines?: number }) {
  const t = useTheme();
  return <Text numberOfLines={numberOfLines} style={[type[v] as TextStyle, { color: color ?? t.text }, style]}>{children}</Text>;
}

export function Muted({ children, v = "small", style, numberOfLines }: { children: React.ReactNode; v?: keyof typeof type; style?: StyleProp<TextStyle>; numberOfLines?: number }) {
  const t = useTheme();
  return <T v={v} color={t.muted} style={style} numberOfLines={numberOfLines}>{children}</T>;
}

export function Section({ title, action, children, style }: { title: string; action?: React.ReactNode; children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ marginTop: space.xl }, style]}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: space.s }}>
        <T v="h2">{title}</T>
        {action}
      </View>
      {children}
    </View>
  );
}

type BtnKind = "primary" | "accent" | "quiet" | "danger";
export function Button({ label, onPress, kind = "primary", icon, busy, disabled, small, style, accessibilityLabel }: {
  label: string; onPress?: () => void; kind?: BtnKind; icon?: IconName; busy?: boolean; disabled?: boolean; small?: boolean; style?: StyleProp<ViewStyle>; accessibilityLabel?: string;
}) {
  const t = useTheme();
  const bg = kind === "primary" ? t.primary : kind === "accent" ? t.accent : kind === "danger" ? t.bad : "transparent";
  const fg = kind === "primary" ? t.onPrimary : kind === "accent" ? t.onAccent : kind === "danger" ? "#fff" : t.text;
  return (
    <Pressable
      accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label} onPress={onPress} disabled={disabled || busy}
      style={({ pressed }) => [{
        minHeight: small ? 38 : 50, paddingHorizontal: small ? space.m : space.l, borderRadius: radius.pill, backgroundColor: bg,
        borderWidth: kind === "quiet" ? 1 : 0, borderColor: t.line, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: space.s,
        opacity: disabled ? 0.45 : pressed ? 0.85 : 1, transform: [{ scale: pressed ? 0.98 : 1 }],
      }, style]}
    >
      {busy ? <ActivityIndicator color={fg} /> : icon ? <Ionicons name={icon} size={small ? 16 : 19} color={fg} /> : null}
      <Text style={{ color: fg, fontSize: small ? 14 : 16, fontWeight: "600" }}>{label}</Text>
    </Pressable>
  );
}

export function IconButton({ icon, onPress, label, color, size = 22 }: { icon: IconName; onPress: () => void; label: string; color?: string; size?: number }) {
  const t = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={10}
      style={({ pressed }) => ({ width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: radius.pill, backgroundColor: pressed ? t.inkTint : "transparent" })}>
      <Ionicons name={icon} size={size} color={color ?? t.text} />
    </Pressable>
  );
}

export function Field({ label, hint, style, ...rest }: TextInputProps & { label?: string; hint?: string }) {
  const t = useTheme();
  return (
    <View style={{ marginBottom: space.m }}>
      {label ? <T v="small" style={{ fontWeight: "600", marginBottom: space.xs }}>{label}</T> : null}
      <TextInput
        placeholderTextColor={t.muted}
        style={[{ minHeight: 48, borderRadius: radius.row, borderWidth: 1, borderColor: t.line, backgroundColor: t.surface, color: t.text, paddingHorizontal: space.m, paddingVertical: space.s, fontSize: 16 }, style]}
        {...rest}
      />
      {hint ? <Muted v="tiny" style={{ marginTop: space.xs }}>{hint}</Muted> : null}
    </View>
  );
}

export function Chip({ label, on, onPress, icon }: { label: string; on?: boolean; onPress?: () => void; icon?: IconName }) {
  const t = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: !!on }} onPress={onPress}
      style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: space.m, minHeight: 40, borderRadius: radius.pill, borderWidth: 1, borderColor: on ? t.primary : t.line, backgroundColor: on ? t.primary : t.surface }}>
      {icon ? <Ionicons name={icon} size={16} color={on ? t.onPrimary : t.text} /> : null}
      <Text style={{ color: on ? t.onPrimary : t.text, fontSize: 14, fontWeight: "600" }}>{label}</Text>
    </Pressable>
  );
}

export function Row({ left, title, subtitle, right, onPress, done, style }: { left?: React.ReactNode; title: string; subtitle?: string; right?: React.ReactNode; onPress?: () => void; done?: boolean; style?: StyleProp<ViewStyle> }) {
  const t = useTheme();
  const body = (
    <View style={[{ flexDirection: "row", alignItems: "center", gap: space.m, paddingVertical: space.m, minHeight: 56 }, style]}>
      {left}
      <View style={{ flex: 1 }}>
        <T style={done ? { textDecorationLine: "line-through", color: t.muted } : undefined}>{title}</T>
        {subtitle ? <Muted v="tiny">{subtitle}</Muted> : null}
      </View>
      {right}
    </View>
  );
  return onPress ? <Pressable accessibilityRole="button" onPress={onPress}>{body}</Pressable> : body;
}

export function Divider() { const t = useTheme(); return <View style={{ height: 1, backgroundColor: t.line }} />; }

export function Sheet({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const t = useTheme();
  return <View style={[{ backgroundColor: t.surface, borderRadius: radius.sheet, paddingHorizontal: space.l, paddingVertical: space.s }, style]}>{children}</View>;
}

/** Budget bar: leaf until 85%, haldi until 100%, chilli above. */
export function Meter({ value, max, label, sub }: { value: number; max: number; label: string; sub?: string }) {
  const t = useTheme();
  const pct = max > 0 ? value / max : 0;
  const color = pct > 1 ? t.bad : pct > 0.85 ? t.accent : t.good;
  return (
    <View accessibilityRole="progressbar" accessibilityLabel={label} accessibilityValue={{ min: 0, max: 100, now: Math.round(Math.min(pct, 1) * 100) }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 6 }}>
        <T v="small" style={{ fontWeight: "600" }}>{label}</T>
        {sub ? <Muted v="small">{sub}</Muted> : null}
      </View>
      <View style={{ height: 10, borderRadius: 5, backgroundColor: t.inkTint, overflow: "hidden" }}>
        <View style={{ width: `${Math.min(100, Math.round(pct * 100))}%`, height: 10, borderRadius: 5, backgroundColor: color }} />
      </View>
    </View>
  );
}

export function Empty({ icon, title, body, action }: { icon: IconName; title: string; body: string; action?: React.ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ alignItems: "flex-start", paddingVertical: space.l, gap: space.s }}>
      <Ionicons name={icon} size={28} color={t.muted} />
      <T style={{ fontWeight: "600" }}>{title}</T>
      <Muted>{body}</Muted>
      {action}
    </View>
  );
}

export function Banner({ text, tone = "info", action }: { text: string; tone?: "info" | "warn" | "bad"; action?: React.ReactNode }) {
  const t = useTheme();
  const bg = tone === "bad" ? "rgba(194,65,12,0.12)" : tone === "warn" ? t.tint : t.inkTint;
  return (
    <View style={{ backgroundColor: bg, borderRadius: radius.row, padding: space.m, gap: space.s, marginTop: space.m }}>
      <T v="small">{text}</T>
      {action}
    </View>
  );
}

export function Check({ on, onPress, label }: { on: boolean; onPress: () => void; label: string }) {
  const t = useTheme();
  return (
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={label} onPress={onPress} hitSlop={8}
      style={{ width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: on ? t.good : t.line, backgroundColor: on ? t.good : "transparent", alignItems: "center", justifyContent: "center" }}>
      {on ? <Ionicons name="checkmark" size={18} color="#fff" /> : null}
    </Pressable>
  );
}

export function Segmented<K extends string>({ options, value, onChange }: { options: { key: K; label: string }[]; value: K; onChange: (k: K) => void }) {
  const t = useTheme();
  return (
    <View accessibilityRole="tablist" style={{ flexDirection: "row", backgroundColor: t.inkTint, borderRadius: radius.pill, padding: 4 }}>
      {options.map((o) => (
        <Pressable key={o.key} accessibilityRole="tab" accessibilityState={{ selected: value === o.key }} onPress={() => onChange(o.key)}
          style={{ flex: 1, minHeight: 40, borderRadius: radius.pill, alignItems: "center", justifyContent: "center", backgroundColor: value === o.key ? t.surface : "transparent" }}>
          <Text style={{ color: t.text, fontWeight: value === o.key ? "700" : "500", fontSize: 14 }}>{o.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}
