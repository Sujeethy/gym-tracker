import type {
	ActiveWorkoutSession,
	CheckIn,
	WorkoutSession,
	WorkoutSet,
} from '../types/domain';
import {
	comparable,
	gear,
	group,
	mapping,
	muscles,
	taper,
	type Muscle,
	type Profile,
} from './athlete';
import { dayKey } from './training';

export function estimateRir1RM(weightKg: number, reps: number, rir?: number | null): number {
	if (weightKg <= 0 || reps <= 0) return 0;
	const reserve = Math.min(5, Math.max(0, rir ?? 0));
	const effectiveReps = reps + reserve;
	if (effectiveReps <= 1) return Math.round(weightKg * 10) / 10;
	return Math.round(weightKg * (1 + effectiveReps / 30) * 10) / 10;
}

export interface VolumeLandmark {
	mev: number;
	mavLow: number;
	mavHigh: number;
	mrv: number;
}

export const VOLUME_LANDMARKS: Record<Muscle, VolumeLandmark> = {
	Chest: { mev: 8, mavLow: 12, mavHigh: 18, mrv: 22 },
	'Upper chest': { mev: 4, mavLow: 6, mavHigh: 10, mrv: 14 },
	Lats: { mev: 8, mavLow: 12, mavHigh: 18, mrv: 22 },
	'Upper back': { mev: 8, mavLow: 12, mavHigh: 18, mrv: 22 },
	'Side delts': { mev: 8, mavLow: 14, mavHigh: 20, mrv: 26 },
	'Rear delts': { mev: 6, mavLow: 10, mavHigh: 16, mrv: 22 },
	'Front delts': { mev: 0, mavLow: 4, mavHigh: 8, mrv: 12 },
	Traps: { mev: 4, mavLow: 8, mavHigh: 14, mrv: 20 },
	Biceps: { mev: 6, mavLow: 10, mavHigh: 16, mrv: 20 },
	Triceps: { mev: 6, mavLow: 10, mavHigh: 14, mrv: 18 },
	Forearms: { mev: 4, mavLow: 6, mavHigh: 10, mrv: 14 },
	Quads: { mev: 8, mavLow: 12, mavHigh: 18, mrv: 22 },
	Hamstrings: { mev: 6, mavLow: 10, mavHigh: 14, mrv: 18 },
	Glutes: { mev: 4, mavLow: 8, mavHigh: 14, mrv: 18 },
	Adductors: { mev: 2, mavLow: 4, mavHigh: 8, mrv: 12 },
	Calves: { mev: 6, mavLow: 10, mavHigh: 16, mrv: 20 },
	Abs: { mev: 4, mavLow: 8, mavHigh: 14, mrv: 20 },
	Obliques: { mev: 2, mavLow: 4, mavHigh: 8, mrv: 12 },
	'Lower back': { mev: 2, mavLow: 4, mavHigh: 8, mrv: 12 },
};

export interface ReadinessResult {
	score: number;
	tier: 'Prime' | 'Ready' | 'Moderate' | 'Fatigued';
	sleepAvg: number | null;
	acuteSets: number;
	chronicWeeklyAvg: number;
	acwr: number | null;
	restDriftPct: number;
	rir0Pct: number;
	diaryToday: NonNullable<Profile['diary']>[string] | null;
	drivers: string[];
	guidance: string;
	deloadRecommended: boolean;
	deloadReason: string | null;
}

