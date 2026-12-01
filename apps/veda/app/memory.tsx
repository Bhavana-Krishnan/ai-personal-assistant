import React, { useState } from "react";
import { goBack } from "../src/ui/nav";
import { View } from "react-native";
import { useRouter } from "expo-router";
import { useApp, useData } from "../src/state/AppContext";
import { Button, Divider, Empty, Field, IconButton, Muted, Row, Screen, Sheet, T } from "../src/ui/kit";
import { space } from "../src/ui/theme";

export default function Memory() {
  const app = useApp();
  const router = useRouter();
  const [items] = useData((v) => v.memories());
  const [text, setText] = useState("");
  return (
    <Screen>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <IconButton icon="chevron-back" label="Back" onPress={() => goBack(router, "/more")} />
        <T v="h1">What VEDA knows</T>
      </View>
      <Muted>VEDA uses these when planning and answering. Delete anything you don't want it to use.</Muted>
      <Sheet style={{ marginTop: space.l }}>
        {!items?.length ? <Empty icon="bulb-outline" title="Nothing yet" body="When you mention a lasting fact, like your standup time or that you're vegetarian, it shows up here." /> :
          items.map((m, n) => (
            <View key={m.id}>
              {n > 0 ? <Divider /> : null}
              <Row title={m.text} subtitle={`${m.source === "user" ? "You added" : "Picked up in chat"} · ${m.created.slice(0, 10)}`}
                right={<IconButton icon="trash-outline" size={18} label={`Forget ${m.text}`} onPress={async () => { await app.veda.forget(m.id); app.refresh(); }} />} />
            </View>
          ))}
      </Sheet>
      <View style={{ marginTop: space.l }}>
        <Field value={text} onChangeText={setText} placeholder="Add something, e.g. Standup is at 10:30 on weekdays" />
        <Button label="Add" disabled={!text.trim()} onPress={async () => { await app.veda.remember(text, "user"); setText(""); app.refresh(); }} />
      </View>
    </Screen>
  );
}
