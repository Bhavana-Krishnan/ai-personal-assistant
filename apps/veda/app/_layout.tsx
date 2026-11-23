import React, { useEffect } from "react";
import { Stack, useRouter, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { useFonts, Baloo2_600SemiBold, Baloo2_700Bold } from "@expo-google-fonts/baloo-2";
import { AppProvider, useApp } from "../src/state/AppContext";
import { onNotificationRoute } from "../src/services/notify";
import { useTheme } from "../src/ui/theme";

function Gate() {
  const { settings } = useApp();
  const segments = useSegments();
  const router = useRouter();
  const t = useTheme();

  useEffect(() => {
    const inOnboarding = segments[0] === "onboarding";
    if (!settings.onboarded && !inOnboarding) router.replace("/onboarding");
  }, [settings.onboarded, segments, router]);

  useEffect(() => {
    const sub = onNotificationRoute((route) => router.push(route as any));
    return () => sub.remove();
  }, [router]);

  return (
    <>
      <StatusBar style={t.dark ? "light" : "dark"} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: t.bg } }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="onboarding" options={{ gestureEnabled: false }} />
        <Stack.Screen name="capture" options={{ presentation: "modal" }} />
        <Stack.Screen name="checkin" options={{ presentation: "modal" }} />
      </Stack>
    </>
  );
}

export default function Root() {
  const [loaded] = useFonts({ Baloo2_600SemiBold, Baloo2_700Bold });
  if (!loaded) return null;
  return (
    <SafeAreaProvider>
      <AppProvider>
        <Gate />
      </AppProvider>
    </SafeAreaProvider>
  );
}