export function computeReadiness(
	sessions: WorkoutSession[],
	sets: WorkoutSet[],
	checks: CheckIn[],
	p: Profile,
	today: Date
): ReadinessResult {
	const todayStr = dayKey(today);
	const start7 = dayKey(today, -6);
	const start28 = dayKey(today, -27);

	const recentSleep = checks
		.filter((c) => c.day >= start7 && c.day <= todayStr && c.sleep_hours != null && c.sleep_hours > 0)
		.map((c) => c.sleep_hours!);
	const sleepAvg = recentSleep.length
		? +(recentSleep.reduce((a, b) => a + b, 0) / recentSleep.length).toFixed(1)
		: null;

	const workingSets = sets.filter((s) => s.reps > 0);
	const sets7 = workingSets.filter((s) => {
		const d = dayKey(new Date(s.completed_at));
		return d >= start7 && d <= todayStr;
	});
	const sets28 = workingSets.filter((s) => {
		const d = dayKey(new Date(s.completed_at));
		return d >= start28 && d <= todayStr;
	});

	const acuteSets = sets7.length;
	const chronicWeeklyAvg = +(sets28.length / 4).toFixed(1);
	const acwr = chronicWeeklyAvg >= 8 ? +(acuteSets / chronicWeeklyAvg).toFixed(2) : null;

	const rirLogged = sets7.filter((s) => s.rir != null);
	const rir0Count = rirLogged.filter((s) => s.rir === 0).length;
	const rir0Pct = rirLogged.length ? Math.round((rir0Count / rirLogged.length) * 100) : 0;

	const recentSessions = [...sessions]
		.sort((a, b) => b.started_at.localeCompare(a.started_at))
		.slice(0, 3);
	const totalDur = recentSessions.reduce((acc, s) => acc + Math.max(0, s.total_duration_sec), 0);
	const totalDrift = recentSessions.reduce(
		(acc, s) => acc + Math.max(0, s.total_rest_drift_sec),
		0
	);
	const restDriftPct = totalDur > 0 ? Math.round((totalDrift / totalDur) * 100) : 0;

	const diaryToday = p.diary?.[todayStr] ?? null;

	let score = 78;
	const drivers: string[] = [];

	if (sleepAvg !== null) {
		if (sleepAvg >= 7.5) {
			score += 8;
			drivers.push(`Sleep solid (${sleepAvg}h avg)`);
		} else if (sleepAvg < 6.5) {
			score -= Math.min(20, Math.round((7.0 - sleepAvg) * 14));
			drivers.push(`Sleep debt (${sleepAvg}h avg)`);
		} else {
			drivers.push(`Sleep moderate (${sleepAvg}h avg)`);
		}
	}

	if (diaryToday) {
		if (diaryToday.energy >= 4) score += 6;
		else if (diaryToday.energy <= 2) {
			score -= 14;
			drivers.push(`Low energy (${diaryToday.energy}/5)`);
		}
		if (diaryToday.soreness >= 4) {
			score -= 10;
			drivers.push(`High soreness (${diaryToday.soreness}/5)`);
		} else if (diaryToday.soreness <= 1) {
			score += 4;
		}
		if (diaryToday.joints != null && diaryToday.joints <= 2) {
			score -= 12;
			drivers.push(`Joint discomfort (${diaryToday.joints}/5)`);
		}
	}

	if (acwr !== null) {
		if (acwr > 1.35) {
			score -= 12;
			drivers.push(`Volume spike (${acwr}× 4wk avg)`);
		} else if (acwr > 1.15) {
			score -= 4;
			drivers.push(`Elevated volume (${acwr}× 4wk avg)`);
		} else if (acwr >= 0.85 && acwr <= 1.15) {
			score += 4;
		}
	}

	if (rirLogged.length >= 6 && rir0Pct >= 50) {
		score -= 10;
		drivers.push(`High failure density (${rir0Pct}% sets @ 0 RIR)`);
	}

	if (recentSessions.length >= 2 && restDriftPct >= 18) {
		score -= 8;
		drivers.push(`Elevated rest drift (${restDriftPct}%)`);
	}

	score = Math.max(0, Math.min(100, Math.round(score)));
	const tier: ReadinessResult['tier'] =
		score >= 82 ? 'Prime' : score >= 68 ? 'Ready' : score >= 52 ? 'Moderate' : 'Fatigued';

	// Check concurrent declining primary lifts over 56d
	const decliningLifts = countDecliningLifts(sessions, sets, p, today);
	let deloadRecommended = false;
	let deloadReason: string | null = null;
	if (decliningLifts >= 2) {
		deloadRecommended = true;
		deloadReason = `${decliningLifts} lifts declined over recent sessions — systemic fatigue detected.`;
	} else if (score < 55 && (restDriftPct >= 15 || rir0Pct >= 50 || (acwr !== null && acwr > 1.3))) {
		deloadRecommended = true;
		deloadReason = 'Readiness is below 55 alongside elevated training fatigue markers.';
	}

	const guidance = deloadRecommended
		? 'Pull back 40–45% of working sets and keep loads around 85–90% at 3–4 RIR for 5–7 days.'
		: tier === 'Prime'
			? 'Green light to push load or rep PRs across top priority lifts today.'
			: tier === 'Ready'
				? 'Execute planned progression and stop working sets at target RIR.'
				: tier === 'Moderate'
					? 'Hold current loads where needed; prioritize crisp execution and full rest.'
					: 'Consider trimming 1 set per lift or taking an extra recovery day.';

	return {
		score,
		tier,
		sleepAvg,
		acuteSets,
		chronicWeeklyAvg,
		acwr,
		restDriftPct,
		rir0Pct,
		diaryToday,
		drivers: drivers.slice(0, 4),
		guidance,
		deloadRecommended,
		deloadReason,
	};
}

