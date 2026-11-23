import { Linking, Platform, Share } from "react-native";
import * as Clipboard from "expo-clipboard";
import { mailtoUrl, smsUrl, whatsappUrl } from "@veda/core";

export async function shareAny(text: string, title?: string) {
  if (Platform.OS === "web" && !(navigator as any)?.share) { await Clipboard.setStringAsync(text); return "copied" as const; }
  await Share.share({ message: text, title });
  return "shared" as const;
}
export const shareWhatsApp = (text: string, phone?: string) => Linking.openURL(whatsappUrl(text, phone));
export const shareEmail = (to: string[], subject: string, body: string) => Linking.openURL(mailtoUrl(to, subject, body));
export const shareSms = (text: string, phone?: string) => Linking.openURL(smsUrl(text, phone));
export const copy = (text: string) => Clipboard.setStringAsync(text);
