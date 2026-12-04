# VEDA — a private, voice-first AI assistant

Speak what's on your mind and VEDA turns it into tasks, reminders and shopping items. Record a meeting and get minutes with decisions and owners, ready for WhatsApp or email. It keeps the monthly groceries and the Friday vegetable list inside a budget you set in rupees, and plans your day around work, family and home.

**Try it:** [Website](https://bhavana-krishnan.github.io/ai-personal-assistant/) · [Android APK](https://github.com/Bhavana-Krishnan/ai-personal-assistant/releases/tag/v3.0.0-beta) · Free beta

- **Android app, desktop app and website from one codebase** (Expo + installable web app). Build steps: [docs/RELEASE.md](docs/RELEASE.md)
- **Private by default:** all data on your device, keys in the phone's keychain, no VEDA server, no account or login. Move data between devices with an encrypted file or QR codes
- **Bring your own key:** Claude (Anthropic), OpenAI or Google Gemini
- **India first:** ₹ budgets, IST, Indian staples and seasonal vegetables, festivals, household help, English, Hindi, Kannada, Tamil and Telugu

## Install VEDA

### Android phone
1. On your phone, open the [latest release](https://github.com/Bhavana-Krishnan/ai-personal-assistant/releases/tag/v3.0.0-beta) and tap **VEDA-3.0-beta.apk** to download it (about 130 MB).
2. Open the downloaded file. If Android asks, allow **Install unknown apps** for your browser or Files app, then tap **Install**.
3. Open VEDA and follow the setup. For voice, allow the microphone. If VEDA says the offline speech pack is missing, tap **Download** (it's free and stays on the phone).

Updating: install the newer APK over the old one; your data stays. Make a backup first from **More → Move and backup** to be safe.

### Laptop or desktop (Windows, Mac, Linux)
1. Open the [website](https://bhavana-krishnan.github.io/ai-personal-assistant/) in **Chrome** or **Edge**.
2. To install it as a desktop app, click the install icon at the right end of the address bar (or **⋮ → Cast, save and share → Install page as app**). It opens in its own window and works offline.

You can also just use it in the browser without installing.

### First launch
1. **Get an AI key** from one of: [Anthropic (Claude)](https://console.anthropic.com/), [OpenAI](https://platform.openai.com/api-keys) or [Google AI Studio (Gemini)](https://aistudio.google.com/apikey). Gemini has a free tier.
2. Paste it into VEDA. It checks the key live and saves it on your device only.
3. Pick the parts of VEDA you want (meetings, groceries, home, family and so on) and set your budgets.

### Move your data between phone and laptop
**More → Move and backup → Send** shows a code and saves a `.veda` file. On the other device, choose **Receive → Open a VEDA file** and enter the code. You can also send by QR codes. A `.veda` file only opens inside VEDA, not in a text editor.

Full product and technical spec: [docs/SPEC.md](docs/SPEC.md).

## Repository layout

```text
apps/veda/        Expo app (expo-router) — screens, on-device services, design system
packages/core/    @veda/core — providers, agent loop, tools, planners (pure TypeScript, unit-tested)
legacy/v2/        Previous Python/FastAPI version, kept for reference
docs/SPEC.md      Product and technical spec
```

## Run it from source (developers)

Requires Node 20+ and, for phones, a development build (voice uses a native module, so Expo Go is not enough).

```bash
npm install
cd apps/veda
npx expo install --fix     # pins every Expo package to the versions of your installed Expo SDK
npx expo start --web       # browser
npx expo run:android       # Android device or emulator (development build)
npx expo run:ios           # iPhone (development build, needs Xcode)
```

On first launch VEDA asks for your AI key, tests it live, and walks you through a five-step setup.

## Test the engine

```bash
cd packages/core
npm test          # 43 tests, no API key needed (uses Node's built-in TypeScript support)
npx tsc --noEmit -p .
```

## What is built in this version

| Area | Status |
| --- | --- |
| Onboarding with live key check (Claude, OpenAI, Gemini), module picker, household and budgets | Built |
| Today: timeline, due tasks, baby's next step, budget bar, "Plan my day" (re-planning replaces, never duplicates) | Built |
| Speak: brain dump and standup, on-device speech, review before saving, share standup | Built |
| Evening wrap-up (done / tomorrow / drop) and local check-in notifications, Friday list alert | Built |
| Meetings: room recording with on-device transcript, upload .txt/.vtt/.srt, paste, minutes, edit, share; your action items become tasks | Built |
| Baby: age-based routine, quick logs, shift routine, food ideas, week meal plan via AI, vaccine dates with reminders, caregiver share | Built |
| Groceries: monthly list and Friday vegetable list fitted to budget, pantry, spend log, WhatsApp and Blinkit/Zepto copy | Built |
| Chat with tools, drafts you approve before sending; memory screen; tasks; job tracker; settings, usage meter, export, delete all | Built |
| Voice everywhere: on-device on phones; on the web, browser speech (default, labelled: audio goes to Google) or your OpenAI/Gemini key; every spoken note saved as text | Built |
| Conversation mode: talk hands-free, VEDA answers out loud and listens again | Built |
| Search everything you've said or saved (voice notes, meetings, notes, memory, tasks, bills, people) | Built |
| Home: bills and renewals with reminders, household help attendance/advances/salary, family medicine reminders (as prescribed), recipes from what's at home | Built |
| Family: birthdays, anniversaries, school events, Indian festivals 2026–27 with prep checklists | Built |
| Work: waiting on others (auto-filled from minutes) with follow-up drafts, drafts in your own writing style, protected focus blocks | Built |
| For you: habits with streaks, me-time, goals split into tasks, journal by voice, weekly reflection | Built |
| Undo for every batch of changes VEDA makes; "why" shown on planned slots | Built |
| Android build profiles (APK for testing, AAB for Play Store), installable desktop app with offline support, website on GitHub Pages, privacy policy | Built |
| Move between phone and laptop by QR codes (encrypted, no internet); encrypted backup file to save and restore anywhere | Built |
| App lock: fingerprint, face or phone PIN on phones; a VEDA PIN on the web | Built |
| In-browser private Whisper, receipt scan, phone calendar sync, widgets, iPhone release | Planned |

## Privacy

Only the text a request needs goes to the AI provider you picked, called directly from your device with your key. OpenAI and Gemini requests ask the provider not to store them. Voice is recognised on the device; if a phone can't do that offline, VEDA says so instead of sending audio anywhere. Recording always shows a consent prompt.

MIT licensed.
