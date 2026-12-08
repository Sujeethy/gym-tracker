import type {
	Split,
	SplitExercise,
	WorkoutSession,
	WorkoutSet,
} from '../types/domain';

interface BaselineSetSpec {
	w: number;
	r: number;
}

interface ExerciseSeedSpec {
	name: string;
	target_sets: number;
	target_rep_range: string;
	target_rest_sec: number;
	backups: string[];
	notes: string;
	baseline: BaselineSetSpec[];
}

interface DaySeedSpec {
	name: string;
	sessionStartedAt: string;
	sessionNote: string;
	exercises: ExerciseSeedSpec[];
}

export interface MyProgramSeed {
	splits: Split[];
	exercises: SplitExercise[];
	sessions: WorkoutSession[];
	sets: WorkoutSet[];
}

const PROGRAM_DAYS: DaySeedSpec[] = [
	{
		name: 'Day 1 — Chest, Delts & Tri',
		sessionStartedAt: '2026-12-07T16:48:00.000Z',
		sessionNote: 'Imported baseline log (12.07)',
		exercises: [
			{
				name: 'Incline Smith Machine Press',
				target_sets: 3,
				target_rep_range: '8-12',
				target_rest_sec: 150,
				backups: ['Incline Dumbbell Press', 'Incline Machine Chest Press'],
				notes: 'WU: Empty bar x10 (60s), ~10kg/side x5-6 (75s) | 25-30° incline | Reach 12/12/12',
				baseline: [
					{ w: 17.5, r: 12 },
					{ w: 17.5, r: 11 },
					{ w: 17.5, r: 10 },
				],
			},
			{
				name: 'Seated Machine Chest Press',
				target_sets: 3,
				target_rep_range: '8-12',
				target_rest_sec: 150,
				backups: ['Converging Machine Chest Press', 'Dumbbell Bench Press'],
				notes: 'Feeler: 15-17.5kg/arm x5-6 (75s) | Handles mid-chest | Reach 12/12/12',
				baseline: [
					{ w: 22, r: 12 },
					{ w: 22, r: 15 },
					{ w: 20, r: 7 },
				],
			},
			{
				name: 'Pec Dec / Machine Fly',
				target_sets: 2,
				target_rep_range: '10-15',
				target_rest_sec: 105,
				backups: ['Cable Fly', 'Dumbbell Chest Fly'],
				notes: 'Feeler: 7.5-10kg x8 (60s) | Controlled stretch, squeeze pecs | Reach 15/15',
				baseline: [
					{ w: 19, r: 9 },
					{ w: 19, r: 6 },
				],
			},
			{
				name: 'Machine Lateral Raise',
				target_sets: 3,
				target_rep_range: '10-15',
				target_rest_sec: 105,
				backups: ['Single-Arm Cable Lateral Raise', 'Dumbbell Lateral Raise'],
				notes: 'Feeler: 10kg x8 (60s) | Lead with elbows, shoulders down | Reach 15/15/15',
				baseline: [
					{ w: 10, r: 13 },
					{ w: 10, r: 13 },
					{ w: 10, r: 13 },
				],
			},
			{
				name: 'Cable Tricep Pushdown',
				target_sets: 2,
				target_rep_range: '8-12',
				target_rest_sec: 105,
				backups: ['Rope Tricep Pushdown', 'Straight-Bar Pushdown'],
				notes: 'Feeler: 20-25kg x8 (60s) | Elbows near torso | Reach 12/12',
				baseline: [
					{ w: 55, r: 12 },
					{ w: 55, r: 10 },
				],
			},
			{
				name: 'Cable Overhead Tricep Extension',
				target_sets: 2,
				target_rep_range: '10-15',
				target_rest_sec: 105,
				backups: ['Single-Arm Overhead Cable Ext', 'DB Overhead Tricep Ext'],
				notes: 'Feeler: 20kg x8 (60s) | Deep stretch, upper arms stable | Reach 15/15',
				baseline: [
					{ w: 45, r: 11 },
					{ w: 40, r: 15 },
				],
			},
			{
				name: 'Reverse EZ-Bar Curl',
				target_sets: 2,
				target_rep_range: '10-15',
				target_rest_sec: 90,
				backups: ['Cable Reverse Curl', 'Hammer Curl'],
				notes: 'Feeler: 12.5-15kg x6-8 (60s) | Pronated grip, wrists neutral | Reach 15/15',
				baseline: [
					{ w: 25, r: 12 },
					{ w: 25, r: 15 },
				],
			},
			{
				name: 'Barbell Wrist/Flexor Curl',
				target_sets: 2,
				target_rep_range: '12-20',
				target_rest_sec: 75,
				backups: ['Dumbbell Wrist Curl', 'Cable Wrist Curl'],
				notes: 'Controlled wrist stretch & curl, no bouncing | Reach 20/20',
				baseline: [
					{ w: 25, r: 20 },
					{ w: 25, r: 20 },
				],
			},
		],
	},
	{
		name: 'Day 2 — Back Width, Bi & Abs',
		sessionStartedAt: '2026-12-01T17:09:00.000Z',
		sessionNote: 'Imported baseline log (12.01)',
		exercises: [
			{
				name: 'Weighted Pull-Ups',
				target_sets: 2,
				target_rep_range: '6-10',
				target_rest_sec: 150,
				backups: ['Bodyweight Pull-Ups', 'Assisted Pull-Up', 'Lat Pulldown'],
				notes: 'WU: Dead hang 15-20s (30s), Scap pull-ups 6-8 (45s) | Feeler: BW x3 (60s) | Drive elbows to hips',
				baseline: [
					{ w: 0, r: 10 },
					{ w: 0, r: 10 },
				],
			},
			{
				name: 'Plate-Loaded Lat Pulldown',
				target_sets: 2,
				target_rep_range: '8-12',
				target_rest_sec: 150,
				backups: ['Cable Lat Pulldown', 'Single-Arm Cable Lat Pulldown'],
				notes: 'Feeler: 30-32.5kg x6-8 (60s) | Full overhead stretch, elbows to hips | Reach 12/12',
				baseline: [
					{ w: 52, r: 12 },
					{ w: 52, r: 11 },
				],
			},
			{
				name: 'Fitline Plate-Loaded High Row',
				target_sets: 2,
				target_rep_range: '8-12',
				target_rest_sec: 120,
				backups: ['Chest-Supported Row', 'Seated Cable Row'],
				notes: 'Feeler: 10-12.5kg x6-8 (60s) | Chest pinned, elbows down/back to hips | Reach 12/12',
				baseline: [
					{ w: 25, r: 10 },
					{ w: 25, r: 10 },
				],
			},
			{
				name: 'Incline DB Kelso Shrug',
				target_sets: 2,
				target_rep_range: '10-15',
				target_rest_sec: 105,
				backups: ['Machine Kelso Shrug', 'Cable Scapular Retraction'],
				notes: '30-45° bench | Feeler: 10-12kg x6-8 (60s) | Arms straight, squeeze scapulae | Reach 15/15',
				baseline: [
					{ w: 25, r: 14 },
					{ w: 25, r: 10 },
				],
			},
			{
				name: 'Incline Bench-Supported DB Rear-Delt Row',
				target_sets: 2,
				target_rep_range: '10-15',
				target_rest_sec: 90,
				backups: ['Single-Arm Cable Rear-Delt Pull', 'Reverse Pec Deck'],
				notes: '30-45° bench, elbows 60-90° | Feeler: 6-8kg x8 (60s) | Pull elbows outward | Reach 15/15',
				baseline: [
					{ w: 15, r: 12 },
					{ w: 15, r: 12 },
				],
			},
			{
				name: 'Single-Arm Cable Rear-Delt Pull',
				target_sets: 1,
				target_rep_range: '12-20',
				target_rest_sec: 75,
				backups: ['Reverse Pec Deck', 'Face Pulls'],
				notes: 'Rear-delt finisher | Pull outward/back, not down | Reach 20',
				baseline: [{ w: 20, r: 15 }],
			},
			{
				name: 'Machine Preacher Curl',
				target_sets: 1,
				target_rep_range: '8-12',
				target_rest_sec: 105,
				backups: ['EZ-Bar Preacher Curl', 'Cable Curl'],
				notes: 'Feeler: 10-12.5kg x6-8 (60s) | Upper arm planted, slow eccentric | Reach 12',
				baseline: [{ w: 45, r: 13 }],
			},
			{
				name: 'Flat-Bench Lying Dumbbell Curl',
				target_sets: 1,
				target_rep_range: '10-15',
				target_rest_sec: 105,
				backups: ['Machine Preacher Curl', 'Incline Dumbbell Curl'],
				notes: 'Keep upper arms stable, no swinging | Reach 15',
				baseline: [{ w: 5, r: 14 }],
			},
			{
				name: 'Cable Rope Hammer Curl',
				target_sets: 2,
				target_rep_range: '8-12',
				target_rest_sec: 105,
				backups: ['Dumbbell Hammer Curl', 'Cross-Body Hammer Curl'],
				notes: 'Neutral grip, elbows stable | Optional drop set after Set 2 | Reach 12/12',
				baseline: [
					{ w: 55, r: 8 },
					{ w: 50, r: 12 },
				],
			},
			{
				name: 'Bench Reverse Crunch',
				target_sets: 2,
				target_rep_range: '12-20',
				target_rest_sec: 75,
				backups: ['Hanging Knee Raise', 'Lying Leg Raise'],
				notes: "Curl pelvis toward ribs, don't swing legs | Reach 20/20",
				baseline: [
					{ w: 0, r: 20 },
					{ w: 0, r: 20 },
				],
			},
			{
				name: 'Cable Crunch',
				target_sets: 2,
				target_rep_range: '8-12',
				target_rest_sec: 105,
				backups: ['Machine Ab Crunch', 'Weighted Decline Crunch'],
				notes: 'Feeler: 30-35kg x6-8 (60s) | Ribs toward pelvis | Reach 12/12',
				baseline: [
					{ w: 60, r: 9 },
					{ w: 60, r: 12 },
				],
			},
			{
				name: 'Cable Woodchopper',
				target_sets: 1,
				target_rep_range: '10-15',
				target_rest_sec: 75,
				backups: ['Pallof Press', 'Russian Twist'],
				notes: 'Each side | Controlled torso rotation | Reach 15/side',
				baseline: [{ w: 20, r: 12 }],
			},
		],
	},
	{
		name: 'Day 4 — Upper Chest, Back & Arms',
		sessionStartedAt: '2026-12-03T18:37:00.000Z',
		sessionNote: 'Imported baseline log (12.03)',
		exercises: [
			{
				name: 'Single-Arm Low-to-High Cable Fly',
				target_sets: 2,
				target_rep_range: '10-15',
				target_rest_sec: 105,
				backups: ['Dual Low-to-High Cable Fly', 'Incline Dumbbell Fly'],
				notes: 'WU: Face pull 1x12 (45s), Ext rot 1x10 (45s) | Feeler: light x8/arm (60s) | Sweep up/in to clavicle',
				baseline: [
					{ w: 30, r: 11 },
					{ w: 30, r: 8 },
				],
			},
			{
				name: 'Converging Machine Chest Press',
				target_sets: 1,
				target_rep_range: '8-12',
				target_rest_sec: 150,
				backups: ['Seated Machine Chest Press', 'Incline Dumbbell Press'],
				notes: 'Feeler: 12.5-15kg x5-6 (60s) | Handles mid-chest, 1 working set',
				baseline: [{ w: 25, r: 12 }],
			},
			{
				name: 'Wide-Grip EZ-Bar Seated Cable Row',
				target_sets: 3,
				target_rep_range: '8-12',
				target_rest_sec: 150,
				backups: ['Chest-Supported Wide Row', 'T-Bar Row'],
				notes: 'WU: 40kg x8 (60s), 55kg x4-5 (75s) | Pull to lower chest, elbows out | Reach 12/12/12',
				baseline: [
					{ w: 32, r: 12 },
					{ w: 32, r: 12 },
					{ w: 32, r: 12 },
				],
			},
			{
				name: 'Dumbbell Lateral Raise',
				target_sets: 3,
				target_rep_range: '10-15',
				target_rest_sec: 105,
				backups: ['Single-Arm Cable Lateral Raise', 'Machine Lateral Raise'],
				notes: 'Feeler: 5kg x8 (60s) | Lead with elbows, control lowering | Reach 15/15/15',
				baseline: [
					{ w: 7.5, r: 15 },
					{ w: 7.5, r: 15 },
					{ w: 7.5, r: 20 },
				],
			},
			{
				name: 'Smith Machine JM / Close-Grip Press',
				target_sets: 2,
				target_rep_range: '8-12',
				target_rest_sec: 150,
				backups: ['EZ-Bar Skullcrusher', 'Dip Machine'],
				notes: 'WU: light Smith x6-8 (60s) | Narrow/shoulder-width grip, elbows controlled | Reach 12/12',
				baseline: [
					{ w: 15, r: 10 },
					{ w: 15, r: 12 },
				],
			},
			{
				name: 'Cable Overhead Tricep Extension',
				target_sets: 2,
				target_rep_range: '10-15',
				target_rest_sec: 105,
				backups: ['Rope Overhead Extension', 'DB Overhead Tricep Ext'],
				notes: 'Feeler: 20-25kg x8 (60s) | Deep stretch, upper arms stable | Reach 15/15',
				baseline: [
					{ w: 50, r: 12 },
					{ w: 50, r: 10 },
				],
			},
			{
				name: 'Incline Dumbbell Curl',
				target_sets: 2,
				target_rep_range: '6-10',
				target_rest_sec: 105,
				backups: ['Bayesian Cable Curl', 'Seated DB Curl'],
				notes: '45° bench | Feeler: 7.5-10kg x6-8 (60s) | Arms behind torso | Reach 10/10',
				baseline: [
					{ w: 17.5, r: 6 },
					{ w: 17.5, r: 7 },
				],
			},
			{
				name: 'Reverse EZ-Bar Curl',
				target_sets: 2,
				target_rep_range: '10-15',
				target_rest_sec: 90,
				backups: ['Cable Reverse Curl', 'Hammer Curl'],
				notes: 'Feeler: 12.5-15kg x6-8 (60s) | Pronated grip, wrists stable | Reach 15/15',
				baseline: [
					{ w: 30, r: 15 },
					{ w: 30, r: 15 },
				],
			},
			{
				name: 'Barbell Wrist/Flexor Curl',
				target_sets: 2,
				target_rep_range: '12-20',
				target_rest_sec: 75,
				backups: ['Dumbbell Wrist Curl', 'Cable Wrist Curl'],
				notes: 'Controlled wrist stretch & curl, no bouncing | Reach 20/20',
				baseline: [
					{ w: 20, r: 24 },
					{ w: 20, r: 21 },
				],
			},
		],
	},
	{
		name: 'Day 5 — Legs, Glutes & Calves',
		sessionStartedAt: '2026-12-04T17:48:00.000Z',
		sessionNote: 'Imported baseline log (12.04)',
		exercises: [
			{
				name: 'Hack Squat',
				target_sets: 3,
				target_rep_range: '8-12',
				target_rest_sec: 150,
				backups: ['Pendulum Squat', 'Leg Press', 'Smith Machine Squat'],
				notes: 'WU: Ankle rocks 8/side (30s), BW squats x10 (45s), 15-20kg x10 (60s), 27-30kg x5-6 (75s) | Reach 12/12/12',
				baseline: [
					{ w: 62, r: 12 },
					{ w: 60, r: 6 },
					{ w: 55, r: 12 },
				],
			},
			{
				name: 'Romanian Deadlift',
				target_sets: 2,
				target_rep_range: '8-12',
				target_rest_sec: 150,
				backups: ['Dumbbell RDL', '45-Deg Back Extension', 'Smith RDL'],
				notes: 'WU: 15-20kg x8 (60s) | Soft knees, hips back, bar close to legs | Reach 12/12',
				baseline: [
					{ w: 20, r: 12 },
					{ w: 20, r: 12 },
				],
			},
			{
				name: 'Glute-Biased Leg Press',
				target_sets: 2,
				target_rep_range: '10-15',
				target_rest_sec: 150,
				backups: ['Bulgarian Split Squat', 'Walking Lunges'],
				notes: 'Feeler: 20-25kg x8 (60s) | Feet higher on platform, hips pinned | Reach 15/15',
				baseline: [
					{ w: 65, r: 12 },
					{ w: 65, r: 12 },
				],
			},
			{
				name: 'Seated / Lying Leg Curl',
				target_sets: 2,
				target_rep_range: '8-12',
				target_rest_sec: 105,
				backups: ['Lying Leg Curl', 'Seated Leg Curl'],
				notes: 'Feeler: 25-30kg x8 (60s) | Full stretch, 2-3s negative | Reach 12/12',
				baseline: [
					{ w: 35, r: 12 },
					{ w: 35, r: 12 },
				],
			},
			{
				name: 'Hip Thrust / Glute Drive',
				target_sets: 2,
				target_rep_range: '8-12',
				target_rest_sec: 150,
				backups: ['Barbell Hip Thrust', 'Cable Pull-Through'],
				notes: 'WU: light x10 (60s), Feeler: moderate x5 (75s) | Chin tucked, ribs down, full lockout | Reach 12/12',
				baseline: [
					{ w: 20, r: 12 },
					{ w: 20, r: 12 },
				],
			},
			{
				name: 'Leg Extension',
				target_sets: 1,
				target_rep_range: '10-15',
				target_rest_sec: 105,
				backups: ['Sissy Squat', 'Single-Leg Extension'],
				notes: 'Feeler: 35-40kg x6-8 (60s) | 0-1 RIR, controlled lowering | Reach 15',
				baseline: [{ w: 90, r: 12 }],
			},
			{
				name: 'Standing Calf Raise',
				target_sets: 2,
				target_rep_range: '8-15',
				target_rest_sec: 75,
				backups: ['Leg Press Calf Press', 'Smith Calf Raise'],
				notes: 'Feeler: light x8 (45s) | Deep bottom stretch, no bouncing | Reach 15/15',
				baseline: [
					{ w: 40, r: 12 },
					{ w: 40, r: 12 },
				],
			},
			{
				name: 'Seated Calf Raise',
				target_sets: 2,
				target_rep_range: '10-20',
				target_rest_sec: 75,
				backups: ['Single-Leg Seated Calf Raise', 'Standing Calf Raise'],
				notes: 'Full stretch at bottom, controlled pause at top | Reach 20/20',
				baseline: [
					{ w: 15, r: 20 },
					{ w: 15, r: 20 },
				],
			},
		],
	},
	{
		name: 'Day 6 — Delts, Lats, Lower Chest + Abs',
		sessionStartedAt: '2026-12-05T19:45:00.000Z',
		sessionNote: 'Imported baseline log (12.05)',
		exercises: [
			{
				name: 'Smith Machine Shoulder Press',
				target_sets: 3,
				target_rep_range: '8-12',
				target_rest_sec: 150,
				backups: ['Shoulder Press Machine', 'Seated Dumbbell Shoulder Press'],
				notes: 'WU: Straight-arm pulldown 1x10 (45s), Ext rot 1x10 (45s), Empty bar x10 (60s), 6kg x5-6 (75s) | 75-85° bench',
				baseline: [
					{ w: 12, r: 11 },
					{ w: 12, r: 11 },
					{ w: 12, r: 11 },
				],
			},
			{
				name: 'Single-Arm Cable Lat Pulldown',
				target_sets: 3,
				target_rep_range: '10-15',
				target_rest_sec: 105,
				backups: ['Dual Cable Lat Pulldown', 'Half-Kneeling Lat Pulldown'],
				notes: 'Feeler: light x8/side (60s) | Full overhead stretch, elbow to hip | Reach 15/15/15',
				baseline: [
					{ w: 40, r: 12 },
					{ w: 40, r: 12 },
					{ w: 40, r: 12 },
				],
			},
			{
				name: 'High-to-Low Cable Fly',
				target_sets: 2,
				target_rep_range: '10-15',
				target_rest_sec: 105,
				backups: ['Chest Dips', 'Decline Machine Chest Press'],
				notes: 'Feeler: 10-12.5kg x6-8 (60s) | Sweep down/in to lower chest | Reach 15/15',
				baseline: [
					{ w: 30, r: 12 },
					{ w: 30, r: 12 },
				],
			},
			{
				name: 'Single-Arm Cable Lateral Raise',
				target_sets: 3,
				target_rep_range: '12-20',
				target_rest_sec: 75,
				backups: ['Dumbbell Lateral Raise', 'Machine Lateral Raise'],
				notes: "Feeler: very light x6-8/side (45s) | Lead with elbow, don't shrug | Build toward 20/20/20",
				baseline: [
					{ w: 10, r: 10 },
					{ w: 10, r: 9 },
					{ w: 10, r: 9 },
				],
			},
			{
				name: 'Single-Arm Cable Rear-Delt Pull',
				target_sets: 3,
				target_rep_range: '12-15',
				target_rest_sec: 75,
				backups: ['Reverse Pec Deck', 'Face Pulls'],
				notes: 'Feeler: ~5kg x6-8/arm (45s) | Pull outward/back, not to hip | Reach 15/15/15',
				baseline: [
					{ w: 15, r: 15 },
					{ w: 15, r: 15 },
					{ w: 15, r: 12 },
				],
			},
			{
				name: 'Bench Reverse Crunch',
				target_sets: 2,
				target_rep_range: '15-20',
				target_rest_sec: 75,
				backups: ['Hanging Knee Raise', 'Lying Leg Raise'],
				notes: "Curl pelvis toward ribs, don't swing legs | Reach 20/20",
				baseline: [
					{ w: 0, r: 18 },
					{ w: 0, r: 22 },
				],
			},
			{
				name: 'Cable Crunch',
				target_sets: 2,
				target_rep_range: '8-12',
				target_rest_sec: 105,
				backups: ['Machine Ab Crunch', 'Weighted Decline Crunch'],
				notes: 'Feeler: 30-35kg x6-8 (60s) | Ribs toward pelvis | 55kg 12/12 hit -> progress',
				baseline: [
					{ w: 55, r: 12 },
					{ w: 55, r: 12 },
				],
			},
			{
				name: 'Cable Woodchopper',
				target_sets: 1,
				target_rep_range: '10-15',
				target_rest_sec: 75,
				backups: ['Pallof Press', 'Russian Twist'],
				notes: 'Each side | Controlled torso rotation | Reach 15/side',
				baseline: [{ w: 20, r: 12 }],
			},
		],
	},
];

