import { useState } from 'react';
import { Copy, Download, Leaf } from 'lucide-react';
import { reference, reportDays, summarize } from '../../lib/vitamins';
import type { Profile } from '../../lib/athlete';
import type { Menu } from '../../lib/menu';
import { csvCell, saveFile } from '../../lib/vault';
import { isNativeAndroid, shareNativeFile } from '../../lib/nativeTimer';

const round = (n: number) => Number(n.toFixed(3));
export function VitaminReport({
	date,
	p,
	menu,
	logged,
}: {
	date: Date;
	p: Profile;
	menu: Menu;
	logged: boolean;
}) {
	const [open, show] = useState(false);
	const [week, setWeek] = useState(false);
	const [actual, setActual] = useState(logged);
	const [filter, select] = useState('all');
	const [note, say] = useState('');
	const [manual, copyManually] = useState('');
	if (!open)
		return (
			<button
				className="cta w-full"
				onClick={() => {
					setActual(logged);
					show(true);
				}}
			>
				<Leaf size={18} /> View vitamins · day & week
			</button>
		);
	const days = reportDays(date, week, p, menu);
	const report = summarize(days, actual);
	const range = days[0].stamp + (week ? ' – ' + days[6].stamp : '');
	const mode = actual ? 'Eaten only' : 'Plan including eaten';
	const rows = report.rows.filter(
		(x) =>
			filter === 'all' || (filter === 'low' ? x.known && x.total < x.goal : x.partial || !x.known)
	);
	const progress = report.logged + ' of ' + days.length * 5 + ' meals eaten';
	function reset() {
		say('');
		copyManually('');
	}
	function lines() {
		return [
			['IronLog', range, mode, progress, filter],
			[
				'Estimates only',
				'USDA SR Legacy food proxies',
				'FDA Daily Values',
				'Missing nutrients are unknown',
			],
			['Vitamin', 'Unit', 'Known amount', 'Reference', '% DV', 'Coverage'],
			...rows.map((x) => [
				x.name,
				x.unit,
				x.known ? round(x.total) : '',
				x.goal,
				x.known ? Math.floor(x.percent) : '',
				!x.known ? 'Unknown' : x.partial ? 'Partial' : 'Estimate',
			]),
			[],
			[
				'Date',
				'Meal',
				'Status',
				'Food',
				'Portion',
				'kcal',
				'Protein g',
				'Carbs g',
				'Fat g',
				'Vitamin reference',
			],
			...days.flatMap((d) =>
				d.meals.flatMap((m) => {
					if (m.skipped || (actual && m.status !== 'eaten')) return [[d.stamp, m.title, m.status]];
					return m.items.map((i) => [
						d.stamp,
						m.title,
						m.status,
						i.name,
						i.portion,
						...i.values.map(round),
						reference(i)?.name ?? 'Unknown',
					]);
				})
			),
		];
	}
	async function download() {
		reset();
		const csv =
			'\uFEFF' +
			lines()
				.map((row) => row.map(csvCell).join(','))
				.join('\r\n');
		const name =
			'IronLog-' +
			days.at(-1)!.stamp +
			(week ? '-week' : '-day') +
			(actual ? '-eaten' : '-plan') +
			'.csv';
		try {
			if (isNativeAndroid()) await shareNativeFile(new Blob([csv]), name, 'text/csv');
			else saveFile(csv, name, 'text/csv;charset=utf-8');
		} catch {
			say('Unable to export. Try copying the report.');
		}
	}
	async function copy() {
		reset();
		const text = lines()
			.map((r) => r.join(' · '))
			.join('\n');
		try {
			await navigator.clipboard.writeText(text);
			say('Copied report');
		} catch {
			copyManually(text);
		}
	}
	return (
		<section className="surface vitamin-report">
			<div className="line">
				<h2>
					<Leaf size={18} /> Vitamins
				</h2>
				<button className="link" onClick={() => show(false)}>
					Close
				</button>
			</div>
			<div className="switcher">
				{['Day', 'Last 7 days'].map((t, i) => (
					<button
						key={t}
						aria-pressed={week === !!i}
						onClick={() => {
							reset();
							setWeek(!!i);
						}}
					>
						{t}
					</button>
				))}
			</div>
			<div className="switcher">
				{['Day plan', 'Eaten only'].map((t, i) => (
					<button
						key={t}
						aria-pressed={actual === !!i}
						onClick={() => {
							reset();
							setActual(!!i);
						}}
					>
						{week && !i ? 'Week plan' : t}
					</button>
				))}
			</div>
			<b>{range}</b>
			<p>
				{progress} ·{' '}
				{actual
					? 'Unlogged meals are excluded.'
					: 'Includes planned meals. Skipped meals are excluded.'}
			</p>
			<label>
				Show vitamins
				<select
					value={filter}
					onChange={(e) => {
						reset();
						select(e.target.value);
					}}
				>
					<option value="all">All vitamins</option>
					<option value="low">Below target estimate</option>
					<option value="missing">Incomplete data</option>
				</select>
			</label>
			{!report.items.length ? (
				<p>No meals to count. {actual ? 'Mark a meal eaten or switch to the plan.' : ''}</p>
			) : (
				<>
					{rows.map((x) => (
						<div key={x.name} className="vit-row">
							<div className="line">
								<strong>{x.name}</strong>
								<b>{x.known ? Math.floor(x.percent) + '%' : 'Unknown'}</b>
							</div>
							<div className="nut-track" style={{ display: x.known ? 'block' : 'none' }}>
								<div
									style={{
										width: Math.min(x.percent, 100) + '%',
										background: x.percent >= 100 ? '#61e2be' : '#ffd180',
									}}
								/>
							</div>
							<small>
								{x.known ? round(x.total) : '—'} / {x.goal} {x.unit}
								{x.known && x.partial ? ' · partial' : ''}
							</small>
						</div>
					))}
					{!rows.length && <p>No vitamins match this filter.</p>}
					<p>
						Estimates against {week ? '7 × ' : ''}FDA Daily Values. A low total does not diagnose
						deficiency. Missing values are unknown. Niacin excludes conversion from tryptophan.
					</p>
					{report.missing.length > 0 && <p>No vitamin data for {report.missing.join(', ')}.</p>}
					<details>
						<summary>Food matches · USDA SR Legacy</summary>
						{[
							...new Set(
								report.items.flatMap((i) => {
									const r = reference(i);
									return r ? [i.name + ' → ' + r.name + ' (FDC ' + r.id + ')'] : [];
								})
							),
						].map((s) => (
							<p key={s}>{s}</p>
						))}
						<p>Generic foods approximate recipes and brands. Biotin may be unavailable.</p>
					</details>
				</>
			)}
			<div className="nut-actions">
				<button onClick={copy}>
					<Copy size={16} /> Copy
				</button>
				<button onClick={download}>
					<Download size={16} /> {isNativeAndroid() ? 'Save / share' : 'Download'} CSV
				</button>
			</div>
			<small>Exports the selected vitamins and meal details.</small>
			{note && <p role="status">{note}</p>}
			{manual && (
				<textarea
					readOnly
					onFocus={(e) => e.target.select()}
					aria-label="Select and copy report"
					value={manual}
				/>
			)}
		</section>
	);
}
