import React, { useState } from "react";
import { goBack } from "../src/ui/nav";
import { View } from "react-native";
import { useRouter } from "expo-router";
import type { Priority, Task } from "@veda/core";
import { useApp, useData } from "../src/state/AppContext";
import { Button, Check, Chip, Divider, Empty, Field, IconButton, Muted, Row, Screen, Segmented, Sheet, T } from "../src/ui/kit";
import { space } from "../src/ui/theme";

export default function Tasks() {
  const app = useApp();
  const router = useRouter();
  const [status, setStatus] = useState<"open" | "done">("open");
  const [tasks] = useData((v) => v.tasks({ status }), [status]);
  const [title, setTitle] = useState("");
  const [due, setDue] = useState("");
  const [prio, setPrio] = useState<Priority>("medium");

  const toggle = async (x: Task) => { await app.veda.updateTask(x.id, { status: x.status === "done" ? "open" : "done" }); app.refresh(); };

  return (
    <Screen>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <IconButton icon="chevron-back" label="Back" onPress={() => goBack(router, "/more")} />
        <T v="h1">Tasks</T>
      </View>
      <Sheet style={{ marginTop: space.m, paddingVertical: space.m }}>
        <Field value={title} onChangeText={setTitle} placeholder="New task" />
        <View style={{ flexDirection: "row", gap: space.s, alignItems: "center", flexWrap: "wrap" }}>
          <View style={{ width: 170 }}><Field value={due} onChangeText={setDue} placeholder="Due YYYY-MM-DD" /></View>
          {(["low", "medium", "high"] as Priority[]).map((p) => <Chip key={p} label={p[0]!.toUpperCase() + p.slice(1)} on={prio === p} onPress={() => setPrio(p)} />)}
        </View>
        <Button label="Add task" disabled={!title.trim()} onPress={async () => {
          try { await app.veda.addTask({ title, due: due || null, priority: prio }); setTitle(""); setDue(""); app.refresh(); } catch { /* invalid date: keep the form */ }
        }} />
      </Sheet>
      <View style={{ marginTop: space.l }}>
        <Segmented options={[{ key: "open", label: "Open" }, { key: "done", label: "Done" }]} value={status} onChange={setStatus} />
      </View>
      <Sheet style={{ marginTop: space.m }}>
        {!tasks?.length ? <Empty icon="checkbox-outline" title={status === "open" ? "Nothing open" : "Nothing done yet"} body="Tap Speak to add tasks by voice." /> :
          tasks.map((x, n) => (
            <View key={x.id}>
              {n > 0 ? <Divider /> : null}
              <Row left={<Check on={x.status === "done"} label={`Toggle ${x.title}`} onPress={() => toggle(x)} />} title={x.title} done={x.status === "done"}
                subtitle={[x.due ? x.due.replace("T", " ") : null, x.priority !== "medium" ? `${x.priority} priority` : null, x.category !== "general" ? x.category : null].filter(Boolean).join(" · ") || undefined}
                right={<IconButton icon="trash-outline" size={18} label={`Delete ${x.title}`} onPress={async () => { await app.veda.deleteTask(x.id); app.refresh(); }} />} />
            </View>
          ))}
      </Sheet>
      <Muted v="tiny" style={{ marginTop: space.m }}>Tasks with a time get a reminder on this device.</Muted>
    </Screen>
  );
}
