import { chromium, expect } from '@playwright/test';
const browser = await chromium.launch(
	process.env.BROWSER_CHANNEL ? { channel: process.env.BROWSER_CHANNEL } : {}
);
try {
	const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
	page.setDefaultTimeout(6500);
	page.on('pageerror', console.error);
	const click = (name) => page.getByRole('button', { name, exact: true }).first().click();
	await page.clock.setFixedTime(new Date(2026, 11, 14, 12));
	await page.goto(process.env.TEST_URL || 'http://127.0.0.1:5173');
	await expect(page.locator('.hero h2')).toContainText('Chest');
	await click('Targets');
	await page.getByLabel('Protein (g)').fill('135');
	await click('Save targets');
	await click('Log check-in');
	await page.getByLabel('Protein (g)').fill('120');
	await page.getByLabel('Body weight (kg)').fill('72.35');
	await click('Save check-in');
	await expect(page.getByText('72.35 kg', { exact: true }).first()).toBeVisible();
	await click('Preview workout');
	await click('Add program & start');
	await expect(page.getByRole('button', { name: 'Show all', exact: true })).toBeVisible();
	const jumps = page.locator('.segments button');
	await expect(jumps.nth(4)).toBeVisible();
	await jumps.nth(4).click();
	await expect(jumps.nth(4)).toHaveAttribute('aria-pressed', 'true');
	await jumps.first().click();
	await click('Next');
	await click('Previous');
	await page.getByLabel('Weight increment').selectOption('1.25');
	await click('Increase weight');
	await expect(page.locator('input[type=number]').first()).toHaveValue('1.25');
	await click('Increase weight');
	await expect(page.locator('input[type=number]').first()).toHaveValue('2.5');
	await click('Complete set');
	await expect(page.getByText('25 kg lifted')).toBeVisible();
	await expect(jumps.first()).toHaveAttribute('data-state', 'started');
	await expect(page.locator('select[aria-label="Exercise"] option').first()).toContainText('1/3');
	await click('Copy last completed set to next');
	await expect(page.getByLabel('Weight in kg').nth(1)).toHaveValue('2.5');
	await click('Swap');
	await page.getByPlaceholder('Type any exercise...').fill('Alternate press');
	await click('Swap Today Only');
	await expect(page.getByRole('heading', { name: 'Alternate press' })).toBeVisible();
	await expect(jumps.first()).toHaveAttribute('data-state', 'done');
	await page.reload();
	await expect(page.getByText('25 kg lifted')).toBeVisible();
	await click('Finish');
	await click('Save workout');
	await click('Continue');
	await expect(page.getByText('1 / 5')).toBeVisible();
	await expect(page.locator('.hero h2')).toContainText('Chest');
	await expect(page.getByText('120 / 135 g')).toBeVisible();
	await click('View 2026-12-14');
	await click('Edit weekly schedule');
	await page.getByLabel('Wednesday').selectOption('rest');
	await click('Save schedule');
	await click('2026-12-15');
	await page.getByLabel('Change this date only').selectOption('rest');
	await expect(page.getByText('Plan · Rest day')).toBeVisible();
	await click('Close');
	await click('History & AI');
	const download = page.waitForEvent('download');
	await click('Download device backup (.json)');
	const { readFileSync } = await import('node:fs');
	const backup = JSON.parse(readFileSync(await (await download).path(), 'utf8'));
	expect(backup.sets).toHaveLength(1);
	expect(backup.sets[0].weight_kg).toBe(2.5);
	expect(backup.sets[0].exercise_name).toBe('Incline Smith Machine Press');
	expect(backup.checkIns[0].kg).toBe(72.35);
	const restore = async (p) => {
		await p
			.locator('input[type=file]')
			.first()
			.setInputFiles({
				name: 'backup.json',
				mimeType: 'application/json',
				buffer: Buffer.from(JSON.stringify(backup)),
			});
		await p.getByRole('button', { name: 'Restore records' }).click();
	};
	await restore(page);
	await expect(page.getByText(/Restore stopped/)).toBeVisible();
	const fresh = await browser.newPage({ viewport: { width: 360, height: 780 } });
	await fresh.clock.setFixedTime(new Date(2026, 11, 14, 12));
	await fresh.goto(page.url());
	await fresh.getByRole('button', { name: 'History & AI' }).click();
	await restore(fresh);
	await expect(fresh.getByText(/Backup restored/)).toBeVisible();
	await fresh.getByRole('button', { name: 'Training', exact: true }).click();
	await expect(fresh.getByText('1 / 5')).toBeVisible();
	await expect(fresh.getByText('120 / 135 g')).toBeVisible();
	await fresh.clock.setFixedTime(new Date(2026, 11, 15, 12));
	await fresh.reload();
	await expect(fresh.locator('.hero h2')).toHaveText('Rest day');
	await fresh.close();
	await click('Progress');
	await expect(page.getByText('Weights Progress')).toBeVisible();
	await click('Reps');
	await expect(page.getByText('10 reps', { exact: true })).toBeVisible();
	await click('Splits');
	await click('Training');
	await expect(page.getByText('1 / 5')).toBeVisible();
	for (const width of [360, 768, 1024, 1440]) {
		await page.setViewportSize({ width, height: 800 });
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
	}
	const partial = await browser.newPage({ viewport: { width: 360, height: 740 } });
	await partial.clock.setFixedTime(new Date(2026, 11, 14, 12));
	await partial.goto(process.env.TEST_URL || 'http://127.0.0.1:5173');
	const tap = (name) =>
		partial.getByRole('button', { name, exact: true }).first().click({ timeout: 8000 });
	await tap('Preview workout');
	await tap('Add program & start');
	await tap('Complete set');
	await tap('60s');
	await partial.clock.setFixedTime(new Date(2026, 11, 14, 12, 1, 5));
	await tap('Rest complete · Start next set');
	await tap('Complete set');
	await expect(partial.locator('.segments button').first()).toHaveAttribute(
		'data-state',
		'started'
	);
	await tap('Finish');
	await tap('Save workout');
	await expect(partial.getByRole('button', { name: 'Continue', exact: true })).toBeVisible();
	const logged = await partial.evaluate(async () => {
		const { db } = await import('/src/lib/db.ts');
		return db.workoutSets.toArray();
	});
	expect(logged).toHaveLength(2);
	expect(logged.find((s) => s.set_number === 2).actual_rest_sec).toBe(65);
	await partial.close();
	console.log('Workout, resume, check-in, backup and four viewport checks passed');
} finally {
	await browser.close();
}
