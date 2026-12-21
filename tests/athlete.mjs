import { chromium, expect } from '@playwright/test';
const browser = await chromium.launch(
	process.env.BROWSER_CHANNEL ? { channel: process.env.BROWSER_CHANNEL } : {}
);
const errors = [];
try {
	const page = await browser.newPage({ viewport: { width: 375, height: 810 } });
	page.setDefaultTimeout(4200);
	page.on('pageerror', (e) => {
		console.error(e);
		errors.push(e.message);
	});
	const click = (name) => page.getByRole('button', { name, exact: true }).first().click();
	const input = (name, text) => page.getByLabel(name, { exact: true }).first().fill(text);
	await page.clock.setFixedTime(new Date(2026, 11, 7, 12));
	await page.goto(process.env.TEST_URL || 'http://127.0.0.1:5173');
	await click('Preview workout');
	await click('Add program & start');
	await expect(page.getByRole('button', { name: 'Show all', exact: true })).toBeVisible();
	await click('Equipment');
	await input('Increment (kg)', '1.25');
	await click('Save equipment');
	await expect(page.getByRole('dialog')).toHaveCount(0);
	await input('Weight in kg', '20');
	await click('Complete set');
	await expect(page.getByText('200 kg lifted')).toBeVisible();
	await click('Finish');
	await click('Save workout');
	await click('Continue');
	await page.clock.setFixedTime(new Date(2026, 11, 14, 12));
	await page.reload();
	await click('Last time & short sessions');
	await click('30 min');
	await page.getByRole('dialog').getByRole('button', { name: 'Start workout' }).click();
	await expect(page.getByRole('button', { name: 'Show all', exact: true })).toBeVisible();
	await click('Increase weight');
	await expect(page.getByLabel('Weight in kg').first()).toHaveValue('21.25');
	await click('Complete set');
	await expect(page.locator('.win-toast')).toContainText('Weight PR');
	await click('Undo');
	await expect(page.getByText('0 kg lifted', { exact: true })).toBeVisible();
	await click('Complete set');
	await click('Finish');
	await click('Save workout');
	await expect(page.locator('.recap')).toContainText('+150 XP');
	await click('Continue');
	await click('Athlete');
	await click('Upper chest');
	await expect(page.locator('.inset').first()).toContainText('Improving');
	await expect(page.locator('.lift-line').first()).toContainText('6.3% load');
	await click('Rewards');
	await expect(page.getByText('Record archive · 1')).toBeVisible();
	await click('Profile');
	await input('Height (cm)', '175');
	await click('Save preferences');
	await input('Shoulders (cm)', '116');
	await input('Waist (cm)', '80');
	await click('Save entry');
	await expect(page.getByText(/Shoulder \/ waist 1.45/)).toBeVisible();
	await click('History & AI');
	await click('Encrypted backup');
	await input('Passphrase', 'twelve-test-characters');
	await input('Confirm passphrase', 'twelve-test-characters');
	const downloading = page.waitForEvent('download');
	await click('Encrypt and download');
	const { readFileSync } = await import('node:fs');
	const raw = readFileSync(await (await downloading).path());
	expect(raw.toString()).not.toContain('Incline Smith');
	await page
		.locator('input[type=file]')
		.first()
		.setInputFiles({ name: 'vault.json', mimeType: 'application/json', buffer: raw });
	await input('Passphrase', 'twelve-test-characters');
	await click('Unlock');
	await click('Preview merge');
	await expect(page.getByText(/Add 0 workouts/)).toBeVisible();
	await click('Close');
	await page
		.getByRole('button', { name: /Day 1 — Chest/ })
		.first()
		.click();
	await click('Correct sets & view changes');
	await input('kg', '20');
	await click('Preview');
	await expect(page.getByText(/After correction/)).toContainText('0 records');
	await click('Confirm correction');
	await expect(page.getByText('Correction saved')).toBeVisible();
	await page.getByText(/Change history/).click();
	await click('Undo latest change');
	await click('Close');
	await click('Athlete');
	await click('Rewards');
	await expect(page.getByText('Record archive · 1')).toBeVisible();
	for (const tab of ['Muscles', 'Rewards', 'Insights', 'Profile']) {
		await click(tab);
		for (const width of [360, 390, 1024]) {
			await page.setViewportSize({ width, height: 820 });
			expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
		}
	}
	expect(errors).toHaveLength(0);
	console.log(
		'Two weeks, personal record, undo, muscle comparison, profile, corrections and layout passed'
	);
} finally {
	await browser.close();
}
