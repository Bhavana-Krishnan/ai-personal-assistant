# VEDA v3 — Product & Technical Spec (summary)

The living spec, with the architecture diagram and full tables, is the VEDA v3 spec doc in Claude:
https://claude.ai/artifact/76aXaytpwdAbCFrEjpo2Jp — this file is the in-repo summary.

## Decisions (23 Nov 2026)

1. **Web and phone from one codebase:** Expo (React Native + React Native Web).
2. **Meetings by recording, not a bot:** room recording, transcript upload or paste; web tab-audio capture in v3.1. No third-party meeting bot.
3. **Private by default:** SQLite on the device, keys in the OS secure store, no VEDA server or account. Sharing is manual (WhatsApp, email, SMS, share sheet).
4. **India first:** ₹, IST, Indian staples and seasonal vegetables, English/Hindi/Tamil/Telugu, Blinkit/Zepto/BigBasket-friendly lists.
5. **Modular:** every module (meetings, baby, groceries, career) can be switched off; the assistant only sees tools for modules that are on.

## Modules

- **Capture and check-ins (always on):** one-tap voice, brain dump, standup, morning / midday / evening check-ins, gentle follow-up on tasks untouched for 3 days.
- **Meetings:** record with a consent prompt, on-device transcription, minutes (summary, decisions, actions with owners, open questions), edit, share; your own actions become tasks.
- **Baby:** profile, age-based routine that shifts, quick logs, Indian weaning-food ideas, weekly meal plan, vaccine and check-up reminders, caregiver share. No dosing or diagnosis; symptoms → paediatrician, 112.
- **Groceries:** monthly stock-up sized to the household, Friday vegetable list from the week's meals and pantry, both fitted to budget with explicit cuts; pantry; spend log; budget bar.
- **Tasks and calendar (always on):** tasks with repeat, events with reminders, daily plan that replaces its own earlier plan.
- **Career (off by default):** application tracker.
- **Sharing and memory:** share everywhere, "What VEDA knows" screen, export and delete all.

## AI layer

| Provider | API | Default model (fallback when live listing fails) |
| --- | --- | --- |
| Anthropic | Messages API, direct browser access header | claude-sonnet-5-5 / claude-haiku-5-5 |
| OpenAI | Responses API, `store: false` | gpt-6.2-sol |
| Google | Gemini generateContent, `store: false` (dropped automatically if rejected), thought signatures echoed | gemini-3.8-flash / gemini-3.5-flash-lite |

Agent loop: up to 8 tool hops, parallel tool calls, module-scoped tools, sharing tools return drafts for the user to approve. Structured jobs (minutes, capture, standup, day plan) return validated JSON and retry once.

## Roadmap

| Phase | Scope |
| --- | --- |
| P1 — v3.0 | Everything listed as "Built" in the README |
| P1.5 | Store assets, privacy policy, Play internal test and TestFlight with 20 testers |
| P2 — v3.1 | Web tab-audio + in-browser Whisper, speaker names, prep briefs, phone calendar sync, receipt scan, baby trends, spoken replies, app lock, 4 more languages |
| P3 | Widgets, run-out prediction, optional meeting bot (explicit data warning), optional encrypted family sync |

## Open questions

- Keep the name VEDA, or pick one free on both stores?
- Web key storage: browser storage with a warning (current) or re-enter each session?
- Apple ($99/year) and Google Play ($25 once) developer accounts in your name.
