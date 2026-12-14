import Dexie, { type Table } from 'dexie';
import type {
	CheckIn,
	ActiveWorkoutSession,
	Split,
	SplitExercise,
	SyncQueueItem,
	WorkoutSession,
	WorkoutSet,
} from '../types/domain';

export interface AppMetaEntry {
	key: string;
	value: string;
}

class GymTrackerDB extends Dexie {
	checkIns!: Table<CheckIn, string>;
	splits!: Table<Split, string>;
	splitExercises!: Table<SplitExercise, string>;
	workoutSessions!: Table<WorkoutSession, string>;
	workoutSets!: Table<WorkoutSet, string>;
	activeSession!: Table<ActiveWorkoutSession, string>;
	syncQueue!: Table<SyncQueueItem, number>;
	appMeta!: Table<AppMetaEntry, string>;

	constructor() {
		super('IronLogDB');
		this.version(1).stores({
			splits: 'id, user_id, sort_order, is_active',
			splitExercises: 'id, user_id, split_id, sort_order, is_active',
			workoutSessions: 'id, user_id, split_id, started_at',
			workoutSets: 'id, user_id, session_id, exercise_name, completed_at, [user_id+exercise_name+completed_at]',
			activeSession: 'id',
			syncQueue: '++seq, table, recordId, createdAt',
			appMeta: 'key',
		});
		this.version(2).stores({ checkIns: 'id, user_id, day' });
	}
}

export const db = new GymTrackerDB();

export const LOCAL_USER_ID = '00000000-0000-0000-0000-000000000000';

export async function getMeta(key: string): Promise<string | null> {
	const row = await db.appMeta.get(key);
	return row?.value ?? null;
}

export async function setMeta(key: string, value: string): Promise<void> {
	await db.appMeta.put({ key, value });
}

export async function clearMeta(key: string): Promise<void> {
	await db.appMeta.delete(key);
}

/**
 * Returns sets from the most recent completed session for a given exercise name.
 */
export async function getLastSetsForExercise(
	userId: string,
	exerciseName: string
): Promise<WorkoutSet[]> {
	const normalized = exerciseName.trim().toLowerCase();
	const allSets = await db.workoutSets
		.where('user_id')
		.equals(userId)
		.toArray();

	const matching = allSets.filter(
		(s) => s.exercise_name.trim().toLowerCase() === normalized
	);
	if (matching.length === 0) return [];

	// Sort newest completed_at first to find the latest session_id
	matching.sort((a, b) => b.completed_at.localeCompare(a.completed_at));
	const latestSessionId = matching[0].session_id;

	return matching
		.filter((s) => s.session_id === latestSessionId)
		.sort((a, b) => a.set_number - b.set_number);
}

export interface StarterSplitSeed {
	splits: Split[];
	exercises: SplitExercise[];
}

export function buildStarterSplitsSeed(userId: string, startSortOrder = 0): StarterSplitSeed {
	const now = new Date().toISOString();
	const templates: Array<{
		name: string;
		exercises: Array<{
			name: string;
			target_sets: number;
			target_rep_range: string;
			target_rest_sec: number;
			backups: string[];
			notes: string;
		}>;
	}> = [
		{
			name: 'Push',
			exercises: [
				{
					name: 'Incline Dumbbell Press',
					target_sets: 3,
					target_rep_range: '8-10',
					target_rest_sec: 180,
					backups: ['Machine Chest Press', 'Flat Barbell Bench Press', 'Push-Ups'],
					notes: 'Control 2s eccentric, slight 30 deg incline',
				},
				{
					name: 'Flat Machine Chest Press',
					target_sets: 3,
					target_rep_range: '10-12',
					target_rest_sec: 150,
					backups: ['Dumbbell Bench Press', 'Cable Chest Press', 'Dips'],
					notes: 'Full stretch at bottom',
				},
				{
					name: 'Overhead Cable Tricep Ext',
					target_sets: 3,
					target_rep_range: '12-15',
					target_rest_sec: 90,
					backups: ['Rope Tricep Pushdown', 'EZ-Bar Skullcrusher'],
					notes: 'Elbows tucked',
				},
				{
					name: 'Dumbbell Lateral Raise',
					target_sets: 4,
					target_rep_range: '12-15',
					target_rest_sec: 90,
					backups: ['Cable Lateral Raise', 'Machine Lateral Raise'],
					notes: 'Lead with elbows, avoid swinging',
				},
			],
		},
		{
			name: 'Pull',
			exercises: [
				{
					name: 'Lat Pulldown',
					target_sets: 3,
					target_rep_range: '8-12',
					target_rest_sec: 150,
					backups: ['Pull-Ups', 'Single-Arm Cable Pulldown', 'Assisted Pull-Up'],
					notes: 'Drive elbows to hips',
				},
				{
					name: 'Chest-Supported Row',
					target_sets: 3,
					target_rep_range: '8-10',
					target_rest_sec: 180,
					backups: ['Seated Cable Row', 'One-Arm Dumbbell Row'],
					notes: 'Pause 1s at peak contraction',
				},
				{
					name: 'Face Pulls',
					target_sets: 3,
					target_rep_range: '12-15',
					target_rest_sec: 90,
					backups: ['Reverse Pec Deck', 'Bent-Over Rear Delt Fly'],
					notes: 'External rotation at top',
				},
				{
					name: 'Incline Dumbbell Curl',
					target_sets: 3,
					target_rep_range: '10-12',
					target_rest_sec: 90,
					backups: ['EZ-Bar Curl', 'Cable Curl', 'Hammer Curl'],
					notes: 'Keep shoulders pinned back',
				},
			],
		},
		{
			name: 'Legs',
			exercises: [
				{
					name: 'Hack Squat',
					target_sets: 3,
					target_rep_range: '6-10',
					target_rest_sec: 180,
					backups: ['Leg Press', 'Barbell Back Squat', 'Goblet Squat'],
					notes: 'Deep knee flexion, controlled tempo',
				},
				{
					name: 'Romanian Deadlift',
					target_sets: 3,
					target_rep_range: '8-10',
					target_rest_sec: 180,
					backups: ['Dumbbell RDL', 'Seated Leg Curl', '45-Deg Back Extension'],
					notes: 'Hinge at hips, soft knees',
				},
				{
					name: 'Leg Extension',
					target_sets: 3,
					target_rep_range: '12-15',
					target_rest_sec: 90,
					backups: ['Walking Lunges', 'Bulgarian Split Squat'],
					notes: 'Control negative',
				},
				{
					name: 'Standing Calf Raise',
					target_sets: 4,
					target_rep_range: '12-15',
					target_rest_sec: 75,
					backups: ['Seated Calf Raise', 'Leg Press Calf Press'],
					notes: '2s pause at bottom stretch',
				},
			],
		},
	];

	const splits: Split[] = [];
	const exercises: SplitExercise[] = [];

	templates.forEach((tpl, splitIdx) => {
		const splitId = crypto.randomUUID();
		splits.push({
			id: splitId,
			user_id: userId,
			name: tpl.name,
			sort_order: startSortOrder + splitIdx,
			is_active: true,
			updated_at: now,
		});

		tpl.exercises.forEach((ex, exIdx) => {
			exercises.push({
				id: crypto.randomUUID(),
				user_id: userId,
				split_id: splitId,
				name: ex.name,
				sort_order: exIdx,
				target_sets: ex.target_sets,
				target_rep_range: ex.target_rep_range,
				target_rest_sec: ex.target_rest_sec,
				backups: ex.backups,
				notes: ex.notes,
				is_active: true,
			});
		});
	});

	return { splits, exercises };
}
