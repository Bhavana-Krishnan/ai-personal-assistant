# Releasing VEDA: phone, desktop and website

VEDA is one codebase that ships three ways.

| Where | What people get | How it's built |
| --- | --- | --- |
| Android (Play Store) | The phone app, with on-device voice and reminders | EAS Build (Expo's cloud build) → `.aab` uploaded to Play Console |
| Desktop (Windows, Mac, Linux, ChromeOS) | VEDA installed from the website as an app with its own window and icon; works offline | The website is an installable web app (manifest + offline cache) |
| Website | Use VEDA in any browser | GitHub Actions publishes `apps/veda` to GitHub Pages on every push to `main` |

## 1. Test on your Android phone first (APK, no Play Store needed)

```bash
npm install -g eas-cli
cd apps/veda
eas login                 # free Expo account
eas init                  # links the project; writes the project id into app.json
npm run build:android:apk # ~15 min in Expo's cloud
```

When it finishes, EAS shows a link and a QR code. Open it on your phone, download the APK and install it (allow "install unknown apps" for your browser once). Voice, recording and notifications only work in this real build, not in the browser.

## 2. Publish on the Play Store

1. Create a Google Play developer account (one-time US$25) at https://play.google.com/console and finish identity verification.
2. Build the store bundle: `npm run build:android:store` (creates an `.aab`; the version number goes up automatically).
3. In Play Console → Create app → name "VEDA", free, category Productivity.
4. Store listing: short description, full description, the icon (`apps/veda/assets/icon.png`), a 1024×500 feature graphic and 4–8 phone screenshots.
5. App content:
   - Privacy policy URL: `https://bhavana-krishnan.github.io/ai-personal-assistant/privacy.html` (live once the website is published).
   - Data safety: no data collected by the developer; user content is sent to the AI provider the user picks (disclose "App activity / other user-generated content" shared with a third party, not collected by you, encrypted in transit, user-initiated).
   - Target audience: 18+. Ads: none.
   - Permissions: microphone (voice and meetings), notifications, exact alarms (reminders at a set time).
6. Upload the `.aab` to the Internal testing track first (or `eas submit -p android`), test with a few people, then promote to Production.
7. New personal developer accounts must run a closed test with at least 12 testers for 14 days before production. Check the current rule in Play Console when you get there.

## 3. Publish the website (and the desktop app)

1. Merge `v3-expo-app` into `main`.
2. In GitHub → repository Settings → Pages → Source: **GitHub Actions**.
3. The "Test and publish website" workflow runs on every push to `main`. The site appears at `https://bhavana-krishnan.github.io/ai-personal-assistant/`.
4. Desktop: open the site in Chrome or Edge and click the install icon in the address bar (or Settings → Install VEDA inside the app).

A custom domain (for example `veda.app`, if available) can be added later in Settings → Pages.

## 4. iPhone (later)

Needs an Apple Developer account (US$99/year) and `eas build -p ios`. Everything else is already set up.

## Checklist before each release

- [ ] `cd packages/core && npm test` passes
- [ ] Tried on the phone build: setup, Speak, meeting recording, a reminder arriving with the app closed
- [ ] Tried on the website: setup, voice, Plan my day
- [ ] Version number bumped (automatic for Play Store builds)
