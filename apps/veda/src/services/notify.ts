// Local notifications only: scheduled on the device, no push server.
import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import type { PlannedNotification } from "@veda/core";

if (Platform.OS !== "web") {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false } as any),
  });
}

export async function ensurePermission(): Promise<boolean> {
  if (Platform.OS === "web") return false;
  const cur = await Notifications.getPermissionsAsync();
  if (cur.granted) return true;
  const req = await Notifications.requestPermissionsAsync();
  return req.granted;
}

function parts(at: string) {
  const [d, t] = at.split("T") as [string, string];
  const [y, mo, da] = d.split("-").map(Number) as [number, number, number];
  const [h, mi] = (t ?? "09:00").split(":").map(Number) as [number, number];
  return { date: new Date(y, mo - 1, da, h, mi), hour: h, minute: mi };
}

/** Cancel everything VEDA scheduled and schedule the new plan. Idempotent. */
export async function reschedule(plan: PlannedNotification[]) {
  if (Platform.OS === "web") return;
  if (!(await Notifications.getPermissionsAsync()).granted) return;
  await Notifications.cancelAllScheduledNotificationsAsync();
  const now = Date.now();
  const T = Notifications.SchedulableTriggerInputTypes;
  for (const n of plan) {
    const p = parts(n.at);
    let trigger: Notifications.NotificationTriggerInput;
    if (n.repeat === "daily") trigger = { type: T.DAILY, hour: p.hour, minute: p.minute };
    else if (n.repeat === "weekly") trigger = { type: T.WEEKLY, weekday: p.date.getDay() + 1, hour: p.hour, minute: p.minute };
    else { if (p.date.getTime() <= now) continue; trigger = { type: T.DATE, date: p.date }; }
    await Notifications.scheduleNotificationAsync({ identifier: n.id, content: { title: n.title, body: n.body, data: { route: n.route } }, trigger });
  }
}

export function onNotificationRoute(onRoute: (route: string) => void): { remove(): void } {
  if (Platform.OS === "web") return { remove() {} };
  return Notifications.addNotificationResponseReceivedListener((r) => {
    const route = (r.notification.request.content.data as any)?.route;
    if (typeof route === "string") onRoute(route);
  });
}
