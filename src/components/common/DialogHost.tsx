import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Info, MessageSquareText, X } from 'lucide-react';

type DialogRequest =
	| {
			id: number;
			kind: 'confirm';
			title: string;
			description: string;
			confirmLabel: string;
			cancelLabel: string;
			destructive: boolean;
			resolve: (value: boolean) => void;
	  }
	| {
			id: number;
			kind: 'alert';
			title: string;
			description: string;
			okLabel: string;
			resolve: () => void;
	  }
	| {
			id: number;
			kind: 'prompt';
			title: string;
			description?: string;
			defaultValue: string;
			placeholder?: string;
			confirmLabel: string;
			cancelLabel: string;
			resolve: (value: string | null) => void;
	  };

let nextId = 1;
const queue: DialogRequest[] = [];
const listeners = new Set<() => void>();

function notifyListeners() {
	for (const listener of listeners) listener();
}

export function appConfirm(options: {
	title: string;
	description: string;
	confirmLabel?: string;
	cancelLabel?: string;
	destructive?: boolean;
}): Promise<boolean> {
	return new Promise<boolean>((resolve) => {
		const id = nextId++;
		const finish = (value: boolean) => {
			const idx = queue.findIndex((item) => item.id === id);
			if (idx >= 0) queue.splice(idx, 1);
			notifyListeners();
			resolve(value);
		};
		queue.push({
			id,
			kind: 'confirm',
			title: options.title,
			description: options.description,
			confirmLabel: options.confirmLabel ?? 'Confirm',
			cancelLabel: options.cancelLabel ?? 'Cancel',
			destructive: options.destructive ?? true,
			resolve: finish,
		});
		notifyListeners();
	});
}

export function appAlert(options: {
	title: string;
	description: string;
	okLabel?: string;
}): Promise<void> {
	return new Promise<void>((resolve) => {
		const id = nextId++;
		const finish = () => {
			const idx = queue.findIndex((item) => item.id === id);
			if (idx >= 0) queue.splice(idx, 1);
			notifyListeners();
			resolve();
		};
		queue.push({
			id,
			kind: 'alert',
			title: options.title,
			description: options.description,
			okLabel: options.okLabel ?? 'OK',
			resolve: finish,
		});
		notifyListeners();
	});
}

export function appPrompt(options: {
	title: string;
	description?: string;
	defaultValue?: string;
	placeholder?: string;
	confirmLabel?: string;
	cancelLabel?: string;
}): Promise<string | null> {
	return new Promise<string | null>((resolve) => {
		const id = nextId++;
		const finish = (value: string | null) => {
			const idx = queue.findIndex((item) => item.id === id);
			if (idx >= 0) queue.splice(idx, 1);
			notifyListeners();
			resolve(value);
		};
		queue.push({
			id,
			kind: 'prompt',
			title: options.title,
			description: options.description,
			defaultValue: options.defaultValue ?? '',
			placeholder: options.placeholder,
			confirmLabel: options.confirmLabel ?? 'Save',
			cancelLabel: options.cancelLabel ?? 'Cancel',
			resolve: finish,
		});
		notifyListeners();
	});
}

