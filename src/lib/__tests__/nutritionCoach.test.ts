import { describe, expect, it } from 'vitest';
import { searchFoods } from '../foodLibrary';
import {
	computeNutritionCheckIn,
	computeWeightTrendEWMA,
	estimateAdaptiveTDEE,
} from '../nutritionCoach';
import { dayKey } from '../training';
import type { CheckIn } from '../../types/domain';

const today = new Date('2026-12-25T12:00:00');

describe('nutritionCoach & foodLibrary', () => {
	it('smooths noisy scale weights with EWMA and computes weekly gain rate', () => {
		const checks: CheckIn[] = Array.from({ length: 15 }, (_, i) => ({
			id: `u1:${dayKey(today, -(14 - i))}`,
			user_id: 'u1',
			day: dayKey(today, -(14 - i)),
			kg: 75 + i * 0.04 + (i % 2 === 0 ? 0.5 : -0.5),
			waist_cm: null,
			protein_g: 155,
			calories: 2700,
			sleep_hours: 7.5,
		}));
		const trend = computeWeightTrendEWMA(checks);
		expect(trend.points).toHaveLength(15);
		expect(trend.latestTrendKg).not.toBeNull();
		expect(trend.weeklyRateKg).not.toBeNull();
		expect(Math.abs(trend.weeklyRatePct!)).toBeLessThan(2);
	});

	it('estimates adaptive TDEE and produces weekly lean-bulk check-in recommendation', () => {
		const checks: CheckIn[] = Array.from({ length: 21 }, (_, i) => ({
			id: `u1:${dayKey(today, -(20 - i))}`,
			user_id: 'u1',
			day: dayKey(today, -(20 - i)),
			kg: 76 + i * 0.03,
			waist_cm: null,
			protein_g: 165,
			calories: 2800,
			sleep_hours: 7.5,
		}));
		const tdee = estimateAdaptiveTDEE(checks, {}, today);
		expect(tdee.confidence).toBe('High');
		expect(tdee.estimatedTdee).toBeGreaterThan(2000);
		expect(tdee.estimatedTdee).toBeLessThan(3500);

		const checkIn = computeNutritionCheckIn(
			checks,
			{ nutritionCoach: { phase: 'lean_bulk' } },
			{ calories: 2800, protein_g: 155 },
			today
		);
		expect(checkIn.recommendedKcal).not.toBeNull();
		expect(checkIn.recommendedMacros).not.toBeNull();
		expect(checkIn.proteinCompliancePct).toBe(100);
	});

	it('searches built-in and custom foods cleanly', () => {
		expect(searchFoods('paneer').length).toBeGreaterThanOrEqual(2);
		expect(searchFoods('chicken').length).toBeGreaterThanOrEqual(2);
		const custom = searchFoods('homemade lassi', [
			{
				id: 'c1',
				name: 'Homemade Lassi',
				serving: '300 ml',
				category: 'Dairy',
				kcal: 190,
				protein: 9,
				carbs: 22,
				fat: 7,
			},
		]);
		expect(custom).toHaveLength(1);
		expect(custom[0].name).toBe('Homemade Lassi');
	});

	it('aligns calories strictly to [first.day, last.day] and returns Low confidence under 50% coverage', () => {
		const checks: CheckIn[] = Array.from({ length: 15 }, (_, i) => ({
			id: `u1:${dayKey(today, -(14 - i))}`,
			user_id: 'u1',
			day: dayKey(today, -(14 - i)),
			kg: 76 + i * 0.02,
			waist_cm: null,
			protein_g: i < 5 ? 160 : null,
			calories: i < 5 ? 2750 : null,
			sleep_hours: 7.5,
		}));
		const tdee = estimateAdaptiveTDEE(checks, {}, today);
		expect(tdee.confidence).toBe('Low');
		expect(tdee.pairedDays).toBe(5);

		const checkIn = computeNutritionCheckIn(checks, {}, { calories: 2700 }, today);
		expect(checkIn.isFormulaBaseline).toBe(true);
	});
});
