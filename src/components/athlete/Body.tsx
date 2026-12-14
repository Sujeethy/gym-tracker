import type { Muscle } from '../../lib/athlete';
type Path = [Muscle, string];
const front: Path[] = [
	['Traps', 'M49 24L48 34 31 31 43 28 45 23Z'],
	['Side delts', 'M30 31Q17 31 17 48L23 45 29 37Z'],
	['Front delts', 'M32 32L26 43 31 48 36 41Z'],
	['Upper chest', 'M33 32L49 35 49 42 36 41Z'],
	['Chest', 'M35 42L49 43 49 54Q40 57 29 49Z'],
	['Biceps', 'M23 46L29 50Q29 61 20 68L17 61 18 51Z'],
	['Triceps', 'M17 49L15 63 17 68 18 62Z'],
	['Forearms', 'M16 65L20 70 11 90 6 89 9 73Z'],
	[
		'Abs',
		'M43 56L49 55 49 62 42 62ZM42 64L49 64 49 70 42 70ZM42 72L49 72 49 78 42 78ZM42 80L49 80 49 93 44 88Z',
	],
	['Obliques', 'M30 51L41 56 40 81 34 76 35 66Z'],
	['Adductors', 'M37 83L48 95 45 117 40 101Z'],
	['Quads', 'M34 78L39 86 44 117 41 129 33 127Q26 105 34 78ZM31 92L34 118 31 125Q26 113 31 92Z'],
	['Calves', 'M32 132L40 133 43 147 39 168 34 168 30 147Z'],
];
const back: Path[] = [
	['Traps', 'M44 23L49 26 49 51 33 33 42 29Z'],
	['Rear delts', 'M32 32L38 39 24 45 21 37Z'],
	['Side delts', 'M21 36L24 45 17 51Q16 43 21 36Z'],
	['Upper back', 'M26 45L37 40 48 53 44 61 32 53Z'],
	['Lats', 'M29 51Q32 66 37 73L45 62 37 57Z'],
	['Lower back', 'M46 62L49 54 49 86 36 80 38 74Z'],
	['Triceps', 'M24 46L30 48 26 61 20 68 16 60 18 52Z'],
	['Forearms', 'M16 63L21 69 12 89 6 87 9 73Z'],
	['Glutes', 'M34 81L48 86 49 98Q38 103 30 95Z'],
	['Hamstrings', 'M30 97L47 101 43 126 34 129Q29 119 30 97Z'],
	['Calves', 'M34 132L41 132 44 145 41 154 38 169 34 169 33 153 29 145Z'],
];
export const colors: Record<string, string> = {
	Improving: '#60e8c1',
	Steady: '#a59aea',
	'Below previous': '#ffb17b',
	Mixed: '#80c7ff',
	'Need history': '#47485d',
};
export function Body({
	rear = false,
	selected,
	paint,
	choose,
	stage = 0,
}: {
	rear?: boolean;
	selected?: Muscle;
	paint: (m: Muscle) => string;
	choose?: (m: Muscle) => void;
	stage?: number;
}) {
	const size = 1 + stage * 0.023;
	const aura = ['#ada9d1', '#71efae', '#76baff', '#c49aff', '#ffce69', '#ff6a7a', '#8ffaa6'][stage];
	return (
		<svg
			viewBox="-6 0 112 184"
			className="anatomy"
			style={
				choose ? undefined : { filter: 'drop-shadow(0 0 ' + (stage * 2 + 2) + 'px ' + aura + '66)' }
			}
			aria-label={rear ? 'Back muscle map' : 'Front muscle map'}
		>
			<path fill="#505166" d="M42 7Q50 -1 58 7L57 17 54 23 54 30H46V23L43 17Z" />
			{!rear && <path fill="#1b1d2c" d="M43 11L49 13 48 15 44 14ZM57 11L51 13 52 15 56 14Z" />}
			{stage > 0 && <path d="M41 10L45 3 55 3 59 10 50 8Z" fill={aura} />}
			{[1, -1].map((sign) => (
				<g key={sign} transform={'translate(50 0) scale(' + sign * size + ' 1) translate(-50 0)'}>
					<path
						fill="#343548"
						d="M49 25L22 36 15 63 6 88 2 96 4 102 10 97 13 91 22 70 29 53 35 76 29 102 32 132 31 147 35 169 28 177 29 180 40 179 41 164 44 148 42 128 50 96Z"
					/>
					{(rear ? back : front).map(([name, d]) => (
						<path
							key={name}
							d={d}
							fill={paint(name)}
							stroke={selected === name ? 'white' : '#141520'}
							strokeWidth={selected === name ? 1.15 : 0.58}
							strokeLinejoin="round"
							onClick={() => choose?.(name)}
							style={{ cursor: choose ? 'pointer' : 'default' }}
						>
							<title>{name}</title>
						</path>
					))}
					{stage > 1 && <path d="M17 49L23 35 32 31 27 41ZM8 78L15 81 11 90 5 88Z" fill={aura} />}
					{stage > 2 && <path d="M33 32L49 38 49 50 38 42Z" fill="#fbd490" />}
					{stage > 3 && <path d="M34 82L49 87 47 108 30 97Z" fill="#7160bf" />}
				</g>
			))}
		</svg>
	);
}
