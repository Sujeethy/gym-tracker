import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo } from 'react';
import { db } from '../lib/db';
import { career, parseProfileSafe, profileKey, type Profile } from '../lib/athlete';
import { useToday } from '../components/workout/Planner';

function safeParseProfile(raw: string | undefined): Profile {
	try {
		return parseProfileSafe(JSON.parse(raw ?? '{}'));
	} catch {
		return {};
	}
}

export async function updateProfile(uid: string, change: (p: Profile) => Profile) {
	const key = profileKey(uid);
	await db.transaction('rw', db.appMeta, async () => {
		const before = safeParseProfile((await db.appMeta.get(key))?.value);
		const next = parseProfileSafe(change(before));
		await db.appMeta.put({ key, value: JSON.stringify(next) });
	});
}
const defaults: Profile = {};
export function useProfile(uid: string) {
	const p = useLiveQuery(
		async () => safeParseProfile((await db.appMeta.get(profileKey(uid)))?.value),
		[uid]
	);
	return p ?? defaults;
}
export function useAthlete(uid: string) {
	const today = useToday();
	const p = useProfile(uid);
	const data = useLiveQuery(
		async () => ({
			sessions: await db.workoutSessions.where('user_id').equals(uid).sortBy('started_at'),
			sets: await db.workoutSets.where('user_id').equals(uid).sortBy('completed_at'),
			checks: await db.checkIns.where('user_id').equals(uid).sortBy('day'),
			exercises: await db.splitExercises
				.where('user_id')
				.equals(uid)
				.filter((e) => e.is_active)
				.toArray(),
		}),
		[uid]
	);
	const stats = useMemo(
		() => career(data?.sessions ?? [], data?.sets ?? [], p, today),
		[data, p, today.getTime()]
	);
	return {
		stats,
		p,
		today,
		sessions: data?.sessions ?? [],
		sets: data?.sets ?? [],
		checks: data?.checks ?? [],
		exercises: data?.exercises ?? [],
		uid,
		ready: !!data,
	};
}
export type AthleteData = ReturnType<typeof useAthlete>;
