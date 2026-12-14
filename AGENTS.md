# IronLog navigation

Start with the relevant entry point and its tests. For cross-file questions, run
`graphify explain Dashboard --graph src/graphify-out/graph.json` with the relevant
symbol. Refresh via `npm run graph` with Graphify installed. This is a local code
index, not a source of runtime data. Avoid reading generated graphs, lockfiles,
build output or the full personal seed unless the task requires it.

- Screens and tabs live under src/App.tsx and src/components.
- Training starts in workout/Dashboard.tsx. WorkoutScreen.tsx owns the active draft, set history and finish transaction.
- src/lib/db.ts defines IndexedDB. Pair changes with types/domain.ts, lib/sync.ts and an additive SQL migration. Preserve IDs, unsynced records and existing drafts.
- src/lib/digest.ts handles copy/paste. The private remote path is supabase/functions/workout-review plus supabase/upgrade.sql.
- Keep credentials, review tokens, personal exports and generated indexes out of git.
- Run npm test and npm run build. See README for the isolated mobile smoke test.
