# IronLog — Offline-First Personal Gym Workout Tracker PWA

Mobile-first, dark-mode React PWA backed directly by Supabase (zero backend server) with full IndexedDB offline persistence, timestamp-based rest timer, 1-tap mid-workout exercise swaps, and a low-token LLM Bridge.

- **Live Mobile PWA URL:** https://sujeethy.github.io/gym-tracker/

## Quick Setup

1. **Install & run locally:**
   ```bash
   npm install
   cp .env.example .env
   npm run dev
   ```
   *(You can also tap **Continue Offline (Device Only)** on the sign-in screen to test everything immediately without Supabase credentials.)*

2. **Configure Supabase:**
   - Create a Supabase project and run [`supabase/schema.sql`](./supabase/schema.sql) in the SQL Editor.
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
