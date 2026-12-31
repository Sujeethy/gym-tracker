import type { CheckIn } from '../types/domain';
import type { Profile } from './athlete';
import { calculate, defaultDay } from './diet';
import { dayKey } from './training';

export type NutritionPhase = 'lean_bulk' | 'aggressive_bulk' | 'maintain' | 'cut';

export const PHASE_PRESETS: Record<
	NutritionPhase,
	{ label: string; targetRatePct: number; proteinPerKg: number; description: string }
> = {
	lean_bulk: {
		label: 'Lean Bulk',
		targetRatePct: 0.25,
		proteinPerKg: 2.0,
		description: 'Steady muscle gain (~0.25% BW/week) with minimal fat.',
	},
	aggressive_bulk: {
		label: 'Aggressive Bulk',
		targetRatePct: 0.45,
		proteinPerKg: 1.9,
		description: 'Faster surplus (~0.45% BW/week) for hardgainers.',
	},
	maintain: {
		label: 'Maintain',
		targetRatePct: 0,
		proteinPerKg: 2.0,
		description: 'Hold trend weight steady while driving gym performance.',
	},
	cut: {
		label: 'Fat Loss Cut',
		targetRatePct: -0.5,
		proteinPerKg: 2.2,
		description: 'Controlled deficit (~0.5% BW/week) to retain lean mass.',
	},
};

export interface WeightTrendPoint {
	day: string;
	scaleKg: number;
	trendKg: number;
}

export interface WeightTrendResult {
	points: WeightTrendPoint[];
	latestScaleKg: number | null;
	latestTrendKg: number | null;
	weeklyRateKg: number | null;
	weeklyRatePct: number | null;
}

export function computeWeightTrendEWMA(checks: CheckIn[], alpha = 0.15): WeightTrendResult {
	const valid = [...checks]
		.filter((c) => Number.isFinite(c.kg) && c.kg > 0)
		.sort((a, b) => a.day.localeCompare(b.day));

	if (valid.length === 0) {
		return {
			points: [],
			latestScaleKg: null,
			latestTrendKg: null,
			weeklyRateKg: null,
			weeklyRatePct: null,
		};
	}

	const points: WeightTrendPoint[] = [];
	let trend = valid[0].kg;
	for (const row of valid) {
		trend = alpha * row.kg + (1 - alpha) * trend;
		points.push({
			day: row.day,
			scaleKg: +row.kg.toFixed(2),
			trendKg: +trend.toFixed(2),
		});
	}

	const latest = points[points.length - 1];
	const latestMs = new Date(latest.day + 'T12:00:00').getTime();

	// Pick an anchor point roughly 7-28 days earlier for stable weekly rate
	const candidates = points.filter((pt) => {
		const spanDays = (latestMs - new Date(pt.day + 'T12:00:00').getTime()) / 86400000;
		return spanDays >= 6 && spanDays <= 35;
	});
	const anchor = candidates.length > 0 ? candidates[0] : points.length >= 2 ? points[0] : null;

	let weeklyRateKg: number | null = null;
	let weeklyRatePct: number | null = null;
	if (anchor) {
		const spanDays = Math.max(
			1,
			(latestMs - new Date(anchor.day + 'T12:00:00').getTime()) / 86400000
		);
		if (spanDays >= 5) {
			weeklyRateKg = +(((latest.trendKg - anchor.trendKg) / spanDays) * 7).toFixed(2);
			weeklyRatePct = +((weeklyRateKg / anchor.trendKg) * 100).toFixed(2);
		}
	}

	return {
		points,
		latestScaleKg: latest.scaleKg,
		latestTrendKg: latest.trendKg,
		weeklyRateKg,
		weeklyRatePct,
	};
}

export interface DailyNutritionTotals {
	day: string;
	kcal: number;
	protein: number;
	carbs: number;
	fat: number;
	source: 'meals' | 'menu' | 'checkin' | 'none';
}

export function getDailyLoggedNutrition(
	day: string,
	p: Profile,
	checkIn?: CheckIn | null
): DailyNutritionTotals {
	const quick = p.quickMeals?.[day] ?? [];
	if (quick.length > 0) {
		return {
			day,
			kcal: Math.round(quick.reduce((s, m) => s + m.values[0], 0)),
			protein: +quick.reduce((s, m) => s + m.values[1], 0).toFixed(1),
			carbs: +quick.reduce((s, m) => s + m.values[2], 0).toFixed(1),
			fat: +quick.reduce((s, m) => s + m.values[3], 0).toFixed(1),
			source: 'meals',
		};
	}

	if (p.menu && p.diet?.[day]) {
		const date = new Date(day + 'T12:00:00');
		const calc = calculate(
			p.diet[day] || defaultDay(date, p.diet),
			date,
			p.dietMenus?.[day] ?? p.menu
		);
		if (calc.logged > 0 && calc.actual[0] > 0) {
			return {
				day,
				kcal: Math.round(calc.actual[0]),
				protein: +calc.actual[1].toFixed(1),
				carbs: +calc.actual[2].toFixed(1),
				fat: +calc.actual[3].toFixed(1),
				source: 'menu',
			};
		}
	}

	if (checkIn && (checkIn.calories != null || checkIn.protein_g != null)) {
		return {
			day,
			kcal: checkIn.calories ?? 0,
			protein: checkIn.protein_g ?? 0,
			carbs: 0,
			fat: 0,
			source: 'checkin',
		};
	}

	return { day, kcal: 0, protein: 0, carbs: 0, fat: 0, source: 'none' };
}