export function buildMyProgramSeed(userId: string, startSortOrder = 0): MyProgramSeed {
	const nowIso = new Date().toISOString();
	const splits: Split[] = [];
	const exercises: SplitExercise[] = [];
	const sessions: WorkoutSession[] = [];
	const sets: WorkoutSet[] = [];

	PROGRAM_DAYS.forEach((day, splitIdx) => {
		const splitId = crypto.randomUUID();
		const sessionId = crypto.randomUUID();
		const startedMs = new Date(day.sessionStartedAt).getTime();
		const endedIso = new Date(startedMs + 55 * 60 * 1000).toISOString();

		splits.push({
			id: splitId,
			user_id: userId,
			name: day.name,
			sort_order: startSortOrder + splitIdx,
			is_active: true,
			updated_at: nowIso,
		});

		sessions.push({
			id: sessionId,
			user_id: userId,
			split_id: splitId,
			split_name: day.name,
			started_at: day.sessionStartedAt,
			ended_at: endedIso,
			total_duration_sec: 55 * 60,
			total_rest_drift_sec: 0,
			session_note: day.sessionNote,
			synced_at: null,
		});

		let setOffsetMin = 3;
		day.exercises.forEach((ex, exIdx) => {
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

			ex.baseline.forEach((b, setIdx) => {
				const completedIso = new Date(startedMs + setOffsetMin * 60 * 1000).toISOString();
				setOffsetMin += 2;
				sets.push({
					id: crypto.randomUUID(),
					user_id: userId,
					session_id: sessionId,
					exercise_name: ex.name,
					set_number: setIdx + 1,
					weight_kg: b.w,
					reps: b.r,
					rir: null,
					target_rest_sec: ex.target_rest_sec,
					actual_rest_sec: setIdx === 0 ? null : ex.target_rest_sec,
					swapped_for: null,
					swap_reason: null,
					note: null,
					completed_at: completedIso,
				});
			});
		});
	});

	return { splits, exercises, sessions, sets };
}