export function DialogHost() {
	const [current, setCurrent] = useState<DialogRequest | null>(() => queue[0] ?? null);
	const [inputValue, setInputValue] = useState('');
	const inputRef = useRef<HTMLInputElement>(null);
	const dialogRef = useRef<HTMLDialogElement>(null);

	useEffect(() => {
		const sync = () => {
			setCurrent(queue[0] ?? null);
		};
		listeners.add(sync);
		sync();
		return () => {
			listeners.delete(sync);
		};
	}, []);

	useEffect(() => {
		const el = dialogRef.current;
		if (!el) return;
		if (current) {
			if (!el.open && typeof el.showModal === 'function') el.showModal();
		} else if (el.open && typeof el.close === 'function') {
			el.close();
		}
	}, [current]);

	useEffect(() => {
		if (current?.kind === 'prompt') {
			setInputValue(current.defaultValue);
			const frame = requestAnimationFrame(() => {
				inputRef.current?.focus();
				inputRef.current?.select();
			});
			return () => cancelAnimationFrame(frame);
		}
	}, [current?.id, current?.kind]);

	if (!current) return null;

	const dismiss = () => {
		if (current.kind === 'confirm') current.resolve(false);
		else if (current.kind === 'prompt') current.resolve(null);
		else current.resolve();
	};

	const Icon =
		current.kind === 'confirm'
			? AlertTriangle
			: current.kind === 'prompt'
				? MessageSquareText
				: Info;

	const iconTone =
		current.kind === 'confirm'
			? current.destructive
				? 'bg-red-500/15 border border-red-500/30 text-red-400'
				: 'bg-amber-500/15 border border-amber-500/30 text-amber-400'
			: 'bg-emerald-500/15 border border-emerald-500/30 text-emerald-400';

	return (
		<dialog
			ref={dialogRef}
			data-app-dialog="true"
			className="m-0 p-0 max-w-none max-h-none w-screen h-dvh bg-transparent backdrop:bg-black/80 backdrop:backdrop-blur-sm overflow-visible"
			aria-modal="true"
			aria-labelledby="app-dialog-title"
			onCancel={(e) => {
				e.preventDefault();
				dismiss();
			}}
		>
			<div className="w-full h-full flex items-end sm:items-center justify-center p-0 sm:p-4">
				<div className="w-full max-w-sm bg-zinc-900 border-t sm:border border-zinc-800 rounded-t-3xl sm:rounded-2xl p-5 space-y-4 pb-safe shadow-2xl">
					<div className="flex items-start justify-between gap-3">
						<div className="flex items-start gap-3 min-w-0">
							<div
								className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${iconTone}`}
							>
								<Icon className="w-5 h-5" />
							</div>
							<div className="space-y-1 min-w-0">
								<h2 id="app-dialog-title" className="text-base font-bold text-zinc-50 leading-snug">
									{current.title}
								</h2>
								{current.description && (
									<p className="text-xs text-zinc-400 leading-relaxed break-words">
										{current.description}
									</p>
								)}
							</div>
						</div>
						<button
							type="button"
							data-dialog-cancel="true"
							onClick={dismiss}
							className="w-9 h-9 rounded-full bg-zinc-800 flex items-center justify-center text-zinc-400 hover:text-zinc-200 shrink-0"
							aria-label="Close dialog"
						>
							<X className="w-4 h-4" />
						</button>
					</div>

					{current.kind === 'prompt' ? (
						<form
							className="space-y-3"
							onSubmit={(e) => {
								e.preventDefault();
								const trimmed = inputValue.trim();
								current.resolve(trimmed ? trimmed : null);
							}}
						>
							<input
								ref={inputRef}
								type="text"
								value={inputValue}
								placeholder={current.placeholder}
								onChange={(e) => setInputValue(e.target.value)}
								className="w-full h-11 px-3.5 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-zinc-50 focus:outline-none focus:border-emerald-500"
							/>
							<div className="grid grid-cols-2 gap-2.5">
								<button
									type="button"
									onClick={dismiss}
									className="h-11 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-sm font-semibold transition"
								>
									{current.cancelLabel}
								</button>
								<button
									type="submit"
									className="h-11 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-sm font-semibold transition active:scale-[0.98]"
								>
									{current.confirmLabel}
								</button>
							</div>
						</form>
					) : current.kind === 'confirm' ? (
						<div className="grid grid-cols-2 gap-2.5 pt-1">
							<button
								type="button"
								onClick={() => current.resolve(false)}
								className="h-11 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-sm font-semibold transition"
							>
								{current.cancelLabel}
							</button>
							<button
								type="button"
								onClick={() => current.resolve(true)}
								className={`h-11 rounded-xl text-sm font-semibold transition active:scale-[0.98] ${
									current.destructive
										? 'bg-red-500 hover:bg-red-400 text-zinc-950'
										: 'bg-emerald-500 hover:bg-emerald-400 text-zinc-950'
								}`}
							>
								{current.confirmLabel}
							</button>
						</div>
					) : (
						<button
							type="button"
							onClick={() => current.resolve()}
							className="w-full h-11 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-sm font-semibold transition active:scale-[0.98]"
						>
							{current.okLabel}
						</button>
					)}
				</div>
			</div>
		</dialog>
	);
}
