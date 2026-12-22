import { useState } from 'react';
import { compareSets, dateLabel, splitKey, type HistoryData } from '../../lib/logbook';
import { dayKey } from '../../lib/training';
import { useProfile } from '../../hooks/useAthlete';
import { isNativeAndroid, shareNativeFile } from '../../lib/nativeTimer';
import EditWorkout from './EditWorkout';
import type { WorkoutSession } from '../../types/domain';
import type { Row } from 'write-excel-file/browser';
function sheet(sheet: string, head: string[], rows: Row[]) {
	return {
		sheet,
		stickyRowsCount: 1,
		stickyColumnsCount: 1,
		columns: head.map((h) => ({
			width: /exercise|lift|split|notes|replaces|alternatives/i.test(h) ? 36 : 20,
		})),
		data: [
			head.map((value) => ({
				value,
				fontWeight: 'bold' as const,
				color: '#FFFFFF',
				backgroundColor: '#45317C',
			})),
			...rows,
		],
	};
}
export default function Logbook({
	sessions,
	sets,
	splits,
	exercises,
	uid,
	sync,
}: HistoryData & { uid: string; sync: () => void }) {
	const p = useProfile(uid);
	const names = new Map(splits.map((s) => [s.id, s.name]));
	for (const s of sessions) if (!names.has(splitKey(s))) names.set(splitKey(s), s.split_name);
	const [pick, select] = useState(''),
		[from, start] = useState(''),
		[to, end] = useState(''),
		[chosen, choose] = useState<string[] | null>(null),
		[msg, say] = useState(''),
		[editing, edit] = useState<WorkoutSession>(),
		[busy, lock] = useState(false);
	const id = pick || (sessions[0] ? splitKey(sessions[0]) : splits[0]?.id);
	const range = sessions.filter((s) => {
		const d = dayKey(new Date(s.started_at));
		return (!from || d >= from) && (!to || d <= to);
	});
	const columns = range.filter((s) => splitKey(s) === id);
	const rows = compareSets(columns, sets);
	const ids = chosen ?? [...names.keys()];
	const bySession = new Map(range.filter((s) => ids.includes(splitKey(s))).map((s) => [s.id, s]));
	const logs = sets
		.filter((s) => bySession.has(s.session_id))
		.sort(
			(a, b) =>
				Date.parse(b.completed_at) - Date.parse(a.completed_at) || a.set_number - b.set_number
		);
	const plans = exercises.filter((e) => ids.includes(e.split_id) && e.is_active);
	async function download(mode: 'Splits' | 'Logbook') {
		lock(true);
		say('');
		try {
			const { default: write } = await import('write-excel-file/browser');
			const sheets =
				mode === 'Splits'
					? [
							sheet(
								'Splits',
								[
									'Split',
									'Order',
									'Exercise',
									'Sets',
									'Rep range',
									'Rest (s)',
									'Alternatives',
									'Notes',
								],
								plans.map((e) => [
									names.get(e.split_id),
									e.sort_order,
									e.name,
									e.target_sets,
									e.target_rep_range,
									e.target_rest_sec,
									e.backups.join(' / '),
									e.notes,
								])
							),
						]
					: [
							sheet(
								'Logbook',
								[
									'Split',
									'Date and time',
									'Exercise',
									'Set',
									'kg',
									'Reps',
									'RIR',
									'Replaces',
									'Swap reason',
									'Rest (s)',
									'Actual rest (s)',
									'Side',
									'Kind',
									'Gym',
									'Unit',
									'Set notes',
									'Session ID',
								],
								logs.map((s) => {
									const w = bySession.get(s.session_id)!,
										t = p.tags?.[s.id];
									return [
										w.split_name,
										dateLabel(w),
										s.exercise_name,
										s.set_number,
										s.weight_kg,
										s.reps,
										s.rir,
										s.swapped_for,
										s.swap_reason,
										s.target_rest_sec,
										s.actual_rest_sec,
										t?.side,
										t?.kind,
										t?.gym,
										t?.unit,
										s.note,
										w.id,
									];
								})
							),
							sheet(
								'Sessions',
								['Split', 'Date and time', 'Duration (s)', 'Session notes', 'Session ID'],
								[...bySession.values()].map((s) => [
									s.split_name,
									dateLabel(s),
									s.total_duration_sec,
									s.session_note,
									s.id,
								])
							),
						];
			const filename = 'IronLog-' + mode + '-' + dayKey(new Date()) + '.xlsx';
			if (isNativeAndroid()) {
				const blob = await write(sheets).toBlob();
				await shareNativeFile(
					blob,
					filename,
					'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
				);
			} else {
				await write(sheets).toFile(filename);
			}
			say('Workbook prepared · ' + mode);
		} catch {
			say('Could not create the workbook. Retry after reloading.');
		} finally {
			lock(false);
		}
	}
	return (
		<section className="logbook private surface">
			<div className="line">
				<h2>Previous sessions</h2>
				<button className="link" onClick={() => edit(sessions[0])} disabled={!sessions.length}>
					Edit latest
				</button>
			</div>
			<div className="log-tabs">
				{[...names].map(([k, n]) => (
					<button key={k} aria-pressed={id === k} onClick={() => select(k)}>
						{n.split(' — ')[0]}
					</button>
				))}
			</div>
			<b>{names.get(id)}</b>
			<div className="duo">
				<label>
					From
					<input type="date" value={from} onChange={(e) => start(e.target.value)} />
				</label>
				<label>
					Through
					<input type="date" value={to} onChange={(e) => end(e.target.value)} />
				</label>
			</div>
			{(from || to) && (
				<button
					className="link"
					onClick={() => {
						start('');
						end('');
					}}
				>
					All dates
				</button>
			)}
			{columns.length ? (
				<>
					<p>kg × reps · Newest first · Scroll across for earlier dates</p>
					<div className="log-grid" tabIndex={0}>
						<table>
							<thead>
								<tr>
									<th>Exercise</th>
									<th>Set</th>
									{columns.map((s) => (
										<th key={s.id}>
											<button onClick={() => edit(s)}>
												{dateLabel(s).slice(0, 10)}
												<br />
												{dateLabel(s).slice(11)} · Edit
											</button>
										</th>
									))}
								</tr>
							</thead>
							<tbody>
								{rows.map(({ name, cells, count }) =>
									Array.from({ length: count }, (_, i) => (
										<tr key={name + '/' + i}>
											{!i && <th rowSpan={count}>{name}</th>}
											<td>{i + 1}</td>
											{cells.map((list, n) => {
												const v = list[i],
													t = v && p.tags?.[v.id];
												return (
													<td key={columns[n].id}>
														{v ? (
															<>
																{v.swapped_for && <small>↳ {v.exercise_name}</small>}
																<b>
																	{v.weight_kg} × {v.reps}
																</b>
																<small>
																	{[
																		t?.side !== 'Both' && t?.side,
																		t?.kind !== 'Working' && t?.kind,
																		v.rir !== null && v.rir + ' RIR',
																		t?.unit !== 'Logged kg' && t?.unit,
																	]
																		.filter(Boolean)
																		.join(' · ')}
																</small>
															</>
														) : (
															'—'
														)}
													</td>
												);
											})}
										</tr>
									))
								)}
							</tbody>
						</table>
					</div>
					<p>↳ Variation performed in place of the row exercise. A dash means no set was logged.</p>
				</>
			) : (
				<p>No saved workouts in this range.</p>
			)}
			<details>
				<summary>Export Excel · splits or logbook</summary>
				<p>Choose one or more days. The dates above filter logs only. Notes are included.</p>
				<div className="line">
					<button className="link" onClick={() => choose(null)}>
						Select all
					</button>
					<button className="link" disabled={!id} onClick={() => choose([id])}>
						Current split only
					</button>
				</div>
				{[...names].map(([k, n]) => (
					<label className="log-option" key={k}>
						<input
							type="checkbox"
							checked={ids.includes(k)}
							onChange={(e) => choose(e.target.checked ? [...ids, k] : ids.filter((v) => v !== k))}
						/>
						{n}
					</label>
				))}
				<button
					className="secondary"
					disabled={busy || !plans.length}
					onClick={() => void download('Splits')}
				>
					Export splits · {plans.length} exercises
				</button>
				<button
					className="cta"
					disabled={busy || !bySession.size}
					onClick={() => void download('Logbook')}
				>
					Export logbook · {bySession.size} sessions
				</button>
				<p role="status">{busy ? 'Preparing Excel…' : msg}</p>
			</details>
			{editing && (
				<EditWorkout
					session={editing}
					sets={sets}
					exercises={exercises}
					close={() => edit(undefined)}
					sync={sync}
				/>
			)}
		</section>
	);
}
