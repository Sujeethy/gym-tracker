import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

export const ANDROID_APK_URL =
	'https://github.com/Sujeethy/gym-tracker/releases/download/android-app/IronLog.apk';

export interface NativeTimerStatus {
	notifications: boolean;
	readyChannel: boolean;
	exactAlarms: boolean;
	overlay: boolean;
	running: boolean;
}

export interface NativeSyncResult {
	armed: boolean;
	overlayShown: boolean;
}

export interface NativeTimerActionEvent {
	action: 'add30' | 'skip';
	due: number;
}

export interface IronLogTimerPlugin {
	installedBuild(): Promise<{code:number}>;
	openUpdate(): Promise<void>;
	getStatus(): Promise<NativeTimerStatus>;
	requestNotifications(): Promise<NativeTimerStatus>;
	openReadyChannelSettings(): Promise<NativeTimerStatus>;
	openExactAlarmSettings(): Promise<NativeTimerStatus>;
	openOverlaySettings(): Promise<NativeTimerStatus>;
	syncTimer(options: {
		due: number;
		muted: boolean;
		label: string;
		showOverlay: boolean;
	}): Promise<NativeSyncResult>;
	testTimer(options?: { seconds?: number }): Promise<NativeSyncResult>;
	stopTimer(): Promise<{ stopped: boolean }>;
	shareFile(options: { filename: string; mimeType: string; base64: string }): Promise<void>;
	setThemeColor(options: { hex: string }): Promise<void>;
	minimizeApp(): Promise<void>;
	addListener(
		eventName: 'timerAction',
		listenerFunc: (event: NativeTimerActionEvent) => void
	): Promise<PluginListenerHandle>;
}

export const IronLogTimer = registerPlugin<IronLogTimerPlugin>('IronLogTimer');

export function isNativeAndroid(): boolean {
	return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

function blobToBase64(blob: Blob): Promise<string> {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onerror = () => reject(reader.error ?? new Error('Failed to read export file'));
		reader.onload = () => {
			const dataUrl = String(reader.result ?? '');
			const comma = dataUrl.indexOf(',');
			resolve(comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl);
		};
		reader.readAsDataURL(blob);
	});
}

export async function shareNativeFile(
	blob: Blob,
	filename: string,
	mimeType = blob.type || 'application/octet-stream'
): Promise<void> {
	const base64 = await blobToBase64(blob);
	await IronLogTimer.shareFile({ filename, mimeType, base64 });
}