function countDecliningLifts(
	sessions: WorkoutSession[],
	sets: WorkoutSet[],
	p: Profile,
	today: Date
): number {
	const cutoff = dayKey(today, -55);
	const sessDate = new Map(sessions.map((s) => [s.id, dayKey(new Date(s.started_at))]));
	const byLift = new Map<string, Map<string, { rm: number; completedAt: string }>>();

	for (const s of sets) {
		const d = sessDate.get(s.session_id);
		if (!d || d < cutoff || s.reps <= 0 || s.weight_kg <= 0) continue;
		const key = group(p, s);
		const map = byLift.get(key) ?? new Map();
		const rm = estimateRir1RM(s.weight_kg, s.reps, s.rir);
		const prev = map.get(s.session_id);
		if (!prev || rm > prev.rm) {
			map.set(s.session_id, { rm, completedAt: s.completed_at });
		}
		byLift.set(key, map);
	}

	let declining = 0;
	for (const sessMap of byLift.values()) {
		const attempts = [...sessMap.values()].sort((a, b) =>
			b.completedAt.localeCompare(a.completedAt)
		);
		if (attempts.length < 3) continue;
		if (attempts[0].rm < attempts[1].rm * 0.99 && attempts[1].rm <= attempts[2].rm) {
			declining++;
		}
	}
	return declining;
}

export interface MesocycleState {
	active: boolean;
	completed: boolean;
	week: number;
	totalWeeks: number;
	blockType: 'hypertrophy' | 'strength' | 'cut';
	targetRir: number;
	isDeload: boolean;
	scheduledDeload: boolean;
	fatigueDeload: boolean;
	volumeMultiplier: number;
	loadMultiplier: number;
	label: string;
	guidance: string;
}

