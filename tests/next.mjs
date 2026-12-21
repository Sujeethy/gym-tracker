import { chromium, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
const browser = await chromium.launch(
	process.env.BROWSER_CHANNEL ? { channel: process.env.BROWSER_CHANNEL } : {}
);
const errors = [];
try {
	const url = process.env.TEST_URL || 'http://127.0.0.1:5173';
	if (!['127.0.0.1', 'localhost'].includes(new URL(url).hostname))
		throw Error('Isolated local build only');
	async function fresh() {
		const page = await browser.newPage({
			viewport: { width: 360, height: 815 },
			timezoneId: 'Asia/Kolkata',
		});
		page.on('pageerror', (e) => {
			errors.push(e.message);
			console.error(e.message);
		});
		page.on('dialog', (d) => d.accept());
		page.setDefaultTimeout(5000);
		await page.clock.setFixedTime(new Date('2026-12-14T07:30:00Z'));
		await page.goto(url);
		return page;
	}
	let page = await fresh();
	const click = (name) => page.getByRole('button', { name, exact: true }).first().click();
	const button = (name) => page.getByText(name, { exact: true }).first().click();
	const field = (name, v) => page.getByLabel(name, { exact: true }).first().fill(v);
	await click('Preview workout');
	await click('Add program & start');
	await expect(page.getByRole('button', { name: 'Show all', exact: true })).toBeVisible();
	await click('Tools +');
	await click('Session plan ↗');
	await click('Accept targets');
	await click('Gym tools');
	await click('Pause workout');
	await expect(page.getByText('Workout paused')).toBeVisible();
	await page.reload();
	await click('Resume training');
	await click('Tools +');
	await click('Gym tools');
	await click('Machine busy · move to end');
	await click('Undo');
	await click('Gym tools');
	await button('Shorten remaining work');
	await click('Use short plan');
	await click('Undo');
	await field('Weight in kg', '20.5');
	await click('Complete set');
	await expect(page.getByText('205 kg lifted')).toBeVisible();
	await click('Finish');
	await click('Save workout');
	await click('Continue');
	await click('Athlete');
	await click('Plan');
	await click('Progress balance');
	await click('Set coverage');
	await expect(page.getByText('1 Side delts').locator('..')).toContainText('0/9');
	await button('Frequency & volume · all muscles');
	await button('Program audit');
	await expect(page.getByText('Exercise lab')).toBeVisible();
	for (const w of [320, 360, 390, 1024]) {
		await page.setViewportSize({ width: w, height: 840 });
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(w);
	}
	await click('Rewards');
	await page.getByText(/Armory ·/).click();
	await page.getByText(/Season · Choose/).click();
	await click('Start season');
	await expect(page.getByText('Season · Wings')).toBeVisible();
	const dl = page.waitForEvent('download');
	await click('Download calendar wallpaper');
	expect((await dl).suggestedFilename()).toContain('2026');
	await click('Profile');
	await button('Simulate measurements & set milestones');
	await field('Shoulders', '115');
	await field('Waist', '80');
	await click('Save milestones');
	await expect(page.getByText('Milestones saved')).toBeVisible();
	const pw = 'temporary-test-only';
	await field('Photo passphrase', pw);
	await page.getByText('Encrypt new photo').click();
	await page.getByLabel('Add progress photo').setInputFiles('public/icons/icon-192.png');
	await expect(page.getByText('Photo saved')).toBeVisible();
	await click('Lock');
	await expect(page.getByAltText('After')).toHaveCount(0);
	await field('Photo passphrase', pw);
	await click('Unlock pose');
	await expect(page.getByAltText('After')).toBeVisible();
	await click('History & AI');
	await page
		.getByRole('button', { name: /Day 1 — Chest/ })
		.first()
		.click();
	await click('Move to recycle bin');
	await page.getByText(/Recovery · 1 in bin/).click();
	await page
		.locator('details')
		.filter({ has: page.locator('summary', { hasText: 'Recycle bin' }) })
		.last()
		.locator('summary')
		.nth(1)
		.click();
	await click('Restore version');
	await expect(page.getByText('Version restored')).toBeVisible();
	await click('Encrypted backup');
	await field('Passphrase', pw);
	await field('Confirm passphrase', pw);
	await page.getByText(/Full device transfer/).click();
	const download = page.waitForEvent('download');
	await click('Encrypt and download');
	const raw = readFileSync(await (await download).path());
	expect(raw.toString()).not.toContain('data:image');
	await page.close();
	page = await fresh();
	await click('History & AI');
	await page
		.locator('input[type=file]')
		.first()
		.setInputFiles({ name: 'export.json', mimeType: 'application/json', buffer: raw });
	await field('Passphrase', pw);
	await click('Unlock');
	await expect(page.getByText(/1 photos/)).toBeVisible();
	await click('Restore records');
	await expect(page.getByText(/Backup restored/)).toBeVisible();
	await click('Athlete');
	await click('Profile');
	await field('Photo passphrase', pw);
	await click('Unlock pose');
	await expect(page.getByAltText('After')).toBeVisible();
	await expect(page.getByText(/Goal · 1.44/)).toBeVisible();
	expect(errors).toEqual([]);
	console.log(
		'Plan, interruptions, reordering, archive, season, photo encryption and fresh-device restore passed'
	);
} finally {
	await browser.close();
}
