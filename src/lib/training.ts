import type { CheckIn } from '../types/domain';

export function dayKey(date: Date, offset = 0) {
	const d = new Date(date);
	d.setDate(d.getDate() + offset);
	return [
		d.getFullYear(),
		String(d.getMonth() + 1).padStart(2, '0'),
		String(d.getDate()).padStart(2, '0'),
	].join('-');
}

export function weightTrend(rows: CheckIn[], today: Date) {
	function average(start: number) {
		const values = rows.filter(
			(r) => r.day >= dayKey(today, start) && r.day <= dayKey(today, start + 6)
		);
		return values.length ? values.reduce((sum, r) => sum + r.kg, 0) / values.length : null;
	}
	const current = average(-6);
	const previous = average(-13);
	return { current, change: current !== null && previous !== null ? current - previous : null };
}

export function plates(total: number, bar: number) {
	let units = (total - bar) / 2.5;
	if (!Number.isInteger(units) || units < 0 || total > 1500 || bar <= 0) return null;
	const result: string[] = [];
	for (const plate of [25, 20, 15, 10, 5, 2.5, 1.25]) {
		const count = Math.floor(units / (plate / 1.25));
		if (count) result.push(count + ' × ' + plate);
		units %= plate / 1.25;
	}
	return result.join('  +  ') || 'Empty bar';
}
