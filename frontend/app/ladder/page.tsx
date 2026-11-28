'use client';
import { useEffect, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import RequireAuth from '../login/protected';
import { useAuth } from '../login/context';
import HomeTopBar from '../_home/components/topbar';
import { markLadderGame } from '../_shared/ladder-games';
import { useQueueSocket } from './socket-context';
import type { PartyMember, QueueMode } from './socket-context';

const QUEUE_MODES: QueueMode[] = ['1v1', '2v2', '3v3'];
// Players a match needs: two teams of 1, 2 or 3.
const PLAYERS: Record<QueueMode, number> = { '1v1': 2, '2v2': 4, '3v3': 6 };
const TEAM_SIZE: Record<QueueMode, number> = { '1v1': 1, '2v2': 2, '3v3': 3 };
// Seats on the biggest team: the team circles always render this many, so
// switching team size animates them instead of adding and removing them.
const MAX_TEAM = 3;
// One circle plus the gap after it; the row shifts by half of this per hidden seat.
const SLOT_STEP_PX = 56;
// Short on purpose: GameService starts the match 5 seconds after creating it,
// so every player still reaches the game page in time.
const COUNTDOWN_SECONDS = 2;
const BUTTON = 'lb-press inline-flex h-11 w-full items-center justify-center rounded-[10px] px-4 text-sm font-semibold disabled:cursor-not-allowed';
const OUTLINE_BUTTON = `${BUTTON} border border-line text-ink hover:bg-raised`;
const EASE_OUT = 'ease-[cubic-bezier(0.22,1,0.36,1)]';

// idle: nobody queued. queued / dim: the player's card and the others while
// they wait. found / leaving: the chosen card and the others once matched.
type CardState = 'idle' | 'queued' | 'dim' | 'found' | 'leaving';

const FRAME: Record<CardState, string> = {
	idle: 'bg-line hover:-translate-y-0.5',
	queued: 'lb-card-trace -translate-y-1',
	dim: 'bg-line opacity-45 hover:opacity-80',
	found: 'lb-card-found bg-primary',
	leaving: 'lb-card-leaving bg-line',
};

function clock(seconds: number) {
	return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

// Counts up from 0:00 while the player waits. The page remounts it (by key)
// for each queue they join, so it starts over.
function QueueTimer() {
	const [seconds, setSeconds] = useState(0);
	useEffect(() => {
		const id = setInterval(() => setSeconds((current) => current + 1), 1000);
		return () => clearInterval(id);
	}, []);
	return <>{clock(seconds)}</>;
}

// "Match found" and 2, 1 in the lobby's digit style, then the game page.
function MatchCountdown({ gameId }: { gameId: string }) {
	const router = useRouter();
	const [left, setLeft] = useState(COUNTDOWN_SECONDS);
	// The game opens on a timer set once, so a slow render never delays it.
	useEffect(() => {
		const tick = setInterval(() => setLeft((current) => current - 1), 1000);
		const open = setTimeout(() => {
			// So the result screen sends the player back to the Ladder.
			markLadderGame(gameId);
			router.push(`/game/${gameId}`);
		}, COUNTDOWN_SECONDS * 1000);
		return () => {
			clearInterval(tick);
			clearTimeout(open);
		};
	}, [gameId, router]);
	const shown = Math.max(left, 1);

	return (
		<>
			<h1 className="lb-fade-in m-0 text-sm font-semibold text-primary">Match found</h1>
			<p key={shown} data-testid="match-countdown" className="lb-digit m-0 font-mono text-[96px] leading-none font-extrabold" aria-hidden="true">{shown}</p>
			<span className="sr-only" aria-live="assertive">Starting in {shown}</span>
		</>
	);
}

// One thin bar per seat, filled for each player waiting. Once matched, the
// first half turns into the player's team color and the second into the rival's.
function SeatBars({ need, count, found }: { need: number; count: number; found: boolean }) {
	return (
		<div className="grid w-full gap-1.5" style={{ gridTemplateColumns: `repeat(${need}, minmax(0, 1fr))` }} aria-hidden="true">
			{Array.from({ length: need }, (_, seat) => {
				const filled = found || seat < count;
				const color = found && seat >= need / 2 ? 'bg-secondary' : 'bg-primary';
				return (
					<div key={seat} className={`h-1.5 overflow-hidden rounded-[3px] bg-line ${found && seat === need / 2 - 1 ? 'mr-2.5' : ''}`}>
						<span
							data-seat=""
							data-filled={String(filled)}
							className={`block h-full origin-left ${color} ${filled ? 'scale-x-100' : 'scale-x-0'} transition-[scale,background-color] duration-[240ms] ${EASE_OUT}`}
							style={found ? { transitionDelay: `${120 + seat * 40}ms` } : undefined}
						/>
					</div>
				);
			})}
		</div>
	);
}

// The player's team: one circle per seat, the player first, teammates who
// joined the party next, and a question mark for each open seat.
function TeamCircles({ seats, teammates }: { seats: number; teammates: PartyMember[] }) {
	const { user } = useAuth();
	const you = user?.name?.trim() || user?.email || '?';
	const people = [{ label: 'You', name: you }, ...teammates.map(({ displayName }) => ({ label: displayName, name: displayName }))];
	return (
		<div role="group" aria-label="Your team" className="flex justify-center">
			<div className="lb-party-row flex gap-3" style={{ transform: `translateX(${((MAX_TEAM - seats) * SLOT_STEP_PX) / 2}px)` }}>
				{Array.from({ length: MAX_TEAM }, (_, seat) => {
					const shown = seat < seats;
					const person = people[seat];
					return (
						<span
							key={seat}
							data-party-slot=""
							data-shown={String(shown)}
							aria-label={shown ? person?.label ?? 'Open seat' : undefined}
							aria-hidden={shown ? undefined : true}
							className={`lb-party-slot flex size-11 items-center justify-center rounded-full text-sm font-bold ${person ? 'bg-primary text-on-primary' : 'border border-dashed border-line text-muted'}`}
						>
							{person ? person.name.charAt(0).toUpperCase() : '?'}
						</span>
					);
				})}
			</div>
		</div>
	);
}

function Dialog({ title, children }: { title: string; children: ReactNode }) {
	return (
		<div className="fixed inset-0 z-40 flex items-center justify-center bg-page/70 px-4">
			<div role="dialog" aria-modal="true" aria-labelledby="ladder-dialog-title" className="lb-enter flex w-full max-w-sm flex-col gap-4 rounded-xl border border-line bg-surface p-6 shadow-lg">
				<h2 id="ladder-dialog-title" className="m-0 text-lg font-bold">{title}</h2>
				{children}
			</div>
		</div>
	);
}

// The invite link for the player's party, ready to copy and send.
function InviteDialog({ partyId, onClose }: { partyId: string | null; onClose: () => void }) {
	const [copied, setCopied] = useState(false);
	const link = partyId ? `${window.location.origin}/ladder?party=${partyId}` : '';
	return (
		<Dialog title="Invite friends">
			<p className="m-0 text-sm text-muted">Send this link to a friend. Once they accept, they queue on your team.</p>
			<input
				readOnly
				aria-label="Invite link"
				value={link}
				placeholder="Creating link…"
				onFocus={(event) => event.currentTarget.select()}
				className="h-11 w-full rounded-[10px] border border-line bg-raised px-3 font-mono text-sm text-ink"
			/>
			<div className="flex justify-end gap-3">
				<button type="button" onClick={onClose} className={`${OUTLINE_BUTTON} w-auto`}>Done</button>
				<button
					type="button"
					disabled={!partyId}
					onClick={() => void navigator.clipboard.writeText(link).then(() => setCopied(true))}
					className={`${BUTTON} w-auto bg-primary text-on-primary disabled:opacity-40`}
				>
					{copied ? 'Copied' : 'Copy link'}
				</button>
			</div>
		</Dialog>
	);
}

// Shown to a player who opened an invite link: they only join once they say so.
function JoinPartyPrompt({ onAnswer }: { onAnswer: (_join: boolean) => void }) {
	return (
		<Dialog title="Join this party?">
			<p className="m-0 text-sm text-muted">A friend invited you to queue on their team. If they&apos;re already waiting, you join their queue.</p>
			<div className="flex justify-end gap-3">
				<button type="button" onClick={() => onAnswer(false)} className={`${OUTLINE_BUTTON} w-auto`}>Not now</button>
				<button type="button" autoFocus onClick={() => onAnswer(true)} className={`${BUTTON} w-auto bg-primary text-on-primary`}>Join party</button>
			</div>
		</Dialog>
	);
}

function Ladder() {
	const { user } = useAuth();
	const router = useRouter();
	const { socket, connected, queue, party, matched, error, connect } = useQueueSocket();
	const [inviting, setInviting] = useState(false);
	// The party id from an invite link (?party=...), until the player answers.
	const [invite, setInvite] = useState<string | null>(null);
	const waitingIn = queue?.queue ?? null;
	// QueueService takes the player out of the queue as it matches them, so the
	// reveal uses the last queue they were in.
	const [lastQueue, setLastQueue] = useState<QueueMode | null>(null);
	if (waitingIn && waitingIn !== lastQueue) setLastQueue(waitingIn);
	const chosen = matched ? lastQueue : waitingIn;
	const chosenIndex = chosen ? QUEUE_MODES.indexOf(chosen) : -1;

	useEffect(() => {
		connect();
	}, [connect]);

	useEffect(() => {
		setInvite(new URLSearchParams(window.location.search).get('party'));
	}, []);

	const me = user?.id;
	const teammates = party?.members.filter((member) => member.userId !== me) ?? [];
	const partySize = teammates.length + 1;
	const seats = chosen ? TEAM_SIZE[chosen] : partySize;
	// Only the member who queued the party can move it to another queue.
	const teammateQueued = Boolean(waitingIn && party?.queuedBy && party.queuedBy !== me);

	function answerInvite(join: boolean) {
		if (join && invite) socket?.emit('party:join', invite);
		setInvite(null);
		router.replace('/ladder');
	}

	function openInvite() {
		if (!party) socket?.emit('party:create');
		setInviting(true);
	}

	function stateOf(mode: QueueMode): CardState {
		if (matched) return mode === chosen ? 'found' : chosen ? 'leaving' : 'dim';
		if (waitingIn) return mode === waitingIn ? 'queued' : 'dim';
		return 'idle';
	}

	return (
		<div className="flex flex-1 flex-col">
			<HomeTopBar />
			<main className="mx-auto flex w-full max-w-[1040px] flex-1 flex-col gap-10 px-6 pt-16 pb-16">
				<div className="flex min-h-[150px] flex-col items-center justify-center gap-2.5 text-center">
					{matched ? (
						<MatchCountdown gameId={matched.gameId} />
					) : (
						<>
							<h1 key={waitingIn ? 'finding' : 'ladder'} className="lb-rise m-0 text-[44px] leading-[1.05] font-extrabold tracking-[-0.04em]">
								{waitingIn ? 'Finding players' : 'Ladder'}
							</h1>
							<p className="m-0 text-muted">
								{waitingIn ? 'Keep this tab open, the match starts the moment the seats fill' : 'Queue for a 1v1, 2v2 or 3v3 match'}
							</p>
						</>
					)}
				</div>
				<TeamCircles seats={seats} teammates={teammates} />
				<div className="grid gap-5 md:grid-cols-3">
					{QUEUE_MODES.map((mode, index) => {
						const state = stateOf(mode);
						const need = PLAYERS[mode];
						const count = state === 'found' ? need : queue?.counts[mode] ?? 0;
						const teams = mode === '1v1' ? ['You', 'Rival'] : ['Your team', 'Rival team'];
						const position = { '--lb-shift': 1 - index, '--lb-side': index < chosenIndex ? -1 : 1 } as CSSProperties;
						return (
							<div key={mode} className="lb-enter" style={{ animationDelay: `${index * 40}ms` }} aria-hidden={state === 'leaving' || undefined}>
								<div data-mode={mode} data-state={state} className={`lb-card-move rounded-2xl p-px ${FRAME[state]}`} style={position}>
									<section aria-label={`${mode} queue`} className="flex min-h-[300px] flex-col items-center gap-[22px] rounded-[15px] bg-surface px-6 pt-7 pb-6 text-center">
										<div className="flex flex-col items-center gap-2">
											<span className="font-mono text-[52px] leading-none font-extrabold tracking-[-0.04em]">{mode}</span>
											<span className="min-h-[18px] font-mono text-sm text-muted">{state === 'queued' && <QueueTimer key={mode} />}</span>
										</div>
										<div className="flex w-full flex-col items-center gap-2.5">
											<SeatBars need={need} count={count} found={state === 'found'} />
											{state === 'found' ? (
												<div className="lb-fade-in flex w-full justify-between text-[13px] font-semibold">
													<span className="text-primary">{teams[0]}</span>
													<span className="text-secondary">{teams[1]}</span>
												</div>
											) : (
												<p className="m-0 text-sm text-muted">{`${count} of ${need} players`}</p>
											)}
										</div>
										<div className="mt-auto w-full">
											{state === 'found' && (
												<button type="button" disabled className={`${BUTTON} bg-primary text-on-primary`}>Starting</button>
											)}
											{state === 'queued' && (
												<div className="flex flex-col gap-2">
													{TEAM_SIZE[mode] > 1 && (
														<button type="button" onClick={openInvite} className={OUTLINE_BUTTON}>
															Invite friends
														</button>
													)}
													<button type="button" onClick={() => socket?.emit('queue:leave')} className={OUTLINE_BUTTON}>
														Leave queue
													</button>
												</div>
											)}
											{state !== 'found' && state !== 'queued' && (
												<button
													type="button"
													onClick={() => socket?.emit('queue:join', mode)}
													disabled={!connected || Boolean(matched) || teammateQueued || partySize > TEAM_SIZE[mode]}
													className={`${BUTTON} lb-press-lift bg-primary text-on-primary disabled:opacity-40`}
												>
													Join {mode}
												</button>
											)}
										</div>
									</section>
								</div>
							</div>
						);
					})}
				</div>
				{error && <div role="alert" className="rounded-xl border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-danger">{error.message}</div>}
			</main>
			{inviting && <InviteDialog partyId={party?.partyId ?? null} onClose={() => setInviting(false)} />}
			{invite && !inviting && <JoinPartyPrompt onAnswer={answerInvite} />}
		</div>
	);
}

export default function LadderPage() {
	return (
		<RequireAuth>
			<Ladder />
		</RequireAuth>
	);
}