export function computeMesocycleState(
	p: Profile,
	today: Date,
	readiness: ReadinessResult
): MesocycleState {
	const block = p.block;
	const blockType = block?.type ?? 'hypertrophy';
	const totalWeeks = block?.weeks ?? 5;
	const todayStr = dayKey(today);
	const manualDeload = Boolean(p.deloadUntil && todayStr <= p.deloadUntil);

	if (!block) {
		const fatigueDeload = !manualDeload && readiness.deloadRecommended;
		const isDeload = manualDeload || fatigueDeload;
		return {
			active: false,
			completed: false,
			week: 1,
			totalWeeks,
			blockType,
			targetRir: isDeload ? 3.5 : 2,
			isDeload,
			scheduledDeload: manualDeload,
			fatigueDeload,
			volumeMultiplier: isDeload ? 0.55 : 1,
			loadMultiplier: isDeload ? 0.875 : 1,
			label: manualDeload
				? 'Active Deload Week'
				: fatigueDeload
					? 'Auto-Deload Suggested'
					: 'Free Accumulation · 2 RIR',
			guidance: manualDeload
				? `Active recovery week through ${p.deloadUntil}. Keep loads ~87.5% at 3–4 RIR.`
				: fatigueDeload
					? readiness.deloadReason ?? 'Fatigue is high — take a light recovery week.'
					: 'Start a 4–6 week mesocycle in Athlete to unlock weekly RIR ramps and scheduled deloads.',
		};
	}

	const startMs = new Date(block.start + 'T12:00:00').getTime();
	const todayMs = new Date(todayStr + 'T12:00:00').getTime();
	const daysIn = Math.floor((todayMs - startMs) / 86400000);

	if (daysIn >= totalWeeks * 7) {
		const fatigueDeload = !manualDeload && readiness.deloadRecommended;
		const isDeload = manualDeload || fatigueDeload;
		return {
			active: false,
			completed: true,
			week: totalWeeks,
			totalWeeks,
			blockType,
			targetRir: isDeload ? 3.5 : 2,
			isDeload,
			scheduledDeload: manualDeload,
			fatigueDeload,
			volumeMultiplier: isDeload ? 0.55 : 1,
			loadMultiplier: isDeload ? 0.875 : 1,
			label: manualDeload ? 'Active Deload Week' : 'Mesocycle Complete',
			guidance: manualDeload
				? `Active recovery week through ${p.deloadUntil}. Ready to start a new block afterward.`
				: 'Block complete — start your next 4–6 week mesocycle to continue your progression ramp.',
		};
	}

	const week = Math.max(1, Math.min(totalWeeks, Math.floor(Math.max(0, daysIn) / 7) + 1));
	const deloadWeek = block.deloadWeek ?? totalWeeks;
	const scheduledDeload = Boolean(manualDeload || (block.light && week >= deloadWeek));
	const fatigueDeload = !scheduledDeload && readiness.deloadRecommended;
	const isDeload = scheduledDeload || fatigueDeload;

	const rampWeeks = Math.max(1, deloadWeek - 1);
	let targetRir: number;
	if (isDeload) {
		targetRir = 3.5;
	} else if (week === 1) {
		targetRir = 3;
	} else if (week === rampWeeks) {
		targetRir = 0.5;
	} else if (week >= rampWeeks - 1) {
		targetRir = 1;
	} else {
		targetRir = 2;
	}

	const label = isDeload
		? scheduledDeload
			? manualDeload
				? 'Active Deload Week'
				: `Week ${week}/${totalWeeks} · Deload`
			: `Week ${week}/${totalWeeks} · Auto-Deload`
		: `Week ${week}/${totalWeeks} · Target ${targetRir} RIR`;

	const guidance = isDeload
		? 'Cut working sets ~45% and train at ~85–90% load with 3–4 reps in reserve to dissipate fatigue.'
		: targetRir >= 3
			? 'Intro accumulation week: dial in technique, full range of motion, and leave ~3 reps in the tank.'
			: targetRir >= 2
				? 'Productive accumulation: add small load or rep bumps while stopping ~2 reps shy of failure.'
				: targetRir >= 1
					? 'Overload week: push working sets close to failure (~1 RIR) while holding clean form.'
					: 'Peak overreaching week: take final sets to 0–1 RIR before your upcoming deload.';

	return {
		active: true,
		completed: false,
		week,
		totalWeeks,
		blockType,
		targetRir,
		isDeload,
		scheduledDeload,
		fatigueDeload,
		volumeMultiplier: isDeload ? 0.55 : 1,
		loadMultiplier: isDeload ? 0.875 : 1,
		label,
		guidance,
	};
}

export interface ExerciseStimulusSignal {
	jointWarning: boolean;
	jointPain: boolean;
	lowStimulusStreak: boolean;
	note: string | null;
}

