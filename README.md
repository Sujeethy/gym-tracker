# IronLog — Offline-First Personal Gym Workout Tracker PWA

Mobile-first, dark-mode React PWA backed directly by Supabase (zero backend server) with full IndexedDB offline persistence, timestamp-based rest timer, 1-tap mid-workout exercise swaps, and a low-token LLM Bridge.

- **Live Mobile PWA URL:** https://sujeethy.github.io/gym-tracker/

## During a workout

Use **Copy previous** or **Copy first** to fill the next row. The minus shortcuts subtract one or two reps from the previous set. All remain editable until checked off. **Switch variation** changes the next set or all remaining sets. Completed work retains its original name. Options are ranked by movement focus and estimated setup difficulty. They are not measured hypertrophy rankings. See [arm position in triceps extensions](https://pubmed.ncbi.nlm.nih.gov/35819335/) and [machines versus free weights](https://pubmed.ncbi.nlm.nih.gov/34609100/).

**Edit workout** appears in the recap. **History & AI → Previous sessions** shows one split across dates, including variations under the planned lift. Tap a date to edit, add or remove sets and update notes. On local accounts use Recovery → Version history to restore a previous set list and notes. The Excel panel exports selected program days or dated logbook rows from this device. Notes are included. Keep workbooks private. They are reports, not restore files.

## Android rest companion

IronLog Rest is an optional signed companion for Android 8+ with Chrome. The workout and history remain in the same web app. The companion is separate from the public web build.

1. Download `IronLog-Rest.apk` from the [`android-timer` GitHub Release](https://github.com/Sujeethy/gym-tracker/releases/tag/android-timer) (or build it yourself below) and install it on your phone. Allow notifications, **Alarms & reminders**, and **Display over other apps** for the draggable floating bubble.
2. Run the 15-second test in IronLog Rest. Lock your screen and listen for the completion notification. Check the Rest complete notification channel and Do Not Disturb if silent.
3. Tap **Start timer & open IronLog** before each workout. Allow Chrome's local connection and check for **Android timer linked**. Leave Wake Off selected for battery savings. Start a rest and verify its countdown in the bubble before locking the phone.
4. Finish or discard the session to stop. If the browser closes unexpectedly, tap Stop timer in the companion. A four-hour inactivity limit also stops the service when its handler runs.

The Android foreground service binds only to 127.0.0.1:39476. The launch URL fragment carries a temporary pairing token. Do not share it. Commands contain the deadline, mute flag and token. No exercise names, weights or meal data are sent. A single Android alarm handles each unmuted deadline. The overlay redraws once per second during a visible countdown. The service holds no CPU or screen wake lock. System idle quotas, notification permissions and force-stop can delay or silence alerts. Browser alerts alone are best effort.

To build in CI, `.github/workflows/build-android-timer.yml` runs `android-timer/build.sh` and publishes the APK to the `android-timer` release. To preserve the same signing key across CI rebuilds so Android updates in place, optionally set repository secrets `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASS`, and `ANDROID_KEY_ALIAS` (otherwise CI signs with a temporary key).

To build on Linux with Android SDK platform 35, Build Tools 35.x, and a JDK installed, run `OUT_APK=/path/to/IronLog-Rest.apk bash android-timer/build.sh`. To build on Windows, run `android-timer/build.ps1` with `-Platform` pointing to Android SDK platform 35 and `-Tools` pointing to Build Tools 35.0.0, with `javac`, `java`, `keytool`, and `jar` on PATH. The Windows script keeps the APK, signing key, and password under `%LOCALAPPDATA%/IronLogTools`. Keep that folder private and retain the signing key for future updates.

## Athlete mode

- **Muscles** shows direct and supporting sets across 19 areas. The trend compares the two most recent matching sessions in the selected window, using the heaviest set and breaking ties by reps. A percentage needs matching reps or matching load. A single session establishes a baseline. This measures gym performance, not muscle size. Set the gym and weight convention before logging.
- **Profile** stores measurements and photo comparisons locally. Shoulder and chest ratios use waist measurements from the same entry. Screen privacy hides sensitive fields visually. It does not encrypt the database.
- **Rewards** recalculates from saved workouts, including earlier device workouts. Imported baseline sessions provide comparisons without awarding XP. Corrections can change records and rank.
- **History & AI** offers plain and passphrase-encrypted exports. Keep the passphrase separately. Preview a merge to add missing workouts and check-ins while keeping current records, settings and draft. Full device transfer is an opt-in encrypted export with equipment images, physique photos, version history and the recycle bin. Use full restore on a fresh device to recover these items. An individually locked photo still needs its original passphrase.

## Meal planner

Open Training → Meals and import an IronLog menu JSON file, or open a private setup link and confirm the preview. Menu files and setup QR codes contain personal nutrition data. Keep them private. The app reads setup data from the URL fragment and removes it from the address bar. Device exports include the menu and dated choices, so choose an encrypted backup.

**Quick log** lets you record a serving and its four macros without a menu file, then repeat meals from the most recent logged day. Entries stay separate from check-ins and menu totals. If you later import a menu, your existing quick log remains accessible in Meals.

Meal schedules follow local weekdays independently of workout rescheduling. A date override changes the order of the same meal slots. The day plan includes pending and eaten meals and excludes skipped meals. Eaten totals only include confirmed entries. The planner never changes manual body weight or nutrition check-ins. A logged batch dinner seeds the next unsaved breakfast. Existing saved days are preserved.

Menu labels supply calories and macros independently. Rounded calories can differ from estimates based on macros. Rice presets retain their supplied weights and nutrition. Custom portions use the displayed conversion. Cooking oil already present in a curry counts against the oil budget without adding fat twice. Until a curry oil quantity is supplied, oil totals are incomplete.

## Training guide

- Open **Athlete → Plan** for the V-taper radar, weekly review, volume calendar and program audit. Switch between direct-set coverage and the fraction of comparable lifts improving over the preceding 56 days. The timeline applies today's split and date overrides to older weeks. Supporting sets are shown separately. Logged left and right sets count as individual entries. Missed days can move to an open date this week after confirmation.
- **Session plan** uses the previous matching lift and the programmed rep range. It favors a single extra rep, then an available load increment. A light week, low energy, high soreness, earlier difficult feedback, or a drop in performance can pause increases. Choose Accept targets or Repeat last sets to replace pending entries. Use Undo before making other edits.
- **Gym tools** can pause, reorder, shorten, or swap work. A pause clears the rest timer. Swipe right over a set header to complete it. Large controls add a bottom completion button. Save machine settings and technique links through Equipment.
- Under **Rewards**, trial titles advance separately from existing XP ranks. Challenge a previous workout on matched sets, unlock the armory, or export a year of workouts as a calendar wallpaper. The season selector tracks one active challenge.
- **Profile** controls home widgets, themes, sound, motion and the photo studio. Compare matching poses, play an in-app timelapse, or download a separate encrypted photo archive. Store passphrases safely. Clearing site data removes local snapshots too.
- **Recovery** creates initial copies when opened and versions on workout saves and corrections in device-only mode. Checksums detect accidental snapshot changes. Restore a selected version from the bin or history. These copies share storage with the original log.


## Quick Setup

1. **Install & run locally:**
   ```bash
   npm install
   cp .env.example .env
   npm run dev
   ```
   Without credentials, the app opens in device-only mode. Use **History & AI** to connect Supabase.

2. **Configure Supabase:**
   - Create a Supabase project and run [`supabase/schema.sql`](./supabase/schema.sql) and then [upgrade.sql](./supabase/upgrade.sql) in the SQL Editor. Existing installations need only the upgrade.
   - Put your Project URL and Publishable Key (`sb_publishable_...`) into `.env` as `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`.

3. **GitHub Pages + Keep-Alive Secrets:**
   - Add repository secrets `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` in GitHub Settings → Secrets and variables → Actions.
   - `.github/workflows/deploy-pages.yml` injects those secrets into the PWA build on push to `main`.
   - `.github/workflows/keep-supabase-alive.yml` pings `/rest/v1/splits?select=id&limit=1` every 4 days to prevent Supabase free-tier inactivity pause.

## Verification Commands

```bash
npm run typecheck
npm run test
npm run build
```

## Existing users

Keep the same Pages origin, browser profile, Supabase project and account. Finish syncing the old version and take a database backup before upgrading. Do not clear site storage, import a baseline again or replace existing splits. Run [upgrade.sql](supabase/upgrade.sql) once in the existing project's SQL Editor. It adds check_ins and a read-only report function. No workout rows need conversion. The local version 2 database adds one object store. A missing cloud check-in table leaves check-ins queued locally. Retry after installing the upgrade.

After deployment, compare your last logged session, set count and weights in History & AI with the prior record. Download the device JSON there for a private snapshot of cached splits, exercises, sessions, sets, active draft and check-ins. This export excludes credentials, pending queue metadata and any history outside the local cache. A fresh device pulls the last 90 days of workouts. Use History & AI → Verify, restore or merge backup to restore a device-only export. Existing local records, pending changes or an active draft prevent restoration. The backup includes schedule and nutrition goals. The athlete profile, equipment tags and journal are local and included in new backups. Default downloads exclude photos and workout snapshots. The correction audit trail and global step size stay on this device.

**Training → Weekly review** compares seven days of primary sets for V-taper muscles. This measures exercise coverage only. Pick a lift to put first in matching sessions, including short workouts, without changing the saved split. After the next comparable two-sided working set, return to see the opening sets side by side. The priority and quick meals live in the device profile and its backups. On phones, use **Show all** to expand the workout and **Tools +** for session planning and reordering.

Training schedules numbered splits by local weekday with Monday as Day 1. The calendar supports weekly edits and date overrides on this device. Rest days leave every workout available. Focus mode displays one lift at a time. Personal records compare a completed set with prior recorded sessions. Progress charts aggregate by local Monday and include the current partial week. The weekly target defaults to five sessions and is editable per device. Daily check-ins use local calendar dates. Saving again for a date updates that day's measurements. The change compares two consecutive seven-day averages using available measurements only. Sync before editing the same date on another device, since the last upload wins.

## Private review with ChatGPT or Gemini

**Without setup**, choose History & AI → Copy workouts & check-ins. Review the digest before pasting it into a chat. It can contain set notes. AI split edits still require an explicit import in the app.

**Direct Supabase access** uses a private, single-owner Edge Function. The report contains active exercise targets, logged sets, RIR, swaps, rest, session times and body check-ins. It omits free-text notes and account identifiers. Calendar boundaries use the database timezone. Only synced records are available. The recipient gets read access to these personal data. Do not share the GPT, bearer token or script environment.

1. Apply the upgrade. Find the account UUID in Authentication → Users. Verify the report in the Supabase SQL Editor with `select public.ironlog_review('YOUR_ACCOUNT_UUID'::uuid, 7);`. The SQL Editor is privileged. Never give an AI your SQL login.
2. Generate a random 32-byte secret in a password manager. In Supabase Edge Function secrets, set IRONLOG_OWNER_ID to that UUID and IRONLOG_REVIEW_TOKEN to the random secret. This project uses the server-provided SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY inside the function only. Never put privileged keys or the review secret in VITE variables, git, prompts or the action schema.
3. From the repo with the authenticated Supabase CLI, deploy only this function using `supabase functions deploy workout-review --project-ref PROJECT_REF --no-verify-jwt`. This route validates its own bearer token instead of a Supabase session JWT. Verify an unauthenticated GET returns 401 before connecting anything. Rotate the token or remove the function to revoke access. Anyone with this token can read the owner's report.
4. For a private ChatGPT GPT Action, replace PROJECT_REF in [action.yaml](supabase/action.yaml), paste the schema into Actions, and choose API Key → Bearer with the review token. Keep access restricted to yourself. Ask for a seven-day review first. For large reports, request fewer days. The default is 28, maximum 90.
5. For the Gemini API, set IRONLOG_REVIEW_URL to `https://PROJECT_REF.supabase.co/functions/v1/workout-review`, plus IRONLOG_REVIEW_TOKEN, GEMINI_API_KEY and GEMINI_MODEL (model ID without the models/ prefix) in a trusted private environment. Run `node supabase/gemini.mjs` on Node 22+. This sends 28 days of reports to Google and may incur API charges. It does not install a consumer Gemini chat plugin.

## Verification and project navigation

Run `npm test` for the version 1 upgrade, simulated PostgreSQL roles, endpoint checks and training calculations. For the phone test use a local unconfigured dev server with `npm run dev`, then `npm run test:mobile` with Playwright Chromium installed or BROWSER_CHANNEL set to msedge. It uses a fresh browser profile. Never point this test at production.

With Graphify installed, run `npm run graph` and open src/graphify-out/graph.html locally. Generated files are ignored. Use AGENTS.md for fast source navigation.

## Design and implementation references

[Hevy training features](https://help.hevyapp.com/hc/en-us/articles/33106320824727-Everything-You-Need-to-Know-About-the-Hevy-App-2026-Features-Guide) informed the in-session tools. [MacroFactor weight trends](https://help.macrofactorapp.com/en/articles/21-weight-trend) informed the separate trend display. IronLog uses simple calendar averages. See [GPT Actions](https://developers.openai.com/api/docs/actions/getting-started), [Gemini generateContent](https://ai.google.dev/api/generate-content) and [Supabase function secrets](https://supabase.com/docs/guides/functions/secrets) for integrations. Photos from Unsplash show [a curl](https://images.unsplash.com/photo-1581009146145-b5ef050c2e1e) and [a barbell lift](https://images.unsplash.com/photo-1517836357463-d25dfeac3438).
