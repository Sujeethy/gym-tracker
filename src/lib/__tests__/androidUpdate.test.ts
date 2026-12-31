vi.mock('../nativeTimer', () => ({
	ANDROID_APK_URL:
		'https://github.com/Sujeethy/gym-tracker/releases/download/android-app/IronLog.apk',
	IronLogTimer: { installedBuild: vi.fn() },
}));
vi.mock('@capacitor/core', () => ({ CapacitorHttp: { get: vi.fn() } }));
import { beforeEach, expect, it, vi } from 'vitest';
import { CapacitorHttp } from '@capacitor/core';
import { ANDROID_APK_URL, IronLogTimer } from '../nativeTimer';
import { checkAndroidUpdate, releaseCode, remindLater } from '../androidUpdate';

const release = {
	tag_name: 'android-app',
	name: 'IronLog Android · Build 20',
	draft: false,
	prerelease: false,
	assets: [
		{ name: 'IronLog.apk', state: 'uploaded', size: 2300, browser_download_url: ANDROID_APK_URL },
	],
};
beforeEach(() => {
	const items = new Map<string, string>();
	vi.stubGlobal('localStorage', {
		getItem: (key: string) => items.get(key),
		setItem: (key: string, value: string) => items.set(key, value),
	});
	vi.restoreAllMocks();
	vi.spyOn(IronLogTimer, 'installedBuild').mockResolvedValue({ code: 19 });
	vi.spyOn(CapacitorHttp, 'get').mockResolvedValue({
		status: 200,
		data: release,
		headers: {},
		url: '',
	});
});
it('only offers the fixed release asset for a newer build', async () => {
	expect(releaseCode(release)).toBe(20);
	for (const invalid of [
		{ draft: true },
		{ prerelease: true },
		{ tag_name: 'other' },
		{ name: 'old release' },
		{ assets: [] },
		{ assets: [{ ...release.assets[0], browser_download_url: 'https://example.org/fake.apk' }] },
	])
		expect(() => releaseCode({ ...release, ...invalid })).toThrow();
	expect((await checkAndroidUpdate()).show).toBe(true);
	for (const code of [20, 21]) {
		vi.mocked(IronLogTimer.installedBuild).mockResolvedValue({ code });
		expect((await checkAndroidUpdate()).show).toBe(false);
	}
});
it('honors Later and allows a manual recheck', async () => {
	await checkAndroidUpdate();
	remindLater(20);
	expect((await checkAndroidUpdate()).show).toBe(false);
	expect(CapacitorHttp.get).toHaveBeenCalledTimes(2);
	expect((await checkAndroidUpdate(true)).show).toBe(true);
	expect(CapacitorHttp.get).toHaveBeenCalledTimes(3);
	vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 86400001);
	expect((await checkAndroidUpdate()).show).toBe(true);
});
it('does not offer a download after a failed lookup', async () => {
	vi.mocked(CapacitorHttp.get).mockRejectedValue(new Error('offline'));
	await expect(checkAndroidUpdate()).rejects.toThrow('offline');
});

it('detects a release even just after checking the current build', async () => {
	vi.mocked(IronLogTimer.installedBuild).mockResolvedValue({ code: 20 });
	expect((await checkAndroidUpdate()).show).toBe(false);
	vi.mocked(CapacitorHttp.get).mockResolvedValueOnce({
		status: 200,
		headers: {},
		url: '',
		data: JSON.stringify({ ...release, name: 'IronLog Android · Build 21' }),
	});
	expect(await checkAndroidUpdate()).toEqual({ installed: 20, latest: 21, show: true });
});
it('does not let Later hide a different release', async () => {
	remindLater(19);
	expect((await checkAndroidUpdate()).show).toBe(true);
});
