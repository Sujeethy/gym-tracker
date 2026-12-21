import { chromium, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
const url = process.env.TEST_URL || 'http://127.0.0.1:5173';
if (!['127.0.0.1', 'localhost'].includes(new URL(url).hostname)) throw Error('Local tests only');
const b = await chromium.launch(
	process.env.BROWSER_CHANNEL ? { channel: process.env.BROWSER_CHANNEL } : {}
);
try {
	const page = await b.newPage({
		viewport: { width: 375, height: 810 },
		timezoneId: 'Asia/Kolkata',
	});
	const errors = [],
		commands = [];
	page.on('pageerror', (e) => errors.push(e.message));
	page.setDefaultTimeout(9000);
	await page.route('http://127.0.0.1:39476/rest', async (route) => {
		const headers = route.request().headers();
		commands.push(Number(headers['x-iron-due']));
		await route.fulfill({
			status: 204,
			headers: { 'Access-Control-Allow-Origin': new URL(url).origin },
		});
	});
	const click = (name) => page.getByRole('button', { name, exact: true }).first().click();
	await page.clock.setFixedTime(new Date('2026-12-21T07:30:00Z'));
	await page.goto(url + '#ironTimer=11111111-2222-3333-4444-555555555555');
	await expect(page.getByText('Android timer linked', { exact: false })).toBeVisible();
	await click('Preview workout');
	await click('Add program & start');
	await page.getByLabel('Weight in kg').first().fill('25');
	await click('Complete set');
	await expect.poll(() => commands.at(-1)).toBe(Date.parse('2026-12-21T07:32:30Z'));
	await click('30s');
	await expect.poll(() => commands.at(-1)).toBe(Date.parse('2026-12-21T07:33:00Z'));
	await click('Dismiss rest timer');
	await expect.poll(() => commands.at(-1)).toBe(0);
	await click('Prev −1 rep');
	await expect(page.getByLabel('Weight in kg').nth(1)).toHaveValue('25');
	await expect(page.locator('[id^=work-]').nth(1).locator('input[type=number]').nth(1)).toHaveValue(
		'9'
	);
	await click('Copy first');
	await expect(page.locator('[id^=work-]').nth(1).locator('input[type=number]').nth(1)).toHaveValue(
		'10'
	);
	await click('Switch variation · 2 left');
	await click('Next set only');
	await page.getByPlaceholder('Type any exercise...').fill('Alternate press');
	await click('Swap Today Only');
	await expect(page.getByRole('heading', { name: 'Alternate press' })).toBeVisible();
	await expect(page.getByLabel('Weight in kg')).toHaveCount(1);
	await page.clock.setFixedTime(new Date('2026-12-21T07:33:00Z'));
	await page.getByLabel('Weight in kg').first().fill('15');
	await click('Complete set');
	await expect(page.getByText('400 kg lifted')).toBeVisible();
	await expect(page.getByRole('heading', { name: 'Incline Smith Machine Press' })).toBeVisible();
	await click('Finish');
	await click('Save workout');
	await expect.poll(() => commands.at(-1)).toBe(-1);
	await click('Edit workout');
	await page.getByRole('dialog').getByLabel('kg', { exact: true }).first().fill('26');
	await click('+ Same lift');
	await click('Save changes · 3 sets');
	await expect(page.getByRole('dialog')).toHaveCount(0);
	await click('History & AI');
	await expect(page.locator('.log-grid')).toContainText('26 × 10');
	await expect(page.locator('.log-grid')).toContainText('Alternate press');
	await page.getByText('Export Excel · splits or logbook').click();
	await click('Current split only');
	for (const type of ['splits', 'logbook']) {
		const download = page.waitForEvent('download');
		await page.getByRole('button', { name: new RegExp('^Export ' + type + ' ·') }).click();
		const file = await download;
		await file.saveAs('node_modules/.cache/' + type + '.xlsx');
		expect(
			readFileSync(await file.path())
				.subarray(0, 2)
				.toString()
		).toBe('PK');
	}
	await expect(page.locator('.logbook')).toBeVisible();
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
	expect(errors).toEqual([]);
	console.log(
		'Timer bridge contract, copy adjustments, single variation, saved edits and both Excel downloads passed'
	);
} finally {
	await b.close();
}
