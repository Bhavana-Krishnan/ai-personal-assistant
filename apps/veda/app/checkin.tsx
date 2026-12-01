import React, { useState } from "react";
import { goBack } from "../src/ui/nav";
import { View } from "react-native";
import { useRouter } from "expo-router";
import { dueToday, staleTasks, type Task } from "@veda/core";
import { useApp, useData } from "../src/state/AppContext";
import { Button, Divider, Empty, IconButton, Muted, Screen, Section, Sheet, T } from "../src/ui/kit";
import { space } from "../src/ui/theme";

/** Evening wrap-up: one decision per open item, no nagging. */
export default function Checkin() {
  const app = useApp();
  const router = useRouter();
  const day = app.veda.today();
  const [data] = useData(async (v) => {
    const open = await v.tasks();
    const due = dueToday(open, day);
    const stale = staleTasks(open, day).filter((s) => !due.includes(s)).slice(0, 3);
    return { due, stale };
  });
  const [handled, setHandled] = useState<Record<string, string>>({});
  if (!data) return <Screen><View /></Screen>;

  const act = async (task: Task, what: "done" | "tomorrow" | "drop") => {
    if (what === "done") await app.veda.updateTask(task.id, { status: "done" });
    if (what === "tomorrow") await app.veda.moveToTomorrow(task.id);
    if (what === "drop") await app.veda.updateTask(task.id, { status: "dropped" });
    setHandled((h) => ({ ...h, [task.id]: what === "done" ? "Done" : what === "tomorrow" ? "Moved to tomorrow" : "Dropped" }));
    app.refresh();
  };

  const block = (tasks: Task[]) => (
    <Sheet>
      {tasks.map((task, n) => (
        <View key={task.id} style={{ paddingVertical: space.m }}>
          {n > 0 ? <Divider /> : null}
          <T style={{ fontWeight: "600", marginTop: n > 0 ? space.m : 0 }}>{task.title}</T>
          {handled[task.id] ? <Muted>{handled[task.id]}</Muted> : (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.s, marginTop: space.s }}>
              <Button small icon="checkmark" label="Done" onPress={() => act(task, "done")} />
              <Button small kind="quiet" icon="arrow-forward" label="Tomorrow" onPress={() => act(task, "tomorrow")} />
              <Button small kind="quiet" label="Drop it" onPress={() => act(task, "drop")} />
            </View>
          )}
        </View>
      ))}
    </Sheet>
  );

  return (
    <Screen bottomInset={48}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <T v="h1">Evening wrap-up</T>
        <IconButton icon="close" label="Close" onPress={() => goBack(router, "/")} />
      </View>
      {data.due.length === 0 && data.stale.length === 0 ? (
        <Empty icon="moon-outline" title="All clear for today" body="Nothing left open. Anything on your mind for tomorrow?" action={<Button kind="accent" icon="mic" label="Note it down" onPress={() => router.replace("/capture")} />} />
      ) : (
        <>
          {data.due.length > 0 && <Section title={`Today's ${data.due.length}`}>{block(data.due)}</Section>}
          {data.stale.length > 0 && <Section title="Waiting a few days">{block(data.stale)}</Section>}
          <Button kind="accent" icon="mic" label="Anything else for tomorrow?" style={{ marginTop: space.xl }} onPress={() => router.replace("/capture")} />
        </>
      )}
    </Screen>
  );
}
