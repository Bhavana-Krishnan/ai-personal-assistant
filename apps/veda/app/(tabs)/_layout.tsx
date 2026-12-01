import React from "react";
import { Pressable, Text, useWindowDimensions, View } from "react-native";
import { Tabs, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useApp } from "../../src/state/AppContext";
import { UndoBar } from "../../src/ui/UndoBar";
import { palette, radius, useTheme } from "../../src/ui/theme";

/** The Speak button: the one turmeric element on every screen. */
function SpeakButton({ wide }: { wide: boolean }) {
  const router = useRouter();
  return (
    <Pressable
      accessibilityRole="button" accessibilityLabel="Speak to VEDA" onPress={() => router.push("/capture")}
      style={({ pressed }) => ({
        position: "absolute", right: wide ? 32 : undefined, alignSelf: wide ? undefined : "center", bottom: wide ? 32 : 84,
        flexDirection: "row", alignItems: "center", gap: 8, height: 56, paddingHorizontal: 22, borderRadius: radius.pill,
        backgroundColor: pressed ? palette.haldiDeep : palette.haldi,
        shadowColor: palette.ink, shadowOpacity: 0.25, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 6,
      })}
    >
      <Ionicons name="mic" size={22} color={palette.ink} />
      <Text style={{ color: palette.ink, fontSize: 17, fontWeight: "700" }}>Speak</Text>
    </Pressable>
  );
}

export default function TabsLayout() {
  const t = useTheme();
  const { settings } = useApp();
  const { width } = useWindowDimensions();
  const wide = width >= 900;
  const on = (m: string) => settings.modules.includes(m as any);
  const icon = (name: React.ComponentProps<typeof Ionicons>["name"]) => ({ color, size }: { color: string; size: number }) => <Ionicons name={name} color={color} size={size} />;

  return (
    <View style={{ flex: 1 }}>
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarPosition: wide ? "left" : "bottom",
          tabBarVariant: wide ? "material" : "uikit",
          tabBarActiveTintColor: t.text,
          tabBarInactiveTintColor: t.muted,
          tabBarStyle: { backgroundColor: t.surface, borderTopColor: t.line, borderRightColor: t.line, minWidth: wide ? 200 : undefined },
          tabBarLabelStyle: { fontSize: 12, fontWeight: "600" },
        } as any}
      >
        <Tabs.Screen name="index" options={{ title: "Today", tabBarIcon: icon("sunny-outline") }} />
        <Tabs.Screen name="meetings" options={{ title: "Meetings", tabBarIcon: icon("people-outline"), href: on("meetings") ? undefined : null }} />
        <Tabs.Screen name="baby" options={{ title: "Baby", tabBarIcon: icon("happy-outline"), href: on("baby") ? undefined : null }} />
        <Tabs.Screen name="groceries" options={{ title: "Groceries", tabBarIcon: icon("basket-outline"), href: on("groceries") ? undefined : null }} />
        <Tabs.Screen name="more" options={{ title: "More", tabBarIcon: icon("ellipsis-horizontal-circle-outline") }} />
      </Tabs>
      <UndoBar bottom={wide ? 100 : 150} />
      <SpeakButton wide={wide} />
    </View>
  );
}
