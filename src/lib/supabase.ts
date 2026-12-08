import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const LS_SUPABASE_URL = 'ironlog_supabase_url';
const LS_SUPABASE_KEY = 'ironlog_supabase_key';

function getStoredValue(key: string): string {
	if (typeof window === 'undefined') return '';
	try {
		return window.localStorage.getItem(key)?.trim() ?? '';
	} catch {
		return '';
	}
}

const envUrl = import.meta.env.VITE_SUPABASE_URL?.trim() ?? '';
const envKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ?? '';

const hasEnvConfig =
	envUrl.length > 0 &&
	envKey.length > 0 &&
	!envUrl.includes('your-project-ref') &&
	!envKey.includes('your_key_here');

const storedUrl = getStoredValue(LS_SUPABASE_URL);
const storedKey = getStoredValue(LS_SUPABASE_KEY);

const supabaseUrl = hasEnvConfig ? envUrl : storedUrl;
const supabasePublishableKey = hasEnvConfig ? envKey : storedKey;

export const isConfiguredFromStorage = !hasEnvConfig && Boolean(storedUrl && storedKey);

export const isSupabaseConfigured =
	supabaseUrl.length > 0 &&
	supabasePublishableKey.length > 0 &&
	!supabaseUrl.includes('your-project-ref') &&
	!supabasePublishableKey.includes('your_key_here');

export const supabase: SupabaseClient | null = isSupabaseConfigured
	? createClient(supabaseUrl, supabasePublishableKey, {
			auth: {
				persistSession: true,
				autoRefreshToken: true,
				detectSessionInUrl: true,
			},
		})
	: null;

export function getStoredSupabaseUrl(): string {
	return storedUrl || (hasEnvConfig ? envUrl : '');
}

export function validateSupabaseConfig(
	rawUrl: string,
	rawKey: string
): { ok: true; url: string; key: string } | { ok: false; error: string } {
	const url = rawUrl.trim().replace(/\/+$/, '');
	const key = rawKey.trim();

	if (!url) {
		return { ok: false, error: 'Supabase Project URL is required.' };
	}

	let parsedUrl: URL;
	try {
		parsedUrl = new URL(url);
	} catch {
		return { ok: false, error: 'Project URL must be a valid https:// URL.' };
	}

	if (parsedUrl.protocol !== 'https:') {
		return { ok: false, error: 'Project URL must start with https://.' };
	}

	if (!key) {
		return { ok: false, error: 'Supabase Publishable Key is required.' };
	}

	const lowerKey = key.toLowerCase();
	if (lowerKey.startsWith('sb_secret_') || lowerKey.includes('service_role')) {
		return {
			ok: false,
			error:
				'Never enter a secret / service_role key here. Use the Publishable key (sb_publishable_...) or anon key.',
		};
	}

	return { ok: true, url, key };
}

export function saveSupabaseConfig(url: string, key: string): void {
	if (typeof window === 'undefined') return;
	window.localStorage.setItem(LS_SUPABASE_URL, url.trim().replace(/\/+$/, ''));
	window.localStorage.setItem(LS_SUPABASE_KEY, key.trim());
}

export function clearSupabaseConfig(): void {
	if (typeof window === 'undefined') return;
	window.localStorage.removeItem(LS_SUPABASE_URL);
	window.localStorage.removeItem(LS_SUPABASE_KEY);
}
