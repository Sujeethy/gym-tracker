import { useState } from 'react';
import { useAthlete } from '../../hooks/useAthlete';
import { Muscles } from './Muscles';
import { Rewards } from './Rewards';
import { ProfileView } from './Profile';
import { Insights } from './Insights';
export function Athlete({ uid }: { uid: string }) {
	const data = useAthlete(uid);
	const [view, select] = useState('Muscles');
	return (
		<div className="athlete">
			<h1>Athlete</h1>
			<div className="switcher">
				{['Muscles', 'Rewards', 'Insights', 'Profile'].map((v) => (
					<button
						key={v}
						aria-pressed={v === view}
						onClick={() => {
							select(v);
							window.scrollTo(0, 0);
						}}
					>
						{v}
					</button>
				))}
			</div>
			{!data.ready ? (
				<p>Reading device history…</p>
			) : view === 'Muscles' ? (
				<Muscles data={data} />
			) : view === 'Rewards' ? (
				<Rewards data={data} />
			) : view === 'Insights' ? (
				<Insights data={data} />
			) : (
				<ProfileView data={data} />
			)}
		</div>
	);
}
