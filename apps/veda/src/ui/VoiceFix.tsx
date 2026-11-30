import React from "react";
import { View } from "react-native";
import { useApp } from "../state/AppContext";
import { Banner, Button } from "./kit";
import { space } from "./theme";

/** Shown when the phone's offline speech pack is missing: download it, or opt into online speech. */
export function VoiceFix({ voice }: { voice: { state: string; error: string | null; downloadPack(): Promise<string>; start(): void } }) {
  const app = useApp();
  if (voice.state !== "needs_download") return null;
  return (
    <Banner tone="warn" text={voice.error ?? "This phone needs its offline speech pack."} action={
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.s }}>
        <Button small kind="accent" icon="download-outline" label="Download speech pack" onPress={() => voice.downloadPack()} />
        <Button small kind="quiet" label="Use online speech (Google)" onPress={async () => { await app.updateSettings({ phoneOnlineVoice: true }); voice.start(); }} />
      </View>
    } />
  );
}
