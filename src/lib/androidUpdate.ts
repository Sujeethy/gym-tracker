import { CapacitorHttp } from '@capacitor/core';
import { ANDROID_APK_URL, IronLogTimer } from './nativeTimer';

export const releaseApi =
	'https://api.github.com/repos/Sujeethy/gym-tracker/releases/tags/android-app';
const cacheKey = 'ironlog:android-release-v1';
const laterKey = 'ironlog:update-later';
const hour = 3600000;

export function releaseCode(data: unknown) {
	const release = data as {
		tag_name?: string;
		name?: string;
		draft?: boolean;
		prerelease?: boolean;
		assets?: { name: string; state: string; browser_download_url: string; size: number }[];
	};
	const code = Number(/^IronLog Android · Build ([0-9]+)$/.exec(release?.name ?? '')?.[1]);
	if (
		release?.tag_name !== 'android-app' ||
		release.draft ||
		release.prerelease ||
		!Number.isSafeInteger(code) ||
		code < 1 ||
		!Array.isArray(release.assets) ||
		!release.assets.some(
			(a) =>
				a?.name === 'IronLog.apk' &&
				a.state === 'uploaded' &&
				a.size > 0 &&
				a.browser_download_url === ANDROID_APK_URL
		)
	)
		throw Error('No verified release metadata');
	return code;
}

export function remindLater(code: number) {
	localStorage.setItem(laterKey, JSON.stringify({ code, until: Date.now() + 24 * hour }));
}
function read(key: string) {
	try {
		return JSON.parse(localStorage.getItem(key) ?? 'null') as {
			code: number;
			until: number;
		} | null;
	} catch {
		return null;
	}
}
export async function checkAndroidUpdate(manual = false) {
	const { code: installed } = await IronLogTimer.installedBuild();
	if (!Number.isSafeInteger(installed) || installed < 1) throw Error('Invalid installed build');
	const cache = read(cacheKey);
	let latest: number;
	if (!manual && cache && cache.until > Date.now() && Number.isSafeInteger(cache.code)) {
		latest = cache.code;
	} else {
		const response = await CapacitorHttp.get({
			url: releaseApi,
			headers: { Accept: 'application/vnd.github+json' },
			connectTimeout: 6000,
			readTimeout: 6000,
			responseType: 'json',
		});
		if (response.status !== 200) throw Error('Release unavailable');
		latest = releaseCode(response.data);
		localStorage.setItem(cacheKey, JSON.stringify({ code: latest, until: Date.now() + 6 * hour }));
	}
	const snooze = read(laterKey);
	return {
		installed,
		latest,
		show: latest > installed && (manual || !(snooze?.code === latest && snooze.until > Date.now())),
	};
}