export interface AdaptiveTDEEResult {
	estimatedTdee: number | null;
	confidence: 'Low' | 'Building' | 'High';
	pairedDays: number;
	avgCalories: number | null;
	deltaTrendKg: number | null;
	spanDays: number;
}

export function estimateAdaptiveTDEE(
	checks: CheckIn[],
	p: Profile,
	today: Date
): AdaptiveTDEEResult {
	const trend = computeWeightTrendEWMA(checks);
	const byDay = new Map(checks.map((c) => [c.day, c]));
	const start28 = dayKey(today, -27);
	const end = dayKey(today);

	const windowPoints = trend.points.filter((pt) => pt.day >= start28 && pt.day <= end);
	const fallbackBw = trend.latestTrendKg ?? checks.at(-1)?.kg ?? null;

	if (windowPoints.length >= 2) {
		const first = windowPoints[0];
		const last = windowPoints[windowPoints.length - 1];
		const firstMs = new Date(first.day + 'T12:00:00').getTime();
		const lastMs = new Date(last.day + 'T12:00:00').getTime();
		const spanDays = Math.round((lastMs - firstMs) / 86400000);

		const calRows: number[] = [];
		for (let i = 0; i <= spanDays; i++) {
			const day = dayKey(new Date(first.day + 'T12:00:00'), i);
			const totals = getDailyLoggedNutrition(day, p, byDay.get(day) ?? null);
			if (totals.kcal >= 800) calRows.push(totals.kcal);
		}
		const avgCalories = calRows.length
			? Math.round(calRows.reduce((a, b) => a + b, 0) / calRows.length)
			: null;
		const coverage = calRows.length / Math.max(1, spanDays + 1);

		if (spanDays >= 7 && calRows.length >= 5 && coverage >= 0.5 && avgCalories !== null) {
			const deltaTrendKg = +(last.trendKg - first.trendKg).toFixed(2);
			const dailySurplus = (deltaTrendKg * 7700) / spanDays;
			const rawTdee = Math.round(avgCalories - dailySurplus);
			const estimatedTdee = Math.max(1200, Math.min(6000, rawTdee));
			const confidence: AdaptiveTDEEResult['confidence'] =
				calRows.length >= 14 && spanDays >= 14 && coverage >= 0.7 ? 'High' : 'Building';
			return {
				estimatedTdee,
				confidence,
				pairedDays: calRows.length,
				avgCalories,
				deltaTrendKg,
				spanDays,
			};
		}

		return {
			estimatedTdee: fallbackBw ? Math.round(fallbackBw * 33) : null,
			confidence: 'Low',
			pairedDays: calRows.length,
			avgCalories,
			deltaTrendKg: null,
			spanDays,
		};
	}

	return {
		estimatedTdee: fallbackBw ? Math.round(fallbackBw * 33) : null,
		confidence: 'Low',
		pairedDays: 0,
		avgCalories: null,
		deltaTrendKg: null,
		spanDays: 0,
	};
}

export interface NutritionCheckInResult {
	phase: NutritionPhase;
	phaseLabel: string;
	targetRatePct: number;
	actualRatePct: number | null;
	estimatedTdee: number | null;
	confidence: AdaptiveTDEEResult['confidence'];
	isFormulaBaseline: boolean;
	recommendedKcal: number | null;
	recommendedMacros: { protein: number; carbs: number; fat: number } | null;
	deltaKcal: number;
	proteinCompliancePct: number | null;
	status: 'On Track' | 'Too Slow' | 'Too Fast' | 'Need Data';
	rationale: string;
}

