import { Linking, Platform, Share } from "react-native";
import * as Clipboard from "expo-clipboard";
import { gmailComposeUrl, mailtoUrl, smsUrl, whatsappUrl } from "@veda/core";

export async function shareAny(text: string, title?: string) {
  if (Platform.OS === "web" && !(navigator as any)?.share) { await Clipboard.setStringAsync(text); return "copied" as const; }
  await Share.share({ message: text, title });
  return "shared" as const;
}
export const shareWhatsApp = (text: string, phone?: string) => Linking.openURL(whatsappUrl(text, phone));
export const shareEmail = (to: string[], subject: string, body: string) =>
  Platform.OS === "web" ? openTab(gmailComposeUrl(to, subject, body)) : Linking.openURL(mailtoUrl(to, subject, body));
/** The computer's own mail program (Outlook, Thunderbird, Apple Mail), if one is set up. */
export const shareEmailApp = (to: string[], subject: string, body: string) => Linking.openURL(mailtoUrl(to, subject, body));
function openTab(url: string) { if (typeof window !== "undefined") window.open(url, "_blank", "noopener"); return Promise.resolve(true); }
export const shareSms = (text: string, phone?: string) => Linking.openURL(smsUrl(text, phone));
export const copy = (text: string) => Clipboard.setStringAsync(text);