export function getExerciseStimulusSignal(
	p: Profile,
	exerciseName: string,
	today: Date
): ExerciseStimulusSignal {
	const log = p.stimulusLog;
	if (!log) return { jointWarning: false, jointPain: false, lowStimulusStreak: false, note: null };
	const cutoff = dayKey(today, -27);
	const suffix = ':' + exerciseName.toLowerCase();
	const entries = Object.entries(log)
		.filter(([k, v]) => k.toLowerCase().endsWith(suffix) && v.day >= cutoff)
		.map(([, v]) => v)
		.sort((a, b) => b.day.localeCompare(a.day));
	if (!entries.length) {
		return { jointWarning: false, jointPain: false, lowStimulusStreak: false, note: null };
	}
	const latest = entries[0];
	if (latest.joints === 1) {
		return {
			jointWarning: true,
			jointPain: true,
			lowStimulusStreak: false,
			note: 'Joint pain logged last time — hold load or swap variation',
		};
	}
	if (latest.joints === 2) {
		return {
			jointWarning: true,
			jointPain: false,
			lowStimulusStreak: false,
			note: 'Joint tightness logged — warm up thoroughly & control tempo',
		};
	}
	if (entries.length >= 2 && entries[0].pump === 1 && entries[1].pump === 1 && entries[0].joints === 3) {
		return {
			jointWarning: false,
			jointPain: false,
			lowStimulusStreak: true,
			note: 'Low pump across 2 sessions with healthy joints — consider +1 set',
		};
	}
	return { jointWarning: false, jointPain: false, lowStimulusStreak: false, note: null };
}

export type VolumeZone = 'Below MEV' | 'Productive MAV' | 'High MAV' | 'Over MRV';

export interface MuscleLandmarkRow {
	name: Muscle;
	direct: number;
	support: number;
	effectiveSets: number;
	weeklyEffectiveSets: number;
	landmark: VolumeLandmark;
	zone: VolumeZone;
	pctOfMrv: number;
}

export interface SymmetrySummary {
	pushSets: number;
	pullSets: number;
	pushPullRatio: number | null;
	quadSets: number;
	hamSets: number;
	quadHamRatio: number | null;
	vTaperCoveragePct: number;
}

export function computeMuscleLandmarks(
	sessions: WorkoutSession[],
	sets: WorkoutSet[],
	p: Profile,
	today: Date,
	days = 7
): { rows: MuscleLandmarkRow[]; symmetry: SymmetrySummary } {
	const safeDays = Math.max(1, days);
	const start = dayKey(today, 1 - safeDays);
	const end = dayKey(today);
	const sessDate = new Map(sessions.map((s) => [s.id, dayKey(new Date(s.started_at))]));

	const directMap = new Map<Muscle, number>();
	const supportMap = new Map<Muscle, number>();

	for (const s of sets) {
		const date = sessDate.get(s.session_id);
		if (!date || date < start || date > end || s.reps <= 0) continue;
		const info = gear(p, s.exercise_name, p.tags?.[s.id]?.gym || 'Home gym');
		const map = mapping(s.exercise_name, info.primary);
		map.forEach((muscle, idx) => {
			if (idx === 0) directMap.set(muscle, (directMap.get(muscle) ?? 0) + 1);
			else supportMap.set(muscle, (supportMap.get(muscle) ?? 0) + 1);
		});
	}

	const scale = 7 / safeDays;
	const rows: MuscleLandmarkRow[] = muscles.map((name) => {
		const direct = directMap.get(name) ?? 0;
		const support = supportMap.get(name) ?? 0;
		const effectiveSets = +(direct + support * 0.5).toFixed(1);
		const weeklyEffectiveSets = +(effectiveSets * scale).toFixed(1);
		const landmark = VOLUME_LANDMARKS[name];
		const zone: VolumeZone =
			weeklyEffectiveSets > landmark.mrv
				? 'Over MRV'
				: weeklyEffectiveSets > landmark.mavHigh
					? 'High MAV'
					: weeklyEffectiveSets >= landmark.mev
						? 'Productive MAV'
						: 'Below MEV';
		const pctOfMrv = Math.min(100, Math.round((weeklyEffectiveSets / Math.max(1, landmark.mrv)) * 100));
		return {
			name,
			direct,
			support,
			effectiveSets,
			weeklyEffectiveSets,
			landmark,
			zone,
			pctOfMrv,
		};
	});

	const getEff = (m: Muscle) => rows.find((r) => r.name === m)?.weeklyEffectiveSets ?? 0;
	const pushSets = +(getEff('Chest') + getEff('Upper chest') + getEff('Front delts') + getEff('Triceps')).toFixed(1);
	const pullSets = +(getEff('Lats') + getEff('Upper back') + getEff('Rear delts') + getEff('Biceps')).toFixed(1);
	const quadSets = getEff('Quads');
	const hamSets = getEff('Hamstrings');

	const taperHit = taper.filter((m) => getEff(m) >= VOLUME_LANDMARKS[m].mev).length;

	return {
		rows,
		symmetry: {
			pushSets,
			pullSets,
			pushPullRatio: pullSets > 0 ? +(pushSets / pullSets).toFixed(2) : null,
			quadSets,
			hamSets,
			quadHamRatio: hamSets > 0 ? +(quadSets / hamSets).toFixed(2) : null,
			vTaperCoveragePct: Math.round((taperHit / taper.length) * 100),
		},
	};
}

