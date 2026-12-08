import { describe, expect, it } from 'vitest';
import { parseWarmupsFromNotes } from '../warmups';

describe('parseWarmupsFromNotes', () => {
	it('parses multi-item WU segments with explicit durations and preserves clean notes', () => {
		const res = parseWarmupsFromNotes(
			'WU: Empty bar x10 (60s), ~10kg/side x5-6 (75s) | 25-30° incline | Reach 12/12/12'
		);

		expect(res.warmups).toEqual([
			{ label: 'WU 1', prescription: 'Empty bar x10', targetRestSec: 60 },
			{ label: 'WU 2', prescription: '~10kg/side x5-6', targetRestSec: 75 },
		]);
		expect(res.cleanNotes).toBe('25-30° incline | Reach 12/12/12');
	});

	it('parses Feeler segments and defaults to 60s when no duration suffix exists', () => {
		const res = parseWarmupsFromNotes(
			'Feeler: ~5kg x6-8/arm (45s) | Pull outward/back'
		);
		expect(res.warmups).toEqual([
			{ label: 'Feeler', prescription: '~5kg x6-8/arm', targetRestSec: 45 },
		]);
		expect(res.cleanNotes).toBe('Pull outward/back');

		const noDur = parseWarmupsFromNotes('Feeler: 10kg x8 | Lead with elbows');
		expect(noDur.warmups).toEqual([
			{ label: 'Feeler', prescription: '10kg x8', targetRestSec: 60 },
		]);
	});

	it('handles combined WU and inline Feeler segments', () => {
		const res = parseWarmupsFromNotes(
			'WU: light x10 (60s), Feeler: moderate x5 (75s) | Chin tucked'
		);
		expect(res.warmups).toEqual([
			{ label: 'WU 1', prescription: 'light x10', targetRestSec: 60 },
			{ label: 'Feeler', prescription: 'moderate x5', targetRestSec: 75 },
		]);
		expect(res.cleanNotes).toBe('Chin tucked');
	});
});
