import { useEffect, useRef, useState } from 'react';
import { Calculator, Scale, X } from 'lucide-react';
import { db } from '../../lib/db';
import { enqueueMutation } from '../../lib/sync';
import { dayKey, plates } from '../../lib/training';
import type { Profile } from '../../lib/athlete';
import { getDailyLoggedNutrition } from '../../lib/nutritionCoach';
import type { CheckIn } from '../../types/domain';

export function Sheet({
	title,
	close,
	children,
	locked = false,
}: {
	title: string;
	locked?: boolean;
	close: () => void;
	children: React.ReactNode;
}) {
	const ref = useRef<HTMLDialogElement>(null);
	useEffect(() => {
		ref.current?.showModal();
	}, []);
	return (
		<dialog
			className="sheet"
			ref={ref}
			onCancel={(e) => {
				e.preventDefault();
				if (!locked) close();
			}}
			aria-label={title}
		>
			<div className="line mb-5">
				<h2>{title}</h2>
				{!locked && (
					<button aria-label="Close" onClick={close}>
						<X />
					</button>
				)}
			</div>
			{children}
		</dialog>
	);
}

export function PlateTool({ initial = 60 }: { initial?: number }) {
	const [open, setOpen] = useState(false);
	const [total, setTotal] = useState(initial);
	const [bar, setBar] = useState(20);
	return (
		<>
			<button
				className="tool"
				onClick={() => {
					setTotal(initial);
					setOpen(true);
				}}
			>
				<Calculator size={17} />
				Plate calculator
			</button>
			{open && (
				<Sheet title="Plate calculator" close={() => setOpen(false)}>
					<div className="grid grid-cols-2 gap-3">
						<label>
							Total kg
							<input
								type="number"
								step="2.5"
								value={total || ''}
								onChange={(e) => setTotal(+e.target.value)}
							/>
						</label>
						<label>
							Bar kg
							<input type="number" value={bar || ''} onChange={(e) => setBar(+e.target.value)} />
						</label>
					</div>
					<p className="mt-5 text-sm text-zinc-400">Each side · kg</p>
					<strong>
						{plates(total, bar) ?? 'Use a total at or above bar weight in 2.5 kg steps.'}
					</strong>
					<p className="mt-3 text-xs text-zinc-400">Assumes unlimited pairs from 1.25 to 25 kg.</p>
				</Sheet>
			)}
		</>
	);
}

const metrics = [
	['kg', 'Body weight (kg)', 500, 0.01],
	['waist_cm', 'Waist (cm)', 300, 0.1],
	['protein_g', 'Protein (g)', 1000, 1],
	['calories', 'Energy (kcal)', 30000, 1],
	['sleep_hours', 'Sleep (hours)', 24, 0.1],
] as const;

export function CheckForm({
	rows,
	userId,
	p,
	close,
	sync,
}: {
	rows: CheckIn[];
	userId: string;
	p?: Profile;
	close: () => void;
	sync: () => void;
}) {
	const today = dayKey(new Date());
	const [day, setDay] = useState(today);
	const existing = rows.find((r) => r.day === day);
	const logged = p ? getDailyLoggedNutrition(day, p, existing ?? null) : null;
	const [failed, setFailed] = useState(false);
	const defaultVal = (key: (typeof metrics)[number][0]) => {
		if (existing?.[key] != null) return existing[key]!;
		if (key === 'calories' && logged && logged.kcal > 0) return Math.round(logged.kcal);
		if (key === 'protein_g' && logged && logged.protein > 0) return Math.round(logged.protein);
		return '';
	};
	return (
		<Sheet title="Daily check-in" close={close}>
			<form
				onSubmit={async (e) => {
					e.preventDefault();
					const data = new FormData(e.currentTarget);
					const optional = (name: string) => (data.get(name) ? Number(data.get(name)) : null);
					const row: CheckIn = {
						id: userId + ':' + day,
						user_id: userId,
						day,
						kg: Number(data.get('kg')),
						waist_cm: optional('waist_cm'),
						protein_g: optional('protein_g'),
						calories: optional('calories'),
						sleep_hours: optional('sleep_hours'),
					};
					try {
						await db.transaction('rw', db.checkIns, db.syncQueue, async () => {
							await db.checkIns.put(row);
							await enqueueMutation('upsert', 'check_ins', row.id, { ...row });
						});
						sync();
						close();
					} catch {
						setFailed(true);
					}
				}}
			>
				<label>
					Date
					<input
						required
						type="date"
						max={today}
						value={day}
						onChange={(e) => setDay(e.target.value)}
					/>
				</label>
				<div key={day} className="grid grid-cols-2 gap-3 my-4">
					{metrics.map(([key, label, max, step]) => (
						<label key={key} className={key === 'kg' ? 'col-span-2' : ''}>
							{label}
							<input
								name={key}
								type="number"
								inputMode="decimal"
								required={key === 'kg'}
								min={key === 'kg' ? 1 : 0}
								step={step}
								max={max}
								defaultValue={defaultVal(key)}
								placeholder={key === 'kg' ? 'Required' : 'Optional'}
							/>
						</label>
					))}
				</div>
				{failed && <p role="alert">Couldn’t save on this device. Check available storage.</p>}
				<button className="cta w-full">
					<Scale size={18} />
					{existing ? 'Update check-in' : 'Save check-in'}
				</button>
			</form>
		</Sheet>
	);
}
