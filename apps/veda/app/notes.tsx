import React, { useState } from "react";
import { goBack } from "../src/ui/nav";
import { View } from "react-native";
import { useRouter } from "expo-router";
import type { SearchHit } from "@veda/core";
import { useApp, useData } from "../src/state/AppContext";
import { Button, Divider, Empty, Field, IconButton, Muted, Row, Screen, Section, Sheet, T } from "../src/ui/kit";
import { ShareBar } from "../src/ui/ShareBar";
import { space } from "../src/ui/theme";

const KIND: Record<SearchHit["kind"], string> = { note: "Note", voice: "Voice note", meeting: "Meeting", memory: "Remembered", task: "Task", bill: "Bill", person: "Person", waiting: "Waiting on" };

export default function Notes() {
  const app = useApp();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [notes] = useData(async (v) => (await v.searchNotes("")).slice(0, 30));

  const search = async () => setHits(q.trim() ? await app.veda.life.search(q) : null);

  return (
    <Screen>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <IconButton icon="chevron-back" label="Back" onPress={() => goBack(router, "/more")} />
        <T v="h1">Notes and voice notes</T>
      </View>
      <Muted>Everything you've said or saved, searchable on this device.</Muted>
      <View style={{ flexDirection: "row", gap: space.s, marginTop: space.l, alignItems: "flex-start" }}>
        <View style={{ flex: 1 }}><Field value={q} onChangeText={setQ} placeholder="Search, e.g. school fees, Ravi, cylinder" onSubmitEditing={search} returnKeyType="search" /></View>
        <Button label="Search" onPress={search} />
      </View>
      <Button small kind="quiet" icon="chatbubble-ellipses-outline" label="Ask VEDA about my notes" style={{ alignSelf: "flex-start" }} disabled={!q.trim()}
        onPress={() => router.push({ pathname: "/chat", params: { q: `Search my notes and answer: ${q}` } })} />

      {hits && (
        <Section title={`${hits.length} result${hits.length === 1 ? "" : "s"}`}>
          <Sheet>
            {!hits.length ? <Empty icon="search-outline" title="Nothing found" body="Try a different word." /> : hits.map((h, n) => (
              <View key={`${h.kind}-${h.id}`}>
                {n > 0 ? <Divider /> : null}
                <Row title={h.title} subtitle={`${KIND[h.kind]}${h.date ? ` · ${h.date.slice(0, 10)}` : ""}`}
                  onPress={h.kind === "meeting" ? () => router.push({ pathname: "/meeting/[id]", params: { id: h.id } }) : undefined} />
                <Muted v="tiny" style={{ marginBottom: space.s }}>{h.snippet}</Muted>
              </View>
            ))}
          </Sheet>
        </Section>
      )}

      <Section title="Recent">
        <Sheet>
          {!notes?.length ? <Empty icon="document-text-outline" title="No notes yet" body="Tap Speak and say anything; VEDA keeps the words here." /> :
            notes.map((nt, n) => (
              <View key={nt.id} style={{ paddingVertical: space.xs }}>
                {n > 0 ? <Divider /> : null}
                <Row title={nt.topic} subtitle={`${nt.source === "voice" ? "Spoken · " : ""}${nt.created.replace("T", " ")}`} onPress={() => setOpen(open === nt.id ? null : nt.id)} />
                <T v="small" numberOfLines={open === nt.id ? undefined : 2}>{nt.body}</T>
                {open === nt.id ? <ShareBar text={nt.body} subject={nt.topic} /> : null}
              </View>
            ))}
        </Sheet>
      </Section>
    </Screen>
  );
}
