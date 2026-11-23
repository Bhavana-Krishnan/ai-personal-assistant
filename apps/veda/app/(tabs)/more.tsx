import React from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useApp } from "../../src/state/AppContext";
import { Divider, Muted, Row, Screen, Sheet, T, type IconName } from "../../src/ui/kit";
import { space, useTheme } from "../../src/ui/theme";

export default function More() {
  const router = useRouter();
  const app = useApp();
  const t = useTheme();
  const items: { icon: IconName; title: string; sub: string; href: string; show?: boolean }[] = [
    { icon: "chatbubble-ellipses-outline", title: "Ask VEDA", sub: "Chat about anything in your day", href: "/chat" },
    { icon: "checkbox-outline", title: "All tasks", sub: "Open, done and dropped", href: "/tasks" },
    { icon: "briefcase-outline", title: "Job search", sub: "Applications and follow-ups", href: "/career", show: app.settings.modules.includes("career") },
    { icon: "bulb-outline", title: "What VEDA knows", sub: "Everything remembered about you", href: "/memory" },
    { icon: "settings-outline", title: "Settings", sub: "AI provider, modules, reminders, privacy", href: "/settings" },
  ];
  return (
    <Screen>
      <T v="h1">More</T>
      <Sheet style={{ marginTop: space.l }}>
        {items.filter((i) => i.show !== false).map((i, n) => (
          <View key={i.href}>
            {n > 0 ? <Divider /> : null}
            <Row onPress={() => router.push(i.href as any)} left={<Ionicons name={i.icon} size={22} color={t.text} />} title={i.title} subtitle={i.sub}
              right={<Ionicons name="chevron-forward" size={18} color={t.muted} />} />
          </View>
        ))}
      </Sheet>
      <Muted v="tiny" style={{ marginTop: space.xl }}>VEDA 3.0 · Your data stays on this device.</Muted>
    </Screen>
  );
}
