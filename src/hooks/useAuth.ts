import { useCallback, useEffect, useState } from 'react';
import { clearMeta, getMeta, LOCAL_USER_ID, setMeta } from '../lib/db';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { migrateLocalDataToUser } from '../lib/sync';

export interface AuthState {
	loading: boolean;
	userId: string | null;
	email: string | null;
	isLocalOnly: boolean;
	error: string | null;
	signIn: (email: string, password: string) => Promise<boolean>;
	signUp: (email: string, password: string) => Promise<{ ok: boolean; needsConfirmation?: boolean }>;
	signOut: () => Promise<void>;
	enterLocalMode: () => Promise<void>;
	exitLocalMode: () => Promise<void>;
}

const META_USER_ID = 'cachedUserId';
const META_EMAIL = 'cachedEmail';
const META_LOCAL_MODE = 'localOnlyMode';

export function useAuth(): AuthState {
	const [loading, setLoading] = useState(true);
	const [userId, setUserId] = useState<string | null>(null);
	const [email, setEmail] = useState<string | null>(null);
	const [isLocalOnly, setIsLocalOnly] = useState(false);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		let cancelled = false;

		async function init() {
			const [cachedUid, cachedEmail, localFlag] = await Promise.all([
				getMeta(META_USER_ID),
				getMeta(META_EMAIL),
				getMeta(META_LOCAL_MODE),
			]);

			if (localFlag === 'true' || !isSupabaseConfigured || !supabase) {
				if (!cancelled && (localFlag === 'true' || (!supabase && !cachedUid))) {
					setUserId(cachedUid ?? LOCAL_USER_ID);
					setEmail(cachedEmail ?? 'Offline Local');
					setIsLocalOnly(true);
					setLoading(false);
					return;
				}
			}

			// Immediately hydrate from cached userId when offline so the app opens with zero delay
			if (!navigator.onLine && cachedUid) {
				if (!cancelled) {
					setUserId(cachedUid);
					setEmail(cachedEmail);
					setIsLocalOnly(false);
					setLoading(false);
				}
				return;
			}

			if (!supabase) {
				if (!cancelled) {
					setLoading(false);
				}
				return;
			}

			try {
				const { data } = await supabase.auth.getSession();
				const session = data.session;
				if (session?.user) {
					await Promise.all([
						setMeta(META_USER_ID, session.user.id),
						setMeta(META_EMAIL, session.user.email ?? ''),
					]);
					if (!cancelled) {
						setUserId(session.user.id);
						setEmail(session.user.email ?? null);
						setIsLocalOnly(false);
					}
				} else if (cachedUid && !navigator.onLine) {
					if (!cancelled) {
						setUserId(cachedUid);
						setEmail(cachedEmail);
					}
				}
			} catch {
				if (cachedUid && !cancelled) {
					setUserId(cachedUid);
					setEmail(cachedEmail);
				}
			} finally {
				if (!cancelled) setLoading(false);
			}
		}

		void init();

		if (!supabase) return () => { cancelled = true; };

		const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
			if (session?.user) {
				void setMeta(META_USER_ID, session.user.id);
				void setMeta(META_EMAIL, session.user.email ?? '');
				void clearMeta(META_LOCAL_MODE);
				setUserId(session.user.id);
				setEmail(session.user.email ?? null);
				setIsLocalOnly(false);
			}
		});

		return () => {
			cancelled = true;
			listener.subscription.unsubscribe();
		};
	}, []);

	const signIn = useCallback(async (rawEmail: string, password: string): Promise<boolean> => {
		if (!supabase) {
			setError('Supabase environment variables are not configured.');
			return false;
		}
		setError(null);
		const { data, error: authErr } = await supabase.auth.signInWithPassword({
			email: rawEmail.trim(),
			password,
		});
		if (authErr || !data.user) {
			setError(authErr?.message ?? 'Sign-in failed');
			return false;
		}
		await migrateLocalDataToUser(data.user.id);
		await Promise.all([
			setMeta(META_USER_ID, data.user.id),
			setMeta(META_EMAIL, data.user.email ?? rawEmail.trim()),
			clearMeta(META_LOCAL_MODE),
		]);
		setUserId(data.user.id);
		setEmail(data.user.email ?? rawEmail.trim());
		setIsLocalOnly(false);
		return true;
	}, []);

	const signUp = useCallback(
		async (
			rawEmail: string,
			password: string
		): Promise<{ ok: boolean; needsConfirmation?: boolean }> => {
			if (!supabase) {
				setError('Supabase environment variables are not configured.');
				return { ok: false };
			}
			setError(null);
			const { data, error: authErr } = await supabase.auth.signUp({
				email: rawEmail.trim(),
				password,
			});
			if (authErr) {
				setError(authErr.message);
				return { ok: false };
			}
			if (data.session?.user) {
				await migrateLocalDataToUser(data.session.user.id);
				await Promise.all([
					setMeta(META_USER_ID, data.session.user.id),
					setMeta(META_EMAIL, data.session.user.email ?? rawEmail.trim()),
					clearMeta(META_LOCAL_MODE),
				]);
				setUserId(data.session.user.id);
				setEmail(data.session.user.email ?? rawEmail.trim());
				setIsLocalOnly(false);
				return { ok: true, needsConfirmation: false };
			}
			return { ok: true, needsConfirmation: true };
		},
		[]
	);

	const enterLocalMode = useCallback(async () => {
		setError(null);
		await Promise.all([
			setMeta(META_LOCAL_MODE, 'true'),
			setMeta(META_USER_ID, LOCAL_USER_ID),
			setMeta(META_EMAIL, 'Offline Local'),
		]);
		setUserId(LOCAL_USER_ID);
		setEmail('Offline Local');
		setIsLocalOnly(true);
	}, []);

	const exitLocalMode = useCallback(async () => {
		await clearMeta(META_LOCAL_MODE);
		setIsLocalOnly(false);
		setUserId(null);
		setEmail(null);
	}, []);

	const signOut = useCallback(async () => {
		setError(null);
		if (supabase && !isLocalOnly) {
			try {
				await supabase.auth.signOut();
			} catch {
				// allow offline sign out
			}
		}
		await Promise.all([
			clearMeta(META_USER_ID),
			clearMeta(META_EMAIL),
			clearMeta(META_LOCAL_MODE),
		]);
		setUserId(null);
		setEmail(null);
		setIsLocalOnly(false);
	}, [isLocalOnly]);

	return {
		loading,
		userId,
		email,
		isLocalOnly,
		error,
		signIn,
		signUp,
		signOut,
		enterLocalMode,
		exitLocalMode,
	};
}
