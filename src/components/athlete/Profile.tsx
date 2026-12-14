import { useState } from 'react';
import { Photos, Shape } from './Studio';

import { type AthleteData, updateProfile } from '../../hooks/useAthlete';
import { dayKey } from '../../lib/training';
import { monday } from '../../lib/athlete';
import { Share } from './Rewards';

const fields = ['Shoulders', 'Chest', 'Waist', 'Arm', 'Thigh', 'Calf'];
export function ProfileView({ data }: { data: AthleteData }) {
	const { p, uid, today, stats: s, checks } = data;
	const now = dayKey(today);
	const [date, change] = useState(now);
	const [saved, message] = useState('');
	const journal = p.diary?.[date];
	const months = [...new Set([now.slice(0, 7), ...s.events.map((e) => e.day.slice(0, 7))])]
		.sort()
		.reverse();
	const [month, select] = useState(months[0]);
	const logs = s.events.filter((e) => e.day.startsWith(month));
	const counts = new Map<string, number>();
	for (const e of logs)
		for (const set of e.work)
			counts.set(set.exercise_name, (counts.get(set.exercise_name) ?? 0) + 1);
	const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
	const lines = [
		logs.length + ' workouts · ' + logs.reduce((n, e) => n + e.wins.length, 0) + ' records',
		Math.round(
			logs.reduce((n, e) => n + e.work.reduce((v, w) => v + w.reps * w.weight_kg, 0), 0)
		).toLocaleString() + ' kg lifted',
		top ? 'Most sets · ' + top[0] : 'No sets',
		...logs
			.flatMap((e) => e.wins)
			.slice(-3)
			.map((w) => w.set.exercise_name + ' · ' + w.detail),
	];
	const measures = Object.entries(p.measurements ?? {}).sort(([a], [b]) => b.localeCompare(a));
	return (
		<>
			<section className="surface">
				<h2>Profile & rewards</h2>
				<form
					onSubmit={async (e) => {
						e.preventDefault();
						const f = new FormData(e.currentTarget);
						await updateProfile(uid, (v) => ({
							...v,
							name: String(f.get('name')),
							height: Number(f.get('height')),
							gym: String(f.get('gym')).trim() || 'Home gym',
							theme: String(f.get('theme')),
							effect: String(f.get('effect')),
							vibrate: f.has('vibrate'),
							sound: f.has('sound'),
							privacy: f.has('privacy'),
							quiet: f.has('quiet'),
							simple: f.has('simple'),
							minimal: f.has('minimal'),
							silent: f.has('silent'),
							battery: f.has('battery'),
							reminders: f.has('reminders'),
							widgets: f.getAll('widgets').map(String),
						}));
						message('Preferences saved');
					}}
				>
					<div className="duo">
						<label>
							Display name
							<input name="name" defaultValue={p.name} placeholder="Athlete" />
						</label>
						<label>
							Height (cm)
							<input type="number" min="50" max="280" name="height" defaultValue={p.height || ''} />
						</label>
					</div>
					<label>
						Current gym · separates equipment records
						<input name="gym" list="gyms" defaultValue={p.gym || 'Home gym'} />
					</label>
					<datalist id="gyms">
						{[
							...new Set([
								'Home gym',
								...Object.keys(p.setups ?? {}).map((k) => {
									try {
										return JSON.parse(k)[0];
									} catch {
										return '';
									}
								}),
							]),
						].map((g) => (
							<option key={g}>{g}</option>
						))}
					</datalist>
					<div className="duo">
						<label>
							Theme
							<select name="theme" defaultValue={p.theme}>
								{[
									'Moonstone',
									'Glacier',
									'Ember',
									'Royal gold',
									'Obsidian',
									'Royal Ascension',
									'Olympus',
									'Crimson',
									'Stealth',
								].map((n, i) => (
									<option key={n} value={n} disabled={s.level < [1, 1, 5, 10, 1, 1, 1, 1, 1][i]}>
										{n} · Lv {[1, 1, 5, 10, 1, 1, 1, 1, 1][i]}
									</option>
								))}
							</select>
						</label>
						<label>
							Celebration
							<select name="effect" defaultValue={p.effect}>
								<option>Confetti</option>
								<option>Stars</option>
								<option>Minimal</option>
							</select>
						</label>
					</div>
					{(
						[
							['minimal', 'Smallest progression · raise only the first set'],
							['silent', 'Silent gym · mute all chimes'],
							['battery', 'Reduce motion and conserve battery'],
							['reminders', 'Remind me to back up new records'],
							['vibrate', 'Haptics where supported'],
							['sound', 'Record sound'],
							['quiet', 'Quiet awards · no effects'],
							['simple', 'Large controls and reduced distractions'],
							['privacy', 'Hide body data, notes and photos on screen'],
						] as const
					).map(([key, label]) => (
						<label className="checkline" key={key}>
							<input type="checkbox" name={key} defaultChecked={p[key]} />
							{label}
						</label>
					))}
					<details className="lab">
						<summary>Home widgets</summary>
						{['Rank', 'Briefing', 'Last win', 'Week'].map((k) => (
							<label key={k} className="checkline">
								<input
									name="widgets"
									type="checkbox"
									value={k}
									defaultChecked={(p.widgets || ['Rank', 'Briefing']).includes(k)}
								/>
								{k}
							</label>
						))}
					</details>
					<button className="cta">Save preferences</button>
				</form>
				<p role="status">{saved}</p>
			</section>
			{!p.privacy && (
				<>
					<section className="surface">
						<h2>Shape & readiness</h2>
						<p>
							{p.height ? p.height + ' cm · ' : ''}
							{checks.at(-1)?.kg ? checks.at(-1)!.kg + ' kg · ' : ''}Use circumference trends for
							proportions. Height and weight alone cannot set a safe or ideal lifting load.
						</p>
						<label>
							Entry date
							<input
								type="date"
								value={date}
								max={now}
								onChange={(e) => {
									change(e.target.value);
									message('');
								}}
							/>
						</label>
						<form
							key={date}
							onSubmit={async (e) => {
								e.preventDefault();
								if (!date) return;
								const f = new FormData(e.currentTarget);
								const entry = Object.fromEntries(
									fields.filter((k) => f.get(k)).map((k) => [k, Number(f.get(k))])
								);
								const log = {
									energy: Number(f.get('Energy')),
									soreness: Number(f.get('Soreness')),
									motivation: Number(f.get('Motivation')),
									note: String(f.get('note')),
								};
								await updateProfile(uid, (v) => ({
									...v,
									measurements: { ...v.measurements, [date]: entry },
									diary: { ...v.diary, [date]: log },
								}));
								message('Entry saved · ' + date);
							}}
						>
							<div className="duo">
								{fields.map((field) => (
									<label key={field}>
										{field} (cm)
										<input
											type="number"
											step=".1"
											min="1"
											max="350"
											name={field}
											defaultValue={
												p.measurements?.[date]?.[field] ??
												(field === 'Waist'
													? (checks.find((c) => c.day === date)?.waist_cm ?? '')
													: '')
											}
										/>
									</label>
								))}
							</div>
							<div className="trio">
								{['Energy', 'Soreness', 'Motivation'].map((k, i) => (
									<label key={k}>
										{k}
										<select
											name={k}
											defaultValue={[journal?.energy, journal?.soreness, journal?.motivation][i]}
										>
											<option value="0">—</option>
											{[1, 2, 3, 4, 5].map((n) => (
												<option key={n}>{n}</option>
											))}
										</select>
									</label>
								))}
							</div>
							<label>
								Journal · 1 low to 5 high
								<textarea name="note" defaultValue={journal?.note} />
							</label>
							<button className="cta">Save entry</button>
							<p role="status">{saved}</p>
						</form>
						{measures.map(([d, m]) => (
							<details key={d} open={d === measures[0][0]}>
								<summary>
									{d}{' '}
									{m.Shoulders && m.Waist
										? '· Shoulder / waist ' + (m.Shoulders / m.Waist).toFixed(2)
										: ''}{' '}
									{m.Chest && m.Waist ? '· Chest / waist ' + (m.Chest / m.Waist).toFixed(2) : ''}
								</summary>
								<p>
									{Object.entries(m)
										.map(([k, v]) => k + ' ' + v + ' cm')
										.join(' · ')}
								</p>
								<p>
									{p.diary?.[d]?.note} ·{' '}
									{s.events
										.filter((e) => e.day === d)
										.map((e) => e.session.split_name)
										.join(', ')}
								</p>
							</details>
						))}
					</section>
					<Shape data={data} />
					<Photos data={data} />
				</>
			)}
			<section className="surface">
				<h2>Season challenge</h2>
				{p.block && (
					<div className="inset">
						<b>
							{p.block.lift} · {p.block.weeks} weeks from {p.block.start}
						</b>
						<p>{p.block.notes}</p>
						{(() => {
							const count = s.events.filter(
								(e) =>
									e.day >= p.block!.start &&
									e.day < dayKey(new Date(p.block!.start + 'T12:00'), 7 * p.block!.weeks)
							).length;
							return (
								<>
									<progress max={p.block.goal} value={count} />
									<p>
										{count} / {p.block.goal} workouts{' '}
										{count >= p.block.goal ? '★ Season champion' : ''}{' '}
										{p.block.light ? '· Lighter final week' : ''}
									</p>
								</>
							);
						})()}
					</div>
				)}
				<details>
					<summary>Plan a training block</summary>
					<form
						onSubmit={async (e) => {
							e.preventDefault();
							const f = new FormData(e.currentTarget);
							if (
								p.block &&
								!confirm('Replacing the current challenge recalculates its season bonus. Continue?')
							)
								return;
							await updateProfile(uid, (v) => ({
								...v,
								block: {
									start: String(f.get('start')),
									weeks: Number(f.get('weeks')),
									lift: String(f.get('lift')),
									goal: Number(f.get('goal')),
									notes: String(f.get('notes')),
									light: f.has('light'),
								},
							}));
							message('Block saved');
						}}
					>
						<label>
							Focus
							<input required name="lift" defaultValue={p.block?.lift || 'V-taper'} />
						</label>
						<label>
							Start
							<input
								required
								type="date"
								name="start"
								defaultValue={p.block?.start ?? monday(today)}
							/>
						</label>
						<div className="duo">
							<label>
								Weeks
								<input
									required
									name="weeks"
									type="number"
									min="4"
									max="8"
									defaultValue={p.block?.weeks || 4}
								/>
							</label>
							<label>
								Workouts
								<input
									required
									name="goal"
									type="number"
									min="1"
									max="56"
									defaultValue={p.block?.goal || 20}
								/>
							</label>
						</div>
						<label>
							Phases and rep targets
							<textarea name="notes" defaultValue={p.block?.notes} />
						</label>
						<label className="checkline">
							<input type="checkbox" name="light" defaultChecked={p.block?.light} />
							Lighter final week
						</label>
						<button className="cta">Save block</button>
					</form>
				</details>
			</section>
			<section className="surface">
				<div className="line">
					<h2>Monthly rewind</h2>
					<select value={month} onChange={(e) => select(e.target.value)}>
						{months.map((m) => (
							<option key={m}>{m}</option>
						))}
					</select>
				</div>
				{lines.map((l, i) => (
					<p key={i}>{l}</p>
				))}
				<Share title={'Month · ' + month} lines={lines} />
			</section>
		</>
	);
}
