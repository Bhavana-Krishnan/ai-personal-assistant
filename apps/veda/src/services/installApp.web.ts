// Makes the website installable as a desktop app (Chrome/Edge "Install VEDA")
// and keeps it working offline.
let deferred: any = null;
const listeners = new Set<(can: boolean) => void>();

export function setupInstallableApp() {
  if (typeof document === "undefined") return;
  const base = (process.env.EXPO_BASE_URL || "").replace(/\/$/, "");
  if (!document.querySelector('link[rel="manifest"]')) {
    const link = document.createElement("link"); link.rel = "manifest"; link.href = `${base}/manifest.json`; document.head.appendChild(link);
    const theme = document.createElement("meta"); theme.name = "theme-color"; theme.content = "#1F2A5C"; document.head.appendChild(theme);
    const apple = document.createElement("link"); apple.rel = "apple-touch-icon"; apple.href = `${base}/icon-192.png`; document.head.appendChild(apple);
  }
  if ("serviceWorker" in navigator && location.hostname !== "localhost") {
    navigator.serviceWorker.register(`${base}/sw.js`, { scope: `${base}/` }).catch(() => {});
  }
  window.addEventListener("beforeinstallprompt", (e: any) => { e.preventDefault(); deferred = e; listeners.forEach((f) => f(true)); });
  window.addEventListener("appinstalled", () => { deferred = null; listeners.forEach((f) => f(false)); });
}

export function onInstallAvailable(f: (can: boolean) => void) { listeners.add(f); f(!!deferred); return () => { listeners.delete(f); }; }
export async function promptInstall(): Promise<boolean> {
  if (!deferred) return false;
  deferred.prompt();
  const r = await deferred.userChoice.catch(() => null);
  deferred = null; listeners.forEach((f) => f(false));
  return r?.outcome === "accepted";
}
export const isInstalled = () => typeof window !== "undefined" && window.matchMedia?.("(display-mode: standalone)").matches;
