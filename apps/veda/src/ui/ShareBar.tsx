import React, { useState } from "react";
import { Platform, View } from "react-native";
import { Button, Muted } from "./kit";
import { space } from "./theme";
import { copy, shareAny, shareEmail, shareEmailApp, shareWhatsApp } from "../services/share";

/** Every shareable thing gets the same three choices: WhatsApp, email, more. */
export function ShareBar({ text, subject, emails = [], extra }: { text: string; subject?: string; emails?: string[]; extra?: { label: string; text: string } }) {
  const [note, setNote] = useState<string | null>(null);
  return (
    <View style={{ gap: space.s, marginTop: space.m }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.s }}>
        <Button small icon="logo-whatsapp" label="WhatsApp" onPress={() => shareWhatsApp(text)} />
        <Button small kind="quiet" icon="mail-outline" label={Platform.OS === "web" ? "Gmail" : "Email"} onPress={() => shareEmail(emails, subject ?? "From VEDA", text)} />
        {Platform.OS === "web" ? <Button small kind="quiet" icon="desktop-outline" label="Mail app" onPress={() => shareEmailApp(emails, subject ?? "From VEDA", text)} /> : null}
        <Button small kind="quiet" icon="share-outline" label="More" onPress={async () => { const r = await shareAny(text, subject); if (r === "copied") setNote("Copied to clipboard"); }} />
        {extra ? <Button small kind="quiet" icon="copy-outline" label={extra.label} onPress={async () => { await copy(extra.text); setNote("Copied. Paste it in the app's search or cart note."); }} /> : null}
      </View>
      {note ? <Muted v="tiny">{note}</Muted> : null}
    </View>
  );
}
