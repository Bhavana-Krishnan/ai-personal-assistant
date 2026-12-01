// Back that always goes somewhere: the desktop/web app can open straight onto a
// screen with no history, so fall back to a sensible parent screen.
type Router = { canGoBack(): boolean; back(): void; replace(href: any): void };

export function goBack(router: Router, fallback = "/more") {
  if (router.canGoBack()) router.back();
  else router.replace(fallback);
}
