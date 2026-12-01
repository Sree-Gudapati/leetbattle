'use client';
import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import type { RecentMatch } from '../../login/controller';
import RankEmblem from '../../_shared/rank-emblem';
import { LEAGUES, leagueFor, leagueIndex } from '../../_shared/leagues';
import { metalColour } from '../../profile/components/league';

// Rank emblems: the rank update after a ladder match ("Road"). The leagues sit
// on a track. The track lights up as the rating counts, the view glides along
// it to the new league on a rank change, which lands with a pop, a beam and a
// ring, then the panel below settles: the league's name, the tag, the bar.

// Timeline (ms): the count starts, the view moves, it arrives, the count
// finishes in the new league, and everything has settled by the end.
const COUNT_FROM = 700;
export const RANK_SWAP_MS = 1500;
const ARRIVE = 2200;
const FINISH = 2800;
export const RANK_END_MS = 3800;
// How far apart the leagues sit on the track, and the emblem's size there.
const GAP = 300;
const SIZE = 240;

const clamp = (v: number) => Math.max(0, Math.min(1, v));
const out3 = (v: number) => 1 - Math.pow(1 - v, 3);
const inOut = (v: number) => (v < 0.5 ? 4 * v * v * v : 1 - Math.pow(-2 * v + 2, 3) / 2);
const back = (v: number) => 1 + 2.7 * Math.pow(v - 1, 3) + 1.7 * Math.pow(v - 1, 2);
const lerp = (a: number, b: number, v: number) => a + (b - a) * v;

// The rating before and after this game, from the player's recent matches
// (GET /me), or null when none of them is this game (unrated, or not reported).
export function rankChangeFor(matches: RecentMatch[] | undefined, gameId: string): { before: number; after: number } | null {
	const entry = matches?.find((match) => match.gameId === gameId);
	return entry ? { before: entry.ratingAfter - entry.change, after: entry.ratingAfter } : null;
}

// How far a rating is through its league, 0 to 1 (always 1 in Diamond).
function through(rating: number, index: number): number {
	const next = LEAGUES[index + 1];
	return next ? clamp((rating - LEAGUES[index].from) / (next.from - LEAGUES[index].from)) : 1;
}

export interface RankFrame {
	// The rating and the change so far, counting.
	shown: number;
	change: number;
	// Which league the view is on, and where the track's light has reached, in
	// leagues along the road (7.42 is 42% of the way from Gold II to Gold III).
	view: number;
	head: number;
	// The league the panel is about, and how full its bar is (0 to 100).
	league: number;
	bar: number;
	tag: '' | 'RANK UP' | 'RANK DOWN';
}

// Everything the rank update shows `t` ms after it starts.
export function rankFrame(t: number, before: number, after: number): RankFrame {
	const seg = (a: number, b: number) => clamp((t - a) / (b - a));
	const from = leagueIndex(leagueFor(before).league);
	const to = leagueIndex(leagueFor(after).league);
	const up = to > from;
	const tag = up ? 'RANK UP' : to < from ? 'RANK DOWN' : '';
	const counted = out3(seg(COUNT_FROM, RANK_SWAP_MS));
	let shown: number;
	let head: number;
	let view = from;
	let league = from;
	if (from === to) {
		shown = Math.round(lerp(before, after, counted));
		head = from + lerp(through(before, from), through(after, from), counted);
	} else {
		// The rating waits on the league line it crosses while the view moves.
		const line = up ? LEAGUES[to].from : LEAGUES[from].from;
		if (t < RANK_SWAP_MS) {
			shown = Math.round(lerp(before, line, counted));
			head = from + lerp(through(before, from), up ? 1 : 0, counted);
		} else if (t < ARRIVE) {
			shown = line;
			head = up ? to : to + 1;
			view = lerp(from, to, inOut(seg(RANK_SWAP_MS, ARRIVE)));
			league = to;
		} else {
			const finished = out3(seg(ARRIVE, FINISH));
			shown = Math.round(lerp(line, after, finished));
			head = to + lerp(up ? 0 : 1, through(after, to), finished);
			view = to;
			league = to;
		}
	}
	return { shown, change: shown - before, view, head, league, bar: Math.round((head - league) * 1000) / 10, tag };
}

