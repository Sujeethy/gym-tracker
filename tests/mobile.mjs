import { chromium, expect } from '@playwright/test';
const browser = await chromium.launch(
	process.env.BROWSER_CHANNEL ? { channel: process.env.BROWSER_CHANNEL } : {}
);
try {
	const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
	page.setDefaultTimeout(6500);
	page.on('pageerror', console.error);
	const click = (name) => page.getByRole('button', { name, exact: true }).first().click();
	await page.goto(process.env.TEST_URL || 'http://127.0.0.1:5173');
	await click('Log check-in');
	await page.getByLabel('Body weight (kg)').fill('72.35');
	await click('Save check-in');
	await expect(page.getByText('72.35 kg', { exact: true })).toBeVisible();
	await click('Preview workout');
	await click('Add program & start');
	await click('Increase weight');
	await expect(page.locator('input[type=number]').first()).toHaveValue('2.5');
	await click('Complete set');
	await expect(page.getByText('25 kg lifted')).toBeVisible();
	await page.reload();
	await expect(page.getByText('25 kg lifted')).toBeVisible();
	await click('Finish');
	await click('Save & Sync');
	await expect(page.getByText('1 / 5')).toBeVisible();
	await click('History & AI');
	const download = page.waitForEvent('download');
	await click('Download device backup (.json)');
	const { readFileSync } = await import('node:fs');
	const backup = JSON.parse(readFileSync(await (await download).path(), 'utf8'));
	expect(backup.sets).toHaveLength(1);
	expect(backup.sets[0].weight_kg).toBe(2.5);
	expect(backup.checkIns[0].kg).toBe(72.35);
	await click('Progress');
	await expect(page.getByText('Weights Progress')).toBeVisible();
	await click('Splits');
	await click('Training');
	await expect(page.getByText('1 / 5')).toBeVisible();
	for (const width of [360, 768, 1024, 1440]) {
		await page.setViewportSize({ width, height: 800 });
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
	}
	console.log('Workout, resume, check-in, backup and four viewport checks passed');
} finally {
	await browser.close();
}
