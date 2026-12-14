import { useState, type FormEvent } from 'react';
import { Database, Dumbbell, HardDrive, Loader2, LogIn, UserPlus } from 'lucide-react';
import { isConfiguredFromStorage, isSupabaseConfigured } from '../../lib/supabase';
import type { AuthState } from '../../hooks/useAuth';
import { SupabaseSetupModal } from './SupabaseSetupModal';

interface AuthGateProps {
	auth: AuthState;
}

export function AuthGate({ auth }: AuthGateProps) {
	const [mode, setMode] = useState<'signin' | 'signup'>('signin');
	const [email, setEmail] = useState('');
	const [password, setPassword] = useState('');
	const [submitting, setSubmitting] = useState(false);
	const [infoMsg, setInfoMsg] = useState<string | null>(null);
	const [showSetup, setShowSetup] = useState(false);

	async function handleSubmit(e: FormEvent) {
		e.preventDefault();
		if (!email.trim() || !password) return;
		setSubmitting(true);
		setInfoMsg(null);
		if (mode === 'signin') {
			await auth.signIn(email, password);
		} else {
			const res = await auth.signUp(email, password);
			if (res.ok && res.needsConfirmation) {
				setInfoMsg('Account created. Check your email to confirm, then sign in.');
				setMode('signin');
			}
		}
		setSubmitting(false);
	}

	return (
		<div className="min-h-dvh bg-zinc-950 text-zinc-50 flex flex-col justify-center px-5 py-8">
			<div className="mx-auto w-full max-w-sm space-y-6">
				<img src={import.meta.env.BASE_URL+"lift.jpg"} className="w-full h-36 object-cover rounded-2xl grayscale" alt=""/>
				<div className="flex flex-col items-center text-center space-y-2">
					<div className="w-14 h-14 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
						<Dumbbell className="w-7 h-7 text-emerald-400" />
					</div>
					<h1 className="text-2xl font-bold tracking-tight">IronLog</h1>
					<p className="text-sm text-zinc-400">
						Sign in to sync your training and lean-bulk check-ins.
					</p>
				</div>

				{isSupabaseConfigured ? (
					<form
						onSubmit={handleSubmit}
						className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 space-y-4"
					>
						<div className="flex rounded-xl bg-zinc-950 p-1 border border-zinc-800">
							<button
								type="button"
								onClick={() => setMode('signin')}
								className={`flex-1 py-2 text-sm font-medium rounded-lg transition ${
									mode === 'signin'
										? 'bg-zinc-800 text-zinc-50'
										: 'text-zinc-400 hover:text-zinc-200'
								}`}
							>
								Sign In
							</button>
							<button
								type="button"
								onClick={() => setMode('signup')}
								className={`flex-1 py-2 text-sm font-medium rounded-lg transition ${
									mode === 'signup'
										? 'bg-zinc-800 text-zinc-50'
										: 'text-zinc-400 hover:text-zinc-200'
								}`}
							>
								Create Account
							</button>
						</div>

						<div className="space-y-3">
							<div>
								<label className="block text-xs font-medium text-zinc-400 mb-1.5">
									Email
								</label>
								<input
									type="email"
									required
									autoComplete="email"
									value={email}
									onChange={(e) => setEmail(e.target.value)}
									placeholder="you@example.com"
									className="w-full h-12 px-3.5 rounded-xl bg-zinc-950 border border-zinc-800 text-zinc-50 placeholder:text-zinc-600 focus:outline-none focus:border-emerald-500"
								/>
							</div>
							<div>
								<label className="block text-xs font-medium text-zinc-400 mb-1.5">
									Password
								</label>
								<input
									type="password"
									required
									minLength={6}
									autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
									value={password}
									onChange={(e) => setPassword(e.target.value)}
									placeholder="••••••••"
									className="w-full h-12 px-3.5 rounded-xl bg-zinc-950 border border-zinc-800 text-zinc-50 placeholder:text-zinc-600 focus:outline-none focus:border-emerald-500"
								/>
							</div>
						</div>

						{auth.error && (
							<div className="rounded-xl bg-red-500/10 border border-red-500/30 px-3 py-2.5 text-xs text-red-300">
								{auth.error}
							</div>
						)}

						{infoMsg && (
							<div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-3 py-2.5 text-xs text-emerald-300">
								{infoMsg}
							</div>
						)}

						<button
							type="submit"
							disabled={submitting}
							className="w-full h-12 rounded-xl bg-emerald-500 hover:bg-emerald-400 active:scale-[0.99] text-zinc-950 font-semibold flex items-center justify-center gap-2 transition disabled:opacity-50"
						>
							{submitting ? (
								<Loader2 className="w-5 h-5 animate-spin" />
							) : mode === 'signin' ? (
								<>
									<LogIn className="w-4 h-4" />
									Sign In
								</>
							) : (
								<>
									<UserPlus className="w-4 h-4" />
									Create Account
								</>
							)}
						</button>

						{isConfiguredFromStorage && (
							<button
								type="button"
								onClick={() => setShowSetup(true)}
								className="w-full text-center text-xs text-zinc-400 hover:text-emerald-400"
							>
								Change Supabase Project Keys
							</button>
						)}
					</form>
				) : (
					<div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 space-y-3">
						<div className="space-y-1">
							<p className="text-sm font-semibold text-zinc-100">
								Want Cloud Sync Across Devices?
							</p>
							<p className="text-xs text-zinc-400">
								Paste your Supabase Project URL and Publishable Key right here, or
								start in offline local mode below. Your local logs migrate
								automatically when you sign in later.
							</p>
						</div>
						<button
							type="button"
							onClick={() => setShowSetup(true)}
							className="w-full h-11 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-sm font-semibold inline-flex items-center justify-center gap-2 transition"
						>
							<Database className="w-4 h-4" />
							Configure Supabase Keys
						</button>
					</div>
				)}

				<button
					type="button"
					onClick={() => void auth.enterLocalMode()}
					className="w-full h-12 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 text-sm font-medium flex items-center justify-center gap-2 transition"
				>
					<HardDrive className="w-4 h-4 text-zinc-400" />
					Continue Offline (Device Only)
				</button>
			</div>

			<SupabaseSetupModal open={showSetup} onClose={() => setShowSetup(false)} />
		</div>
	);
}
