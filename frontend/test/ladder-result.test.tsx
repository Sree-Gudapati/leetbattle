// US-7-T-3: the result screen of a ladder game (app/game/components/result-screen.tsx)
// Acceptance criteria covered:
//  17. When a ladder game ends, the result screen has no Play again button and
//      sends the player to the Ladder 8 seconds after the result shows
//  18. When a lobby game ends, the result screen still offers Play again (to
//      the lobby) and does not send the player anywhere on its own
//
// Pure rendering: the router is mocked, no sockets, no backend.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';

const mocks = vi.hoisted(() => ({ push: vi.fn() }));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push, replace: vi.fn() }) }));

import ResultScreen from '../app/game/components/result-screen';

// How long a ladder result shows before the player goes back to the Ladder.
const BACK_TO_LADDER_MS = 8_000;

function renderResult(ladder: boolean) {
	return render(
		<ResultScreen
			result={{ winner: 'a', reason: 'solved' }}
			myTeam="a"
			scores={{ a: 150, b: 0 }}
			players={[{ userId: 'u1', displayName: 'Ada', team: 'a', connected: true, left: false }]}
			pool={[]}
			solved={{ a: [], b: [] }}
			ladder={ladder}
		/>,
	);
}

function after(ms: number) {
	act(() => {
		vi.advanceTimersByTime(ms);
	});
}

beforeEach(() => {
	vi.clearAllMocks();
	vi.useFakeTimers();
});

afterEach(() => {
	cleanup();
	vi.useRealTimers();
});

describe('US-7-T-3 a ladder game\'s result screen (criterion 17)', () => {
	it('US-7-T-3 has no Play again button', () => {
		renderResult(true);

		expect(screen.queryByRole('link', { name: 'Play again' })).toBeNull();
	});

	it('US-7-T-3 still offers a way Home', () => {
		renderResult(true);

		expect(screen.getByRole('link', { name: 'Home' }).getAttribute('href')).toBe('/');
	});

	it('US-7-T-3 tells the player they are going back to the Ladder', () => {
		renderResult(true);

		expect(screen.getByText(/Back to the Ladder in/)).toBeTruthy();
	});

	it('US-7-T-3 stays on the result until the 8 seconds are up', () => {
		renderResult(true);
		after(BACK_TO_LADDER_MS - 100);

		expect(mocks.push).not.toHaveBeenCalled();
	});

	it('US-7-T-3 sends the player to the Ladder 8 seconds after the result shows', () => {
		renderResult(true);
		after(BACK_TO_LADDER_MS);

		expect(mocks.push).toHaveBeenCalledWith('/ladder');
	});

	it('US-7-T-3 does not send a player who already left the result screen', () => {
		const view = renderResult(true);
		view.unmount();
		after(BACK_TO_LADDER_MS);

		expect(mocks.push).not.toHaveBeenCalled();
	});
});

describe('US-7-T-3 a lobby game\'s result screen is unchanged (criterion 18)', () => {
	it('US-7-T-3 still offers Play again, to the lobby', () => {
		renderResult(false);

		expect(screen.getByRole('link', { name: 'Play again' }).getAttribute('href')).toBe('/lobby');
	});

	it('US-7-T-3 does not send the player anywhere on its own', () => {
		renderResult(false);
		after(BACK_TO_LADDER_MS * 2);

		expect(mocks.push).not.toHaveBeenCalled();
	});
});
