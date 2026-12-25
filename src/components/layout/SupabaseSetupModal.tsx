import { useState, type FormEvent } from 'react';
import { Database, KeyRound, Trash2, X } from 'lucide-react';
import {
	clearSupabaseConfig,
	getStoredSupabaseUrl,
	isConfiguredFromStorage,
	saveSupabaseConfig,
	validateSupabaseConfig,
} from '../../lib/supabase';

interface SupabaseSetupModalProps {
	open: boolean;
	onClose: () => void;
	onBeforeConnect?: () => Promise<void>;
}

export function SupabaseSetupModal({
	open,
	onClose,
	onBeforeConnect,
}: SupabaseSetupModalProps) {
	const [url, setUrl] = useState(() => getStoredSupabaseUrl());
	const [key, setKey] = useState('');
	const [error, setError] = useState<string | null>(null);
	const [saving, setSaving] = useState(false);

	if (!open) return null;

	async function handleSave(e: FormEvent) {
		e.preventDefault();
		const res = validateSupabaseConfig(url, key);
		if (!res.ok) {
			setError(res.error);
			return;
		}
		setError(null);
		setSaving(true);
		saveSupabaseConfig(res.url, res.key);
		if (onBeforeConnect) {
			await onBeforeConnect();
		}
		window.location.reload();
	}

	async function handleReset() {
		clearSupabaseConfig();
		if (onBeforeConnect) {
			await onBeforeConnect();
		}
		window.location.reload();
	}

	return (
		<div
			className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
			role="dialog"
			aria-modal="true"
		>
			<div className="w-full max-w-lg bg-zinc-900 border-t sm:border border-zinc-800 rounded-t-3xl sm:rounded-2xl max-h-[92dvh] overflow-y-auto p-5 space-y-4 pb-safe">
				<div className="flex items-start justify-between gap-2">
					<div>
						<div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
							<Database className="w-3.5 h-3.5" />
							Cloud Sync Setup
						</div>
						<h2 className="text-lg font-bold mt-0.5">Connect Supabase</h2>
					</div>
					<button
						type="button"
						data-modal-close="true"
						onClick={onClose}
						className="w-10 h-10 rounded-full bg-zinc-800 flex items-center justify-center text-zinc-300"
						aria-label="Close Supabase setup"
					>
						<X className="w-5 h-5" />
					</button>
				</div>

				<div className="rounded-xl bg-zinc-950 border border-zinc-800 p-3 text-xs text-zinc-400 space-y-1.5">
					<p className="font-semibold text-zinc-200">Quick 3-step setup:</p>
					<ol className="list-decimal list-inside space-y-1">
						<li>
							Run <code className="text-emerald-300">supabase/schema.sql</code> for a new project, then run <code>supabase/upgrade.sql</code> in
							your Supabase SQL Editor.
						</li>
						<li>
							Copy <span className="text-zinc-200">Project URL</span> from{' '}
							<span className="text-zinc-200">Project Settings → Data API</span>.
						</li>
						<li>
							Copy <span className="text-zinc-200">Publishable key</span> (
							<code className="text-zinc-300">sb_publishable_...</code>) from{' '}
							<span className="text-zinc-200">API Keys</span>.
						</li>
					</ol>
				</div>

				<form onSubmit={handleSave} className="space-y-3.5">
					<div>
						<label className="block text-xs font-medium text-zinc-400 mb-1.5">
							Supabase Project URL
						</label>
						<input
							type="url"
							required
							value={url}
							onChange={(e) => setUrl(e.target.value)}
							placeholder="https://abcdefghijk.supabase.co"
							className="w-full h-11 px-3.5 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-zinc-50 placeholder:text-zinc-600 focus:outline-none focus:border-emerald-500"
						/>
					</div>

					<div>
						<label className="block text-xs font-medium text-zinc-400 mb-1.5">
							Publishable Key (never secret key)
						</label>
						<input
							type="text"
							required
							value={key}
							onChange={(e) => setKey(e.target.value)}
							placeholder="sb_publishable_..."
							className="w-full h-11 px-3.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs font-mono text-zinc-50 placeholder:text-zinc-600 focus:outline-none focus:border-emerald-500"
						/>
					</div>

					{error && (
						<div className="rounded-xl bg-red-500/10 border border-red-500/30 px-3 py-2.5 text-xs text-red-300">
							{error}
						</div>
					)}

					<button
						type="submit"
						disabled={saving}
						className="w-full h-12 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold text-sm inline-flex items-center justify-center gap-2 disabled:opacity-50"
					>
						<KeyRound className="w-4 h-4" />
						{saving ? 'Connecting…' : 'Save & Connect'}
					</button>
				</form>

				{isConfiguredFromStorage && (
					<button
						type="button"
						onClick={() => void handleReset()}
						className="w-full h-10 rounded-xl bg-zinc-950 hover:bg-red-950/40 border border-zinc-800 text-xs font-medium text-red-300 inline-flex items-center justify-center gap-1.5"
					>
						<Trash2 className="w-3.5 h-3.5" />
						Clear Saved Supabase Keys
					</button>
				)}
			</div>
		</div>
	);
}
