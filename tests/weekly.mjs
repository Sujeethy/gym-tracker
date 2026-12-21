import { chromium, expect } from '@playwright/test';
const url = process.env.TEST_URL || 'http://127.0.0.1:5173';
if (!['127.0.0.1', 'localhost'].includes(new URL(url).hostname)) throw Error('Local only');
const browser = await chromium.launch(
	process.env.BROWSER_CHANNEL ? { channel: process.env.BROWSER_CHANNEL } : {}
);
try {
	const ctx = await browser.newContext({
		viewport: { width: 360, height: 740 },
		timezoneId: 'Asia/Kolkata',
	});
	const page = await ctx.newPage();
	const click = (name) => page.getByRole('button', { name, exact: true }).first().click();
	page.setDefaultTimeout(8000);
	const time = Date.parse('2026-12-21T07:30:00Z');
	await page.clock.setFixedTime(new Date(time));
	await page.goto(url);
	await click('Meals');
	for (const [k, v] of Object.entries({
		name: 'Test meal',
		Calories: 275,
		Protein: 15,
		Carbs: 38,
		Fat: 7,
	}))
		await page.locator('input[name="' + k + '"]').fill(String(v));
	await click('Log meal');
	await expect(page.getByText('275 kcal', { exact: true })).toHaveCount(2);
	await click('Training');
	await page.locator('.weekly-entry').click();
	const lift = 'Seated Machine Chest Press';
	await page.getByLabel('Priority lift').selectOption({ label: lift });
	await click('Put first next time');
	await expect(page.locator('.weekly-entry')).toContainText(lift);
	await page.reload();
	await page.clock.setFixedTime(new Date(time + 60000));
	await click('Preview workout');
	await click('Add program & start');
	await expect(page.getByRole('heading', { name: lift, exact: true })).toBeVisible();
	const other = await page.context().newPage();
	other.setDefaultTimeout(6000);
	await other.goto(url);
	const second = (name) => other.getByRole('button', { name, exact: true }).first().click();
	await second('Tools +');
	await second('Organize');
	await second('Move down ' + lift);
	let conflict = false;
	other.on('dialog', async (d) => {
		conflict = d.message().includes('Workout changed');
		await d.accept();
	});
	await page.getByLabel('Weight in kg').first().fill('20');
	await click('Complete set');
	await expect(page.getByText('200 kg lifted')).toBeVisible();
	await expect(other.getByText('200 kg lifted')).toBeAttached();
	await second('Apply to session');
	await expect.poll(() => conflict).toBe(true);
	await other.close();
	await click('Mute rest chime');
	await click('Undo');
	await expect(page.getByText('0 kg lifted', { exact: true })).toBeVisible();
	await click('Complete set');
	await expect(page.getByText('200 kg lifted')).toBeVisible();
	await expect(page.getByLabel('Weight in kg').first()).toBeDisabled();
	await page.getByLabel('Weight in kg').nth(1).fill('23');
	await click('Dismiss rest timer');
	await page.reload();
	await expect(page.getByLabel('Weight in kg').nth(1)).toHaveValue('23');
	await click('Finish');
	await click('Save workout');
	await click('Continue');
	await expect(page.locator('.weekly-entry')).toContainText('Result ready');
	await page.locator('.weekly-entry').click();
	await expect(page.getByRole('dialog')).toContainText('20 kg × 10 reps');
	await click('Close result');
	await click('Meals');
	await expect(page.getByText('275 kcal', { exact: true })).toHaveCount(2);
	console.log('Quick log, weekly priority, timer edit and follow-up passed');
} finally {
	await browser.close();
}
