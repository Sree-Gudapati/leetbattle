import { useId } from 'react';
import { LEAGUES, divisionOf, leagueIndex, tierOf } from './leagues';
import type { Tier } from './leagues';

// Rank emblems: a metal hexagon with a dark inner plate and a code mark that
// grows with the tier (>, >_, </>, { }, then λ). Platinum adds wings, Diamond
// (the top league) wings and a crown. Chevrons under the plate count the
// division. Drawn on a 240x240 grid.

const METAL: Record<Tier, { hi: string; mid: string; lo: string; deep: string; well: string }> = {
	bronze: { hi: '#f6d1ab', mid: '#c98a52', lo: '#7c4a22', deep: '#2e1709', well: '#4a2a14' },
	silver: { hi: '#ffffff', mid: '#b9c3cd', lo: '#5f6b77', deep: '#171c22', well: '#323b45' },
	gold: { hi: '#fff3c4', mid: '#e9b440', lo: '#8c5c06', deep: '#261800', well: '#4a3305' },
	platinum: { hi: '#ffffff', mid: '#dcd9e8', lo: '#77728f', deep: '#1b1a26', well: '#38354a' },
	diamond: { hi: '#e8fbff', mid: '#6fc9ee', lo: '#1d6f93', deep: '#06202d', well: '#0f3b52' },
};

const MARKS: Record<Tier, { name: string; d: string }> = {
	bronze: { name: 'prompt', d: 'M106 90 L124 108 L106 126' },
	silver: { name: 'terminal', d: 'M98 90 L116 108 L98 126 M124 126 L142 126' },
	gold: { name: 'code', d: 'M104 90 L88 108 L104 126 M136 90 L152 108 L136 126 M126 86 L114 130' },
	platinum: {
		name: 'braces',
		d: 'M110 82 C99 82 100 92 100 100 C100 105 97 108 92 108 C97 108 100 111 100 116 C100 124 99 134 110 134 M130 82 C141 82 140 92 140 100 C140 105 143 108 148 108 C143 108 140 111 140 116 C140 124 141 134 130 134',
	},
	diamond: { name: 'lambda', d: 'M100 84 L110 84 L140 134 M123 106 L102 134' },
};

const CROWN = 'M80 60 L84 20 L98 40 L108 10 L120 30 L132 10 L142 40 L156 20 L160 60 Z';

// Wings like a badge's: straight blades stacked behind each side of the plate,
// each rising toward its angled tip, the tips stepping in going down.
function wings(blades: number, reach: number): string {
	const at = (points: number[][]) => `M${points.map(([x, y]) => `${x} ${y}`).join(' L')} Z`;
	let d = '';
	for (let i = 0; i < blades; i++) {
		const top = 72 + i * 18;
		const tip = 74 - reach + i * 16;
		const blade = [[78, top], [tip, top - 11], [tip + 11, top + 3], [78, top + 14]];
		d += `${at(blade)} ${at(blade.map(([x, y]) => [240 - x, y]).reverse())} `;
	}
	return d.trim();
}

// One division chevron, the k-th from the top. A small emblem (under 64px)
// draws wider, thicker ones, or they shrink to a hairline and can't be read.
const COMPACT_BELOW = 64;
const chevron = (k: number, compact: boolean) => {
	if (compact) {
		const y = 184 + k * 15;
		return `M82 ${y + 14} L120 ${y} L158 ${y + 14} L158 ${y + 25} L120 ${y + 11} L82 ${y + 25} Z`;
	}
	const y = 194 + k * 13;
	return `M98 ${y + 10} L120 ${y} L142 ${y + 10} L142 ${y + 16} L120 ${y + 6} L98 ${y + 16} Z`;
};

// With `tight`, the drawing is cropped close to the parts a tier has: Bronze
// to Gold have no wings or crown, so their empty sides go and the hexagon
// fills more of its box (the Ladder). Platinum keeps the width for its wings,
// Diamond the height for its crown.
const TIGHT: Record<Tier, string> = {
	bronze: '50 30 140 210', silver: '50 30 140 210', gold: '50 30 140 210',
	platinum: '0 30 240 210', diamond: '0 8 240 232',
};

export default function RankEmblem({ league, size, className, decorative = false, tight = false }: {
	league: string;
	size: number;
	className?: string;
	// Beside text that already names the league, the emblem is hidden from screen readers.
	decorative?: boolean;
	tight?: boolean;
}) {
	const id = useId().replace(/:/g, '');
	const name = LEAGUES[leagueIndex(league)].name;
	const tier = tierOf(name);
	const c = METAL[tier];
	const divisions = divisionOf(name);
	const blades = tier === 'diamond' ? wings(4, 76) : tier === 'platinum' ? wings(3, 66) : '';
	const label = decorative ? { 'aria-hidden': true } : { role: 'img', 'aria-label': name };
	const compact = size < COMPACT_BELOW;
	return (
		<svg
			{...label}
			data-mark={MARKS[tier].name}
			data-compact={compact}
			className={className}
			width={size}
			height={size}
			viewBox={tight ? TIGHT[tier] : '0 0 240 240'}
		>
			<defs>
				<linearGradient id={`${id}f`} x1="0" y1="0" x2="0.6" y2="1">
					<stop offset="0" stopColor={c.hi} />
					<stop offset="0.5" stopColor={c.mid} />
					<stop offset="1" stopColor={c.lo} />
				</linearGradient>
				<linearGradient id={`${id}e`} x1="0" y1="0" x2="0" y2="1">
					<stop offset="0" stopColor={c.hi} />
					<stop offset="1" stopColor={c.lo} />
				</linearGradient>
				<radialGradient id={`${id}w`} cx="0.5" cy="0.2" r="0.9">
					<stop offset="0" stopColor={c.well} />
					<stop offset="1" stopColor={c.deep} />
				</radialGradient>
			</defs>
			{blades && <path data-part="wings" d={blades} fill={`url(#${id}e)`} stroke={c.deep} strokeWidth="2" />}
			{tier === 'diamond' && <path data-part="crown" d={CROWN} fill={`url(#${id}f)`} stroke={c.deep} strokeWidth="2" />}
			<path d="M120 34 L184 71 L184 145 L120 182 L56 145 L56 71 Z" fill={`url(#${id}f)`} stroke={c.deep} strokeWidth="2.5" />
			<path d="M120 38 L180 73 L180 84 L120 50 L60 84 L60 73 Z" fill="#ffffff" fillOpacity="0.22" />
			<path d="M120 50 L170 79 L170 137 L120 166 L70 137 L70 79 Z" fill={`url(#${id}w)`} stroke={c.hi} strokeOpacity="0.55" strokeWidth="1.5" />
			<path d={MARKS[tier].d} fill="none" stroke={c.hi} strokeWidth="9" strokeLinecap="square" strokeLinejoin="miter" />
			{Array.from({ length: divisions }, (_, k) => (
				<path key={k} data-part="division" d={chevron(k, compact)} fill={`url(#${id}e)`} stroke={c.deep} strokeWidth="1.5" />
			))}
		</svg>
	);
}
