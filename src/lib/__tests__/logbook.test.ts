import 'fake-indexeddb/auto';
import { it, expect } from 'vitest';
import { buildMyProgramSeed } from '../myProgramSeed';
import { db, LOCAL_USER_ID as uid } from '../db';
import { compareSets, revise } from '../logbook';
import { decodeCopy, prefix } from '../recovery';
import { choices, focusFor } from '../alternatives';
const data = buildMyProgramSeed(uid);
const session = data.sessions[0],
	work = data.sets.filter((s) => s.session_id === session.id);
it('compares variations under their planned lift across dates without merging missing cells', () => {
	const a = work[0],
		b = {
			...a,
			id: 'other',
			exercise_name: 'Other',
			swapped_for: a.exercise_name,
			set_number: 1,
			completed_at: session.ended_at,
		};
	const rows = compareSets([data.sessions[1], session], [a, b]);
	expect(rows).toHaveLength(1);
	expect(rows[0]).toMatchObject({ name: a.exercise_name, count: 2, cells: [[], [a, b]] });
});
it('distinguishes arm position, preserves other choices and covers the supplied split', () => {
	expect(data.exercises.filter((e) => !focusFor(e.name)).map((e) => e.name)).toEqual([]);
	expect(focusFor('Seated / Lying Leg Curl')?.focus).toContain('Hamstrings');
	expect(focusFor('Incline Bench-Supported DB Rear-Delt Row')?.focus).toContain('posterior');
	expect(focusFor('Cable tricep pushdown')?.focus).not.toContain('long head');
	const options = choices('Cable overhead tricep extension', [
		'Cable tricep pushdown',
		'Rope overhead extension',
	]);
	expect(options[0].match).toBe(true);
	expect(options.at(-1)?.match).toBe(false);
	expect(options.filter((o) => o.name === 'Rope overhead extension')).toHaveLength(1);
});
it('rejects stale changes and can restore removed sets, IDs and notes after an edit', async () => {
	await db.workoutSessions.add(session);
	await db.workoutSets.bulkAdd(work);
	const more = { ...work[0], id: crypto.randomUUID(), reps: 9 };
	const changed = [...work.slice(1), more];
	await revise(session, work, changed, 'Edited');
	const updated = await db.workoutSessions.get(session.id);
	expect(updated?.session_note).toBe('Edited');
	expect(await db.workoutSets.get(work[0].id)).toBeUndefined();
	expect(await db.workoutSets.get(more.id)).toBeTruthy();
	await expect(revise(session, work, work, 'stale')).rejects.toThrow('Changed');
	const snapshot = await db.appMeta
		.where('key')
		.startsWith(prefix + session.id + ':before:')
		.first();
	const original = decodeCopy(snapshot!.value);
	await revise(
		updated!,
		await db.workoutSets.toArray(),
		original.sets,
		original.session.session_note,
		true
	);
	expect(await db.workoutSessions.get(session.id)).toEqual(session);
	expect(await db.workoutSets.get(more.id)).toBeUndefined();
	expect(await db.workoutSets.bulkGet(work.map((r) => r.id))).toEqual(work);
});
