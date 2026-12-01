import React, { useState } from "react";
import { goBack } from "../src/ui/nav";
import { View } from "react-native";
import { useRouter } from "expo-router";
import type { AppStatus } from "@veda/core";
import { useApp, useData } from "../src/state/AppContext";
import { Button, Chip, Divider, Empty, Field, IconButton, Muted, Row, Screen, Sheet, T } from "../src/ui/kit";
import { space } from "../src/ui/theme";

const FLOW: AppStatus[] = ["saved", "applied", "screening", "interview", "offer"];
const LABEL: Record<AppStatus, string> = { saved: "Saved", applied: "Applied", screening: "Screening", interview: "Interview", offer: "Offer", rejected: "Not selected", withdrawn: "Withdrawn" };

export default function Career() {
  const app = useApp();
  const router = useRouter();
  const [apps] = useData((v) => v.applications());
  const [company, setCompany] = useState("");
  const [role, setRole] = useState("");
  const [followUp, setFollowUp] = useState("");

  const advance = async (id: string, s: AppStatus) => {
    const i = FLOW.indexOf(s);
    const next = i >= 0 && i < FLOW.length - 1 ? FLOW[i + 1]! : s;
    await app.veda.updateApplication(id, { status: next }); app.refresh();
  };

  return (
    <Screen>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <IconButton icon="chevron-back" label="Back" onPress={() => goBack(router, "/more")} />
        <T v="h1">Job search</T>
      </View>
      <Sheet style={{ marginTop: space.m, paddingVertical: space.m }}>
        <View style={{ flexDirection: "row", gap: space.s }}>
          <View style={{ flex: 1 }}><Field value={company} onChangeText={setCompany} placeholder="Company" /></View>
          <View style={{ flex: 1 }}><Field value={role} onChangeText={setRole} placeholder="Role" /></View>
        </View>
        <Field value={followUp} onChangeText={setFollowUp} placeholder="Follow up on (YYYY-MM-DD, optional)" />
        <Button label="Track application" disabled={!company.trim() || !role.trim()} onPress={async () => {
          await app.veda.addApplication({ company: company.trim(), role: role.trim(), status: "applied", followUp: followUp || undefined });
          setCompany(""); setRole(""); setFollowUp(""); app.refresh();
        }} />
      </Sheet>
      <Sheet style={{ marginTop: space.l }}>
        {!apps?.length ? <Empty icon="briefcase-outline" title="No applications yet" body="Add one above, or tell VEDA “I applied to Capgemini for Python GenAI engineer”." /> :
          apps.map((a, n) => (
            <View key={a.id} style={{ paddingVertical: space.s }}>
              {n > 0 ? <Divider /> : null}
              <Row title={`${a.role} · ${a.company}`} subtitle={[LABEL[a.status], a.followUp ? `follow up ${a.followUp}` : null].filter(Boolean).join(" · ")} />
              <View style={{ flexDirection: "row", gap: space.s, flexWrap: "wrap" }}>
                {FLOW.includes(a.status) && a.status !== "offer" ? <Chip label={`Move to ${LABEL[FLOW[FLOW.indexOf(a.status) + 1]!]}`} onPress={() => advance(a.id, a.status)} /> : null}
                {a.status !== "rejected" ? <Chip label="Not selected" onPress={async () => { await app.veda.updateApplication(a.id, { status: "rejected" }); app.refresh(); }} /> : null}
              </View>
            </View>
          ))}
      </Sheet>
      <Muted v="tiny" style={{ marginTop: space.m }}>Ask VEDA “which applications need a follow-up?” for a quick plan.</Muted>
    </Screen>
  );
}
