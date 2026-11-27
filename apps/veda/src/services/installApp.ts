// Phones: the app is already installed, nothing to do.
export function setupInstallableApp() {}
export function onInstallAvailable(f: (can: boolean) => void) { f(false); return () => {}; }
export async function promptInstall() { return false; }
export const isInstalled = () => true;
