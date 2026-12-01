'use client';
import { useState } from 'react';
import type { CSSProperties, PointerEvent } from 'react';
import RankEmblem from './rank-emblem';
import { LEAGUES, leagueIndex, tierOf } from './leagues';

// Rank emblems: the emblem with the player card's shine. It tilts toward the
// pointer, and a small light follows the pointer across the plate. The higher
// the league, the stronger the light (Bronze I is nearly matte). There is no
// shine sweep of its own; with reduced motion it never tilts.
const LIGHT: Record<string, string> = {
	bronze: '211,154,100', silver: '195,203,212', gold: '242,193,78', platinum: '227,225,236', diamond: '127,212,245',
};
// The plate's hexagon, as a share of the emblem's box.
const PLATE = 'polygon(50% 14.2%, 76.7% 29.6%, 76.7% 60.4%, 50% 75.8%, 23.3% 60.4%, 23.3% 29.6%)';

const stillMotion = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function'
	&& window.matchMedia('(prefers-reduced-motion: reduce)').matches;

interface Tilt { rx: number; ry: number; gx: number; gy: number }

// `className` sizes it from CSS instead of `size` (the profile scales it with the window).
export default function ShinyEmblem({ league, size, decorative, testId, className }: { league: string; size: number; decorative?: boolean; testId?: string; className?: string }) {
	const [tilt, setTilt] = useState<Tilt | null>(null);
	const shine = 0.2 + (leagueIndex(league) / (LEAGUES.length - 1)) * 0.8;
	const rgb = LIGHT[tierOf(league)];
	function move(event: PointerEvent<HTMLDivElement>) {
		if (stillMotion()) return;
		const box = event.currentTarget.getBoundingClientRect();
		const x = Math.min(1, Math.max(0, (event.clientX - box.left) / (box.width || 1)));
		const y = Math.min(1, Math.max(0, (event.clientY - box.top) / (box.height || 1)));
		setTilt({ rx: (0.5 - y) * 22, ry: (x - 0.5) * 26, gx: x * 100, gy: y * 100 });
	}
	const gx = tilt?.gx ?? 35;
	const gy = tilt?.gy ?? 25;
	const style: CSSProperties = {
		...(className ? {} : { width: size, height: size }),
		transform: `perspective(700px) rotateX(${(tilt?.rx ?? 0).toFixed(2)}deg) rotateY(${(tilt?.ry ?? 0).toFixed(2)}deg)${tilt ? ' scale(1.04)' : ''}`,
		transition: tilt ? 'transform 80ms linear' : 'transform 600ms cubic-bezier(.2,.9,.3,1.2)',
	};
	const light: CSSProperties = {
		clipPath: PLATE,
		opacity: tilt ? 1 : 0.45,
		background: `radial-gradient(circle at ${gx.toFixed(1)}% ${gy.toFixed(1)}%, rgba(255,255,255,${(0.7 * shine).toFixed(2)}), rgba(${rgb},${(0.2 * shine).toFixed(2)}) 14%, transparent 30%)`,
	};
	return (
		<div data-testid={testId} className={`lb-shiny relative ${className ?? ''}`} style={style} onPointerMove={move} onPointerLeave={() => setTilt(null)}>
			<RankEmblem league={league} size={size} decorative={decorative} />
			<div aria-hidden="true" className="pointer-events-none absolute inset-0 mix-blend-screen transition-opacity duration-300" style={light} />
		</div>
	);
}
