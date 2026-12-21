// Best-fit order is a coaching heuristic, not a hypertrophy score.
type Family = [RegExp, string, string, string, number?];
const families: Family[] = [
	[
		/overhead.*(ext|trice)|trice.*overhead|french press/,
		'Triceps · long head emphasis',
		'Overhead position lengthens the long head. All three heads contribute.',
		'Rope overhead extension|One-arm overhead cable extension|Overhead dumbbell extension|Seated overhead EZ-bar extension|Machine overhead extension',
		35819335,
	],
	[
		/push.?down|press.?down/,
		'Triceps · arm at side',
		'All three heads extend the elbow. Grip alone does not establish a lateral or medial head winner. Choose overhead for long-head emphasis.',
		'Rope pushdown|Straight-bar pushdown|Single-arm cable pushdown|V-bar pressdown|Cross-body cable pushdown|Band pushdown',
		35819335,
	],
	[
		/close.?grip.*press|jm press|dip machine/,
		'Triceps · compound press',
		'Chest and shoulders assist. Keep the press pattern to preserve the task.',
		'Close-grip Smith press|Close-grip machine press|Dip machine|Close-grip bench press',
	],
	[
		/incline.*(press|fly)|low.to.high|upper chest/,
		'Chest · clavicular portion',
		'An incline can bias the upper chest. A guided path reduces balance demands.',
		'Incline Smith machine press|Incline machine chest press|Incline dumbbell press|Incline barbell bench press|Low-to-high cable fly|Incline cable press',
		32922646,
	],
	[
		/high.to.low|decline.*press|chest dip/,
		'Chest · lower sternal fibers',
		'Downward pressing or adduction changes the line of pull.',
		'Decline machine chest press|High-to-low cable fly|Decline dumbbell press|Chest dips',
	],
	[
		/chest press|pec dec|bench press|machine fly|cable fly|^dumbbell press/,
		'Chest · sternal portion',
		'Horizontal press or fly. A fly reduces elbow extension demands.',
		'Seated machine chest press|Converging machine chest press|Flat Smith bench press|Flat dumbbell press|Bench press|Pec deck|Cable fly',
		34609100,
	],
	[
		/rear.?delt|reverse (pec|fly)|face pull/,
		'Shoulder · posterior delt',
		'Move the upper arm out and back. Rows involve more upper back.',
		'Reverse pec deck|Cable rear-delt fly|Chest-supported rear-delt row|Dumbbell reverse fly|Face pull',
	],
	[
		/lateral raise|side raise/,
		'Shoulder · lateral delt',
		'Raise the upper arm out to the side. Support reduces body sway.',
		'Machine lateral raise|Single-arm cable lateral raise|Seated dumbbell lateral raise|Dumbbell lateral raise|Leaning cable lateral raise',
	],
	[
		/shoulder press|overhead press|military press/,
		'Shoulder · anterior delt',
		'Vertical press with lateral delt and triceps assistance.',
		'Machine shoulder press|Smith machine shoulder press|Seated dumbbell shoulder press|Barbell overhead press',
	],
	[
		/pull.?up|pulldown|high row|chin.?up/,
		'Back · lats',
		'Drive the elbows toward your sides. High rows also involve the upper back.',
		'Neutral-grip lat pulldown|Plate-loaded lat pulldown|Single-arm cable lat pulldown|Assisted pull-up|Half-kneeling lat pulldown|Weighted pull-ups',
	],
	[
		/kelso|shrug|row/,
		'Upper back · scapular retractors',
		'Chest support simplifies torso control. Shrugs and rows have different elbow demands.',
		'Chest-supported wide row|Seated cable row|Chest-supported Kelso shrug|T-bar row|Machine wide row',
	],
	[
		/wrist|flexor curl/,
		'Forearm · wrist flexors',
		'Use supported wrist flexion.',
		'Seated wrist curl|Cable wrist curl|Dumbbell wrist curl|Barbell wrist curl',
	],
	[
		/reverse.*curl|hammer/,
		'Elbow flexors · brachioradialis',
		'Neutral and overhand grips change elbow flexor leverage.',
		'Rope hammer curl|Dumbbell hammer curl|Cable reverse curl|EZ-bar reverse curl',
	],
	[
		/preacher|spider curl/,
		'Biceps · arm forward',
		'Shoulder position changes regional loading. Specific head isolation is uncertain.',
		'Machine preacher curl|Cable preacher curl|Dumbbell preacher curl|EZ-bar preacher curl',
		39809454,
	],
	[
		/incline.*curl|bayesian|lying.*(dumbbell|db).*curl|bicep.*curl/,
		'Biceps · arm behind torso',
		'Keep the upper arm behind your torso for a lengthened position.',
		'Incline dumbbell curl|Bayesian cable curl|Incline cable curl|Behind-body cable curl',
		39809454,
	],
	[
		/standing.*calf|calf press|smith calf/,
		'Calves · gastrocnemius',
		'Straight-knee raises train the gastrocnemius at a longer length.',
		'Standing machine calf raise|Leg press calf press|Smith calf raise|Single-leg standing calf raise',
		38156065,
	],
	[
		/seated.*calf/,
		'Calves · soleus emphasis',
		'Bent knees shorten the gastrocnemius. Both positions train soleus.',
		'Seated calf raise|Single-leg seated calf raise|Seated dumbbell calf raise',
		38156065,
	],
	[
		/leg curl|hamstring curl/,
		'Hamstrings · knee flexion',
		'Match knee flexion rather than a hip hinge.',
		'Seated leg curl|Lying leg curl|Single-leg standing leg curl|Cable leg curl',
	],
	[
		/romanian|rdl|stiff.leg/,
		'Hamstrings · hip hinge',
		'Keep the hip hinge and choose a load you can control.',
		'Smith RDL|Dumbbell RDL|Romanian deadlift|Cable Romanian deadlift',
	],
	[
		/glute|hip thrust|bridge|split squat/,
		'Glutes · gluteus maximus',
		'Hip extension focus. Squat and thrust variations load different ranges.',
		'Machine hip thrust|Glute bridge|Glute-biased leg press|Smith hip thrust|Bulgarian split squat',
	],
	[
		/leg extension|sissy squat/,
		'Quadriceps · knee extension',
		'Single-joint knee extension keeps hip motion low.',
		'Machine leg extension|Single-leg extension|Cable knee extension|Band knee extension',
	],
	[
		/squat|leg press/,
		'Quadriceps · knee dominant',
		'Supported variations reduce balance demands.',
		'Hack squat|Leg press|Pendulum squat|Smith machine squat|Goblet squat',
	],
	[
		/woodchop|pallof|twist/,
		'Core · obliques',
		'Rotation and resisting rotation are distinct skills.',
		'Cable woodchopper|Band woodchopper|Pallof press|Cable twist',
	],
	[
		/crunch|knee raise|leg raise/,
		'Core · rectus abdominis',
		'Curl the trunk or pelvis. Hip flexors assist with raises.',
		'Machine ab crunch|Cable crunch|Reverse crunch|Hanging knee raise|Bench reverse crunch',
	],
];
export function focusFor(name: string) {
	const n = name.toLowerCase().trim();
	const row =
		families.find((f) => f[3].toLowerCase().split('|').includes(n)) ??
		families.find((f) => f[0].test(n));
	if (!row) return;
	const [, focus, cue, options, study] = row;
	return { focus, cue, options: options.split('|'), study };
}
export function choices(name: string, backups: string[], goal = focusFor(name)) {
	const seen = new Set([name.trim().toLowerCase()]);
	return [...(goal?.options ?? []), ...backups]
		.filter((n) => {
			const key = n.trim().toLowerCase();
			if (!key || seen.has(key)) return false;
			seen.add(key);
			return true;
		})
		.map((n) => {
			const f = focusFor(n);
			const level =
				/machine|smith|supported|seated|pec deck|leg press|pushdown|pressdown|hack squat/i.test(n)
					? 'Guided · easier setup'
					: /barbell|deadlift|weighted|hanging|split squat|bench press|chest dips/i.test(n)
						? 'Higher skill'
						: 'Moderate skill';
			const rank = level.startsWith('Guided') ? 0 : level.startsWith('Moderate') ? 1 : 2;
			return { name: n, focus: f?.focus, level, rank, match: !!goal && goal.focus === f?.focus };
		})
		.sort((a, b) => Number(b.match) - Number(a.match) || a.rank - b.rank);
}