export function computeNutritionCheckIn(
	checks: CheckIn[],
	p: Profile,
	currentGoals: { calories?: number; protein_g?: number; kg?: number },
	today: Date
): NutritionCheckInResult {
	const phase: NutritionPhase = p.nutritionCoach?.phase ?? 'lean_bulk';
	const preset = PHASE_PRESETS[phase];
	const targetRatePct = p.nutritionCoach?.targetRatePct ?? preset.targetRatePct;

	const trend = computeWeightTrendEWMA(checks);
	const tdee = estimateAdaptiveTDEE(checks, p, today);
	const bw = trend.latestTrendKg ?? checks.at(-1)?.kg ?? currentGoals.kg ?? null;

	const byDay = new Map(checks.map((c) => [c.day, c]));
	const proteinGoal = currentGoals.protein_g ?? (bw ? Math.round(bw * preset.proteinPerKg) : 150);
	let protDays = 0;
	let protHitDays = 0;
	for (let offset = -6; offset <= 0; offset++) {
		const day = dayKey(today, offset);
		const totals = getDailyLoggedNutrition(day, p, byDay.get(day) ?? null);
		if (totals.protein > 0) {
			protDays++;
			if (totals.protein >= proteinGoal * 0.9) protHitDays++;
		}
	}
	const proteinCompliancePct = protDays > 0 ? Math.round((protHitDays / protDays) * 100) : null;

	if (!tdee.estimatedTdee || !bw) {
		return {
			phase,
			phaseLabel: preset.label,
			targetRatePct,
			actualRatePct: trend.weeklyRatePct,
			estimatedTdee: null,
			confidence: 'Low',
			isFormulaBaseline: true,
			recommendedKcal: currentGoals.calories ?? null,
			recommendedMacros: null,
			deltaKcal: 0,
			proteinCompliancePct,
			status: 'Need Data',
			rationale:
				'Log bodyweight and daily calories for 7+ days (≥50% coverage) to unlock adaptive expenditure targets.',
		};
	}

	const isFormulaBaseline = tdee.confidence === 'Low';
	const targetDailySurplus = ((targetRatePct / 100) * bw * 7700) / 7;
	let recommendedKcal = Math.round((tdee.estimatedTdee + targetDailySurplus) / 10) * 10;
	recommendedKcal = Math.max(1300, Math.min(5500, recommendedKcal));

	const deltaKcal = currentGoals.calories ? recommendedKcal - currentGoals.calories : 0;

	let status: NutritionCheckInResult['status'] = 'Need Data';
	let rationale = isFormulaBaseline
		? `Formula baseline (${Math.round(bw * 33)} kcal est. maintenance) — keep logging weigh-ins & calories (≥50% of 7+ days) to unlock adaptive TDEE.`
		: `Estimated expenditure is ~${tdee.estimatedTdee} kcal/day (${tdee.confidence} confidence). Target ${recommendedKcal} kcal/day for ${preset.label}.`;

	if (trend.weeklyRatePct !== null && !isFormulaBaseline) {
		const diff = +(trend.weeklyRatePct - targetRatePct).toFixed(2);
		if (Math.abs(diff) <= 0.15) {
			status = 'On Track';
			rationale = `Trend weight is moving ${trend.weeklyRatePct >= 0 ? '+' : ''}${trend.weeklyRatePct}%/wk right near your ${targetRatePct >= 0 ? '+' : ''}${targetRatePct}%/wk target. Hold ${recommendedKcal} kcal/day.`;
		} else if (diff < -0.15) {
			status = phase === 'cut' ? 'Too Fast' : 'Too Slow';
			rationale = `Trend is ${trend.weeklyRatePct >= 0 ? '+' : ''}${trend.weeklyRatePct}%/wk vs ${targetRatePct >= 0 ? '+' : ''}${targetRatePct}%/wk goal. Adjust to ${recommendedKcal} kcal/day (${deltaKcal >= 0 ? '+' : ''}${deltaKcal} kcal).`;
		} else {
			status = phase === 'cut' ? 'Too Slow' : 'Too Fast';
			rationale = `Trend is ${trend.weeklyRatePct >= 0 ? '+' : ''}${trend.weeklyRatePct}%/wk vs ${targetRatePct >= 0 ? '+' : ''}${targetRatePct}%/wk goal. Adjust to ${recommendedKcal} kcal/day (${deltaKcal >= 0 ? '+' : ''}${deltaKcal} kcal).`;
		}
	}

	const protein = Math.round(bw * preset.proteinPerKg);
	const fat = Math.max(45, Math.round((recommendedKcal * 0.25) / 9));
	const carbs = Math.max(50, Math.round((recommendedKcal - protein * 4 - fat * 9) / 4));

	return {
		phase,
		phaseLabel: preset.label,
		targetRatePct,
		actualRatePct: trend.weeklyRatePct,
		estimatedTdee: tdee.estimatedTdee,
		confidence: tdee.confidence,
		isFormulaBaseline,
		recommendedKcal,
		recommendedMacros: { protein, carbs, fat },
		deltaKcal,
		proteinCompliancePct,
		status,
		rationale,
	};
}