const stillMotion = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function'
	&& window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Plays the timeline: the time since it started, or the end with reduced motion.
// It starts at 0 on the server and the first render alike; the effect decides.
function useTimeline(): number {
	const [t, setT] = useState(0);
	useEffect(() => {
		if (stillMotion() || typeof requestAnimationFrame !== 'function') {
			setT(RANK_END_MS);
			return;
		}
		let frame = 0;
		const start = performance.now();
		const tick = (now: number) => {
			const elapsed = now - start;
			setT(Math.min(RANK_END_MS, elapsed));
			if (elapsed < RANK_END_MS) frame = requestAnimationFrame(tick);
		};
		frame = requestAnimationFrame(tick);
		return () => cancelAnimationFrame(frame);
	}, []);
	return t;
}

const hexagon = (r: number) => Array.from({ length: 6 }, (_, k) => {
	const a = (-90 + k * 60) * Math.PI / 180;
	return `${(r * Math.cos(a)).toFixed(1)},${(r * Math.sin(a)).toFixed(1)}`;
}).join(' ');

export default function RankUpdate({ before, after, won, teamSize, onContinue }: {
	before: number;
	after: number;
	// There are no draws: a game with no winner is a no contest, which isn't
	// rated, so it never reaches the rank update.
	won: boolean;
	teamSize?: number;
	onContinue: () => void;
}) {
	const t = useTimeline();
	const seg = (a: number, b: number) => clamp((t - a) / (b - a));
	const frame = rankFrame(t, before, after);
	const from = leagueIndex(leagueFor(before).league);
	const to = leagueIndex(leagueFor(after).league);
	const up = to > from;
	const settle = from === to ? RANK_SWAP_MS : ARRIVE + 200;
	const league = LEAGUES[frame.league];
	const next = LEAGUES[frame.league + 1];
	const gain = after >= before;
	const arrived = up && t >= ARRIVE;
	const ring = out3(seg(ARRIVE, ARRIVE + 700));
	const counting = (t > COUNT_FROM && t < RANK_SWAP_MS) || (from !== to && t > ARRIVE && t < FINISH);
	const nameIn = out3(seg(settle + 100, settle + 500));
	const tagIn = seg(settle + 350, settle + 650);
	const endIn = out3(seg(settle + 600, settle + 1000));
	const x = (index: number) => `calc(50% + ${((index - frame.view) * GAP).toFixed(1)}px)`;
	// The leagues near the view, from two before it to two after.
	const nodes = LEAGUES.map((entry, index) => ({ ...entry, index })).filter(({ index }) => Math.abs(index - frame.view) < 2.6);
	const first = nodes[0].index;
	const last = nodes[nodes.length - 1].index;
	const result = won ? 'VICTORY' : 'DEFEAT';
	const rise = (v: number, by: number): CSSProperties => ({ opacity: v, transform: `translateY(${((1 - v) * by).toFixed(1)}px)` });

	return (
		<main className="relative flex flex-1 flex-col overflow-hidden px-6 pt-10 pb-12">
			<div style={rise(out3(seg(0, 400)), -10)} className="mx-auto flex w-full max-w-[1180px] items-center justify-between">
				<span className="text-[13px] font-extrabold tracking-[0.22em] text-muted">{teamSize ? `RANKED ${teamSize}v${teamSize}` : 'RANKED'}</span>
				<span className={`text-[13px] font-extrabold tracking-[0.22em] ${won ? 'text-primary' : 'text-danger'}`}>{result}</span>
			</div>

			{/* The road: the track, then the leagues on it. */}
			<div className="relative mt-6 h-[260px] shrink-0">
				{arrived && (
					<div aria-hidden="true" className="absolute top-[-120px] h-[250px] w-[140px] -translate-x-1/2 blur-[6px]" style={{ left: '50%', background: 'linear-gradient(180deg, transparent, color-mix(in srgb, var(--lb-metal-gold) 32%, transparent))', opacity: lerp(1, 0.3, seg(ARRIVE + 200, ARRIVE + 1100)) }} />
				)}
				<div aria-hidden="true" className="absolute top-[128px] h-1 bg-line" style={{ left: x(first), width: (last - first) * GAP, opacity: clamp(seg(200, 700)) }} />
				<div aria-hidden="true" className="absolute top-[128px] h-1" style={{ left: x(first), width: Math.max(0, (Math.min(frame.head, last) - first) * GAP), background: metalColour(league.name), opacity: clamp(seg(200, 700)) }} />
				{counting && <div aria-hidden="true" className="absolute top-[124px] size-3 -translate-x-1/2 rounded-full bg-white" style={{ left: x(frame.head) }} />}
				{nodes.map(({ name, index }) => {
					const dist = Math.min(1, Math.abs(index - frame.view));
					const appear = out3(seg(150 + (index - first) * 70, 550 + (index - first) * 70));
					let scale = lerp(1, 0.42, dist);
					if (index === to && up) scale *= 1 + 0.14 * Math.sin(Math.PI * seg(ARRIVE, ARRIVE + 320));
					if (index === from && t < RANK_SWAP_MS) scale *= 0.6 + 0.4 * back(seg(150, 650));
					return (
						<div key={name}>
							<div className="absolute top-[10px]" style={{ left: x(index), transform: `translateX(-50%) scale(${scale.toFixed(3)})`, opacity: appear, filter: `saturate(${lerp(1, 0.5, dist).toFixed(2)}) brightness(${lerp(1, 0.55, dist).toFixed(2)})` }}>
								<RankEmblem league={name} size={SIZE} decorative={dist > 0.5} />
							</div>
							{dist > 0.5 && (
								<span className="absolute w-40 -translate-x-1/2 text-center text-xs font-extrabold tracking-[0.18em] text-muted uppercase" style={{ left: x(index), top: 130 + (SIZE / 2) * scale + 10, opacity: appear }}>{name}</span>
							)}
						</div>
					);
				})}
				{arrived && (
					<svg aria-hidden="true" className="pointer-events-none absolute top-[130px] left-1/2 overflow-visible" width="0" height="0">
						<polygon points={hexagon(110 + 190 * ring)} fill="none" stroke="var(--lb-metal-gold)" strokeWidth={4 * (1 - ring) + 0.5} opacity={1 - ring} />
					</svg>
				)}
			</div>

			<div className="mx-auto mt-6 flex w-full max-w-[560px] flex-col items-center gap-5">
				<span className="text-[30px] font-black tracking-[0.12em] uppercase" style={{ ...rise(nameIn, 12), color: metalColour(league.name) }}>{league.name}</span>
				<div className="flex w-full flex-col gap-3">
					<div className="flex min-h-[30px] items-center justify-between gap-6">
						<span className={`text-[22px] font-extrabold tracking-[-0.01em] ${gain ? 'text-primary' : 'text-danger'}`} style={{ opacity: out3(seg(650, 950)) }}>
							Rating {frame.change >= 0 ? '+' : '−'}{Math.abs(frame.change)}
						</span>
						{frame.tag && (
							<span className={`rounded-[3px] px-3 py-[7px] text-xs leading-none font-black tracking-[0.16em] text-page ${up ? 'bg-[var(--lb-metal-gold)]' : 'bg-danger'}`} style={{ opacity: clamp(tagIn * 2), transform: `scale(${lerp(1.35, 1, back(tagIn)).toFixed(3)})` }}>
								{frame.tag}
							</span>
						)}
					</div>
					<div className="flex items-baseline justify-between text-[13px] text-muted">
						<span>{league.name} starts at {league.from}</span>
						<span className="font-mono text-[15px] font-extrabold text-ink"><span data-testid="rank-shown">{frame.shown}</span>{next ? ` / ${next.from}` : ''}</span>
					</div>
					<div className="relative h-2.5 overflow-hidden bg-raised">
						<div className={`absolute inset-y-0 left-0 ${gain ? 'bg-primary' : 'bg-danger'}`} style={{ width: `${frame.bar}%` }} />
					</div>
				</div>
				<button type="button" onClick={onContinue} style={rise(endIn, 10)} className="lb-press mt-1 inline-flex h-[52px] items-center rounded-md bg-primary px-11 text-[15px] font-black tracking-[0.2em] text-on-primary uppercase hover:brightness-105">
					Continue
				</button>
			</div>
		</main>
	);
}
