// US-7-T-3: coming back to the Ladder after a match (app/ladder)
// Acceptance criteria covered:
//  17. (first half) A match made on the Ladder is remembered as a ladder game,
//      so its result screen knows to send the player back to the Ladder
//  22. A player who comes back to the Ladder after a match can join a queue
//      straight away: the page doesn't show the old match and doesn't open the
//      finished game
//
// The bug: Next.js (cacheComponents) keeps pages the player has left alive in
// a hidden React <Activity>. Leaving the Ladder for the game runs the page's
// effect cleanups (the queue socket closes), but its state stays. When the
// player came back, the old "Match found" state came back with it: the Join
// buttons stayed disabled and the countdown opened the finished game again.
// These tests render the real Ladder layout and page inside <Activity>, hide
// it (off to the game) and show it again (back to the Ladder).
//
// socket.io-client is replaced with a fake, so nothing talks to QueueService.
import { Activity } from 'react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { fakeUser } from './helpers';

const mocks = vi.hoisted(() => ({
	io: vi.fn(),
	push: vi.fn(),
	replace: vi.fn(),
}));

vi.mock('socket.io-client', () => ({ io: (...args: unknown[]) => mocks.io(...args) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push, replace: mocks.replace }) }));
vi.mock('../app/login/context', () => ({ useAuth: () => ({ user: fakeUser, isLoading: false }) }));

import LadderLayout from '../app/ladder/layout';
import LadderPage from '../app/ladder/page';
import { isLadderGame } from '../app/_shared/ladder-games';

type Handler = (_payload?: unknown) => void;

// A stand-in socket. `fire` plays a server event to the page.
function fakeSocket() {
	const handlers = new Map<string, Handler[]>();
	const socket = {
		connected: false,
		on: vi.fn((event: string, handler: Handler) => {
			handlers.set(event, [...(handlers.get(event) ?? []), handler]);
			return socket;
		}),
		connect: vi.fn(),
		disconnect: vi.fn(),
		emit: vi.fn(),
	};
	const fire = (event: string, payload?: unknown) => {
		for (const handler of handlers.get(event) ?? []) handler(payload);
	};
	return { socket, fire };
}

let sockets: ReturnType<typeof fakeSocket>[];
const NO_ONE_QUEUED = { '1v1': 0, '2v2': 0, '3v3': 0 };

function ladder(mode: 'visible' | 'hidden'): ReactNode {
	return (
		<Activity mode={mode}>
			<LadderLayout>
				<LadderPage />
			</LadderLayout>
		</Activity>
	);
}

// The latest socket connects and QueueService says the player is in no queue.
function connectLatest() {
	const latest = sockets[sockets.length - 1];
	act(() => {
		latest.socket.connected = true;
		latest.fire('connect');
		latest.fire('queue:state', { queue: null, counts: NO_ONE_QUEUED });
	});
}

// Opens the Ladder, gets matched into game-1, and runs the countdown out, so
// the page opens the game. Returns the render result, to hide and show it.
function playLadderMatch() {
	const view = render(ladder('visible'));
	connectLatest();
	act(() => {
		sockets[0].fire('queue:state', { queue: '2v2', counts: { ...NO_ONE_QUEUED, '2v2': 4 } });
		sockets[0].fire('queue:matched', { gameId: 'game-1' });
	});
	// "MATCH FOUND", then the match-start screen, then the game opens (3.4s).
	act(() => {
		vi.advanceTimersByTime(4_000);
	});
	return view;
}

// Off to the game page (the Ladder is hidden, not unmounted), then back.
function goToGameAndBack(view: ReturnType<typeof render>) {
	view.rerender(ladder('hidden'));
	view.rerender(ladder('visible'));
	connectLatest();
}

beforeEach(() => {
	vi.clearAllMocks();
	vi.useFakeTimers();
	sessionStorage.clear();
	window.history.replaceState({}, '', '/ladder');
	sockets = [];
	mocks.io.mockImplementation(() => {
		const fake = fakeSocket();
		sockets.push(fake);
		return fake.socket;
	});
	localStorage.setItem('authToken', 'token-1');
});

afterEach(() => {
	cleanup();
	vi.useRealTimers();
	localStorage.clear();
});

describe('US-7-T-3 a ladder match is remembered as one (criterion 17)', () => {
	it('US-7-T-3 marks the game the Ladder opens as a ladder game', () => {
		playLadderMatch();

		// The game page reads this to send the player back to the Ladder afterwards.
		expect(isLadderGame('game-1')).toBe(true);
	});

	it('US-7-T-3 does not mark any other game as a ladder game', () => {
		playLadderMatch();

		expect(isLadderGame('game-2')).toBe(false);
	});
});

describe('US-7-T-3 coming back to the Ladder after a match (criterion 22)', () => {
	it('US-7-T-3 opens the game once when the match is made', () => {
		playLadderMatch();

		expect(mocks.push).toHaveBeenCalledWith('/game/game-1');
	});

	it('US-7-T-3 opens a fresh queue connection when the player comes back', () => {
		const view = playLadderMatch();
		goToGameAndBack(view);

		// One socket for the first visit, a new one for the second.
		expect(sockets.length).toBe(2);
	});

	it('US-7-T-3 no longer shows MATCH FOUND when the player comes back', () => {
		const view = playLadderMatch();
		goToGameAndBack(view);

		expect(screen.queryByText('MATCH FOUND')).toBeNull();
	});

	it('US-7-T-3 lets the player join a queue straight away when they come back', () => {
		const view = playLadderMatch();
		goToGameAndBack(view);

		expect((screen.getByRole('button', { name: 'PLAY' }) as HTMLButtonElement).disabled).toBe(false);
	});

	it('US-7-T-3 does not open the finished game again when the player comes back', () => {
		const view = playLadderMatch();
		goToGameAndBack(view);
		act(() => {
			vi.advanceTimersByTime(5_000);
		});

		// Only the push from the match itself, none from coming back.
		expect(mocks.push).toHaveBeenCalledTimes(1);
	});

	it('US-7-T-3 shows the party QueueService sends after the player comes back', () => {
		const view = playLadderMatch();
		goToGameAndBack(view);
		act(() => sockets[1].fire('party:state', {
			partyId: 'party-1',
			members: [{ userId: fakeUser.id, displayName: 'Ada' }, { userId: 'u2', displayName: 'Bob' }],
			queuedBy: null,
		}));

		// The teammate who came back with them is in their team's seats again.
		expect(screen.getByRole('complementary', { name: 'Your team' }).textContent).toContain('Bob');
	});
});
