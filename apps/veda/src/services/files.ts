// Saving and opening the encrypted backup file on phones.
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import * as DocumentPicker from "expo-document-picker";

export async function saveBackupFile(name: string, text: string) {
  const f = new File(Paths.cache, name);
  if (f.exists) f.delete();
  f.create();
  f.write(text);
  await Sharing.shareAsync(f.uri, { mimeType: "application/json", dialogTitle: "Save your VEDA backup" });
}

export async function pickBackupFile(): Promise<string | null> {
  const r = await DocumentPicker.getDocumentAsync({ type: "*/*", copyToCacheDirectory: true });
  if (r.canceled || !r.assets?.[0]) return null;
  return (await fetch(r.assets[0].uri)).text();
}