export interface PlateauRecommendation {
	kind: 'reset' | 'swap' | 'volume' | 'deload';
	label: string;
	detail: string;
}

export interface PlateauDiagnosis {
	exerciseName: string;
	sessionsStalled: number;
	bestE1RM: number;
	latestE1RM: number;
	changePct: number;
	reason: string;
	recommendations: PlateauRecommendation[];
}

export function diagnosePlateaus(
	sessions: WorkoutSession[],
	sets: WorkoutSet[],
	p: Profile,
	today: Date
): PlateauDiagnosis[] {
	const cutoff = dayKey(today, -55);
	const sessDate = new Map(sessions.map((s) => [s.id, dayKey(new Date(s.started_at))]));
	const buckets = new Map<string, { name: string; bySession: Map<string, { rm: number; completedAt: string; sets: number }> }>();

	for (const s of sets) {
		const d = sessDate.get(s.session_id);
		if (!d || d < cutoff || s.reps <= 0 || s.weight_kg <= 0) continue;
		const key = group(p, s);
		const bucket = buckets.get(key) ?? { name: s.exercise_name, bySession: new Map() };
		const rm = estimateRir1RM(s.weight_kg, s.reps, s.rir);
		const prev = bucket.bySession.get(s.session_id);
		bucket.bySession.set(s.session_id, {
			rm: Math.max(prev?.rm ?? 0, rm),
			completedAt: prev && prev.completedAt > s.completed_at ? prev.completedAt : s.completed_at,
			sets: (prev?.sets ?? 0) + 1,
		});
		buckets.set(key, bucket);
	}

	const diagnoses: PlateauDiagnosis[] = [];
	for (const { name, bySession } of buckets.values()) {
		const attempts = [...bySession.values()].sort((a, b) =>
			b.completedAt.localeCompare(a.completedAt)
		);
		if (attempts.length < 3) continue;
		const recent3 = attempts.slice(0, 3);
		const bestIn3 = Math.max(...recent3.map((a) => a.rm));
		const oldestIn3 = recent3[2].rm;
		const latest = recent3[0].rm;
		const changePct = oldestIn3 > 0 ? +(((latest - oldestIn3) / oldestIn3) * 100).toFixed(1) : 0;
		const gainFromOldest = oldestIn3 > 0 ? ((bestIn3 - oldestIn3) / oldestIn3) * 100 : 0;

		if (changePct <= 0.5 && gainFromOldest <= 0.5) {
			diagnoses.push({
				exerciseName: name,
				sessionsStalled: 3,
				bestE1RM: Math.max(...attempts.map((a) => a.rm)),
				latestE1RM: latest,
				changePct,
				reason:
					changePct < -1
						? `Estimated 1RM dropped ${Math.abs(changePct)}% across the last 3 exposures.`
						: `Estimated 1RM stalled within ±0.5% across the last 3 exposures.`,
				recommendations: [
					{
						kind: 'reset',
						label: '10% Load Reset',
						detail: 'Drop load ~10% and rebuild rep quality with 2 RIR before pushing past your old best.',
					},
					{
						kind: 'swap',
						label: 'Rotate Variation',
						detail: 'Swap to a high-SFR variation for 4–6 weeks to break joint and motor-pattern staleness.',
					},
					{
						kind: 'volume',
						label: 'Adjust Rep Range / +1 Set',
						detail: 'Shift rep range (e.g. 6–8 ↔ 10–12) or add 1 productive set if recovery feels strong.',
					},
					{
						kind: 'deload',
						label: 'Schedule Deload',
						detail: 'Run a 5–7 day low-volume deload if multiple lifts are stalling together.',
					},
				],
			});
		}
	}
	return diagnoses.sort((a, b) => a.changePct - b.changePct);
}

