import React, { useEffect } from "react";
import { Pressable, Text, View } from "react-native";
import { useApp } from "../state/AppContext";
import { palette, radius, space } from "./theme";

/** "Undo" for VEDA's own changes: shows for 8 seconds after a batch of changes. */
export function UndoBar({ bottom = 150 }: { bottom?: number }) {
  const app = useApp();
  useEffect(() => {
    if (!app.undoLabel) return;
    const t = setTimeout(() => app.dismissUndo(), 8000);
    return () => clearTimeout(t);
  }, [app.undoLabel]);
  if (!app.undoLabel) return null;
  return (
    <View accessibilityLiveRegion="polite" style={{ position: "absolute", left: space.l, right: space.l, bottom, alignItems: "center" }} pointerEvents="box-none">
      <View style={{ flexDirection: "row", alignItems: "center", gap: space.m, backgroundColor: palette.ink, borderRadius: radius.pill, paddingLeft: space.l, paddingRight: space.s, paddingVertical: 6, maxWidth: 560 }}>
        <Text numberOfLines={1} style={{ color: "#fff", fontSize: 14, flexShrink: 1 }}>Saved: {app.undoLabel}</Text>
        <Pressable accessibilityRole="button" onPress={() => app.undo()} style={{ paddingHorizontal: space.m, paddingVertical: 8 }}>
          <Text style={{ color: palette.haldi, fontWeight: "700", fontSize: 14 }}>Undo</Text>
        </Pressable>
      </View>
    </View>
  );
}