export interface SessionAttribution {
	overloadedLifts: number;
	comparableLifts: number;
	volumeDeltaPct: number | null;
	restDisciplinePct: number;
	prs: string[];
}

export function computeSessionAttribution(
	session: ActiveWorkoutSession,
	allSessions: WorkoutSession[],
	allSets: WorkoutSet[],
	p: Profile
): SessionAttribution {
	let overloadedLifts = 0;
	let comparableLifts = 0;
	const prs: string[] = [];

	let timedSets = 0;
	let onTargetSets = 0;
	let currentVolume = 0;

	for (const ex of session.exercises) {
		const doneSets = ex.sets.filter((s) => s.completed && s.reps > 0);
		if (!doneSets.length) continue;

		let bestSessionRm = 0;
		for (const s of doneSets) {
			currentVolume += s.weightKg * s.reps;
			const rm = estimateRir1RM(s.weightKg, s.reps, s.rir);
			if (rm > bestSessionRm) bestSessionRm = rm;
			if (s.actualRestSec != null && ex.targetRestSec > 0) {
				timedSets++;
				if (s.actualRestSec <= ex.targetRestSec + 30) onTargetSets++;
			}
		}

		const prior = allSets.filter(
			(w) =>
				w.session_id !== session.sessionId &&
				w.reps > 0 &&
				comparable(p, w, ex.exerciseName)
		);
		if (prior.length > 0 && bestSessionRm > 0) {
			comparableLifts++;
			const bestPriorRm = Math.max(...prior.map((w) => estimateRir1RM(w.weight_kg, w.reps, w.rir)));
			if (bestSessionRm > bestPriorRm + 0.05) {
				overloadedLifts++;
				prs.push(`${ex.exerciseName}: ${bestSessionRm} kg e1RM`);
			}
		}
	}

	const prevSameSplit = [...allSessions]
		.filter((s) => s.id !== session.sessionId && s.split_id && s.split_id === session.splitId)
		.sort((a, b) => b.started_at.localeCompare(a.started_at))[0];

	let volumeDeltaPct: number | null = null;
	if (prevSameSplit) {
		const prevVol = allSets
			.filter((w) => w.session_id === prevSameSplit.id)
			.reduce((sum, w) => sum + w.weight_kg * w.reps, 0);
		if (prevVol > 0) {
			volumeDeltaPct = +(((currentVolume - prevVol) / prevVol) * 100).toFixed(1);
		}
	}

	const restDisciplinePct = timedSets > 0 ? Math.round((onTargetSets / timedSets) * 100) : 100;

	return {
		overloadedLifts,
		comparableLifts,
		volumeDeltaPct,
		restDisciplinePct,
		prs,
	};
}
