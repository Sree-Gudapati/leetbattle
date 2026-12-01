// Rank emblems: the league table, the emblem, the Ladder's rank, the post-match
// rank update ("Road") and how a ladder result hands over to it.
// Pseudocode: test/rank-emblems-test-pseudo.md.
//
// Nothing here talks to a service: the auth context, the router and the queue
// socket are mocked, and the rank update's animation is checked through
// rankFrame, a pure function of the time since it started.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fakeUser } from './helpers';

const mocks = vi.hoisted(() => ({
	user: null as unknown,
	useQueueSocket: vi.fn(),
	push: vi.fn(),
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push, replace: vi.fn() }) }));
vi.mock('../app/login/context', () => ({ useAuth: () => ({ user: mocks.user, isLoading: false }) }));
vi.mock('../app/ladder/socket-context', async (importOriginal) => ({
	...(await importOriginal<typeof import('../app/ladder/socket-context')>()),
	useQueueSocket: () => mocks.useQueueSocket(),
}));

import { leagueFor, leagueIndex } from '../app/_shared/leagues';
import RankEmblem from '../app/_shared/rank-emblem';
import LadderPage from '../app/ladder/page';
import RankUpdate, { RANK_END_MS, RANK_SWAP_MS, rankChangeFor, rankFrame } from '../app/game/components/rank-update';
import ResultScreen from '../app/game/components/result-screen';

// A Gold II player at 742: Gold II runs from 700 to Gold III at 800.
const goldUser = { ...fakeUser, rating: 742, league: 'Gold II', leagueMin: 700, nextLeague: { name: 'Gold III', at: 800 } };

// The emblem's <svg>, found by the league it is named after.
const emblem = (name: string) => screen.getByRole('img', { name });

beforeEach(() => {
	vi.clearAllMocks();
	mocks.user = goldUser;
	mocks.useQueueSocket.mockReturnValue({
		socket: { connected: true, emit: vi.fn() },
		connected: true,
		queue: { queue: null, counts: { '1v1': 0, '2v2': 0, '3v3': 0 } },
		matched: null,
		error: null,
		connect: vi.fn(),
	});
});

afterEach(() => {
	cleanup();
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

describe('Rank emblems: the league table', () => {
	it('puts a rating of 1000 in Platinum I', () => {
		expect(leagueFor(1000).league).toBe('Platinum I');
	});

	// Platinum III's next league is the top one.
	it('makes Diamond, at 2000, the league after 1999', () => {
		expect(leagueFor(1999).nextLeague).toEqual({ name: 'Diamond', at: 2000 });
	});

	it('makes Diamond the top league, with nothing after it', () => {
		expect(leagueFor(2000)).toEqual({ league: 'Diamond', leagueMin: 2000, nextLeague: null });
	});

	it('puts a rating of 742 in Gold II, starting at 700', () => {
		expect(leagueFor(742)).toEqual({ league: 'Gold II', leagueMin: 700, nextLeague: { name: 'Gold III', at: 800 } });
	});

	it('numbers Gold II as league 7 of 0 to 12', () => {
		expect(leagueIndex('Gold II')).toBe(7);
	});

	it('counts an unknown league name as Bronze I', () => {
		expect(leagueIndex('Wood IV')).toBe(0);
	});
});

describe('Rank emblems: the emblem', () => {
	// Screen readers hear the league the emblem stands for.
	it('names the emblem after its league', () => {
		render(<RankEmblem league="Gold II" size={120} />);
		expect(emblem('Gold II')).toBeTruthy();
	});

	// One mark per tier, growing with it: >, >_, </>, { }, then λ.
	it.each([
		['Bronze I', 'prompt'],
		['Silver II', 'terminal'],
		['Gold III', 'code'],
		['Platinum I', 'braces'],
		['Diamond', 'lambda'],
	])('draws %s with the %s mark', (league, mark) => {
		render(<RankEmblem league={league} size={120} />);
		expect(emblem(league).getAttribute('data-mark')).toBe(mark);
	});

	it('draws 2 division chevrons for Gold II', () => {
		render(<RankEmblem league="Gold II" size={120} />);
		expect(emblem('Gold II').querySelectorAll('[data-part="division"]')).toHaveLength(2);
	});

	it('draws no division chevrons for Diamond', () => {
		render(<RankEmblem league="Diamond" size={120} />);
		expect(emblem('Diamond').querySelectorAll('[data-part="division"]')).toHaveLength(0);
	});

	it('gives Platinum wings', () => {
		render(<RankEmblem league="Platinum II" size={120} />);
		expect(emblem('Platinum II').querySelector('[data-part="wings"]')).not.toBeNull();
	});

	it('gives Gold no wings', () => {
		render(<RankEmblem league="Gold II" size={120} />);
		expect(emblem('Gold II').querySelector('[data-part="wings"]')).toBeNull();
	});

	it('gives Diamond a crown', () => {
		render(<RankEmblem league="Diamond" size={120} />);
		expect(emblem('Diamond').querySelector('[data-part="crown"]')).not.toBeNull();
	});

	it('gives Platinum no crown', () => {
		render(<RankEmblem league="Platinum II" size={120} />);
		expect(emblem('Platinum II').querySelector('[data-part="crown"]')).toBeNull();
	});

	it('draws an unknown league as Bronze I', () => {
		render(<RankEmblem league="Wood IV" size={120} />);
		expect(emblem('Bronze I').getAttribute('data-mark')).toBe('prompt');
	});

	it('is as wide as its size', () => {
		render(<RankEmblem league="Gold II" size={96} />);
		expect(emblem('Gold II').getAttribute('width')).toBe('96');
	});
});

describe('Rank emblems: the Ladder', () => {
	const rank = () => screen.getByRole('region', { name: 'Rank' });

	it('shows the player\'s emblem in the Rank region', () => {
		render(<LadderPage />);
		expect(within(rank()).getAllByRole('img', { name: 'Gold II' }).length).toBeGreaterThan(0);
	});

	it('shows the player\'s rating', () => {
		render(<LadderPage />);
		expect(within(rank()).getByTestId('rank-rating').textContent).toBe('742');
	});

	// 742 is 42 of the 100 points from Gold II (700) to Gold III (800).
	it('fills the bar 42% of the way to the next league', () => {
		render(<LadderPage />);
		expect(within(rank()).getByRole('progressbar').getAttribute('aria-valuenow')).toBe('42');
	});

	it('shows where the league starts and where the next one starts', () => {
		render(<LadderPage />);
		expect([within(rank()).getByTestId('rank-from').textContent, within(rank()).getByTestId('rank-to').textContent]).toEqual(['700', '800']);
	});

	// A brand-new player (no rating sent yet) starts in Bronze I.
	it('gives a player with no rating yet Bronze I', () => {
		mocks.user = fakeUser;
		render(<LadderPage />);
		expect(within(rank()).getAllByRole('img', { name: 'Bronze I' }).length).toBeGreaterThan(0);
	});

	// The Ladder's emblem stays still; only the profile's moves with the pointer.
	it('keeps the emblem still', () => {
		render(<LadderPage />);
		fireEvent.pointerMove(within(rank()).getByRole('img', { name: 'Gold II' }), { clientX: 10, clientY: 10 });
		expect(within(rank()).getByRole('img', { name: 'Gold II' }).closest('[style*="rotate"]')).toBeNull();
	});

	// The box was a placeholder: the emblem stands on the page on its own.
	it('no longer labels the region RANK', () => {
		render(<LadderPage />);
		expect(within(rank()).queryByText('RANK')).toBeNull();
	});
});

describe('Rank emblems: finding this match\'s rating change', () => {
	const matches = [
		{ gameId: 'g0', result: 'L' as const, change: -10, ratingAfter: 688, teamSize: 3, playedAt: '2026-11-30T10:00:00Z' },
		{ gameId: 'g1', result: 'W' as const, change: 24, ratingAfter: 712, teamSize: 3, playedAt: '2026-11-30T11:00:00Z' },
	];

	it('works out the rating before and after from this game\'s entry', () => {
		expect(rankChangeFor(matches, 'g1')).toEqual({ before: 688, after: 712 });
	});

	// The report may have failed, or this game wasn't rated.
	it('has nothing to show when no entry is for this game', () => {
		expect(rankChangeFor(matches, 'g2')).toBeNull();
	});
});

describe('Rank emblems: the rank-update timeline', () => {
	it('starts on the rating before the match', () => {
		expect(rankFrame(0, 688, 712).shown).toBe(688);
	});

	it('ends on the rating after the match', () => {
		expect(rankFrame(RANK_END_MS, 688, 712).shown).toBe(712);
	});

	it('ends showing the whole change, +24', () => {
		expect(rankFrame(RANK_END_MS, 688, 712).change).toBe(24);
	});

	// 724 to 742 inside Gold II: partway through, the change is still counting.
	it('has counted some of the change partway through', () => {
		expect(rankFrame((700 + RANK_SWAP_MS) / 2, 724, 742).change).toBeGreaterThan(0);
	});

	it('has not counted all of the change partway through', () => {
		expect(rankFrame((700 + RANK_SWAP_MS) / 2, 724, 742).change).toBeLessThan(18);
	});

	// The number waits on the league line while the view moves along the road.
	it('stops on the league line (700) during a rank up\'s move', () => {
		expect(rankFrame(RANK_SWAP_MS + 100, 688, 712).shown).toBe(700);
	});

	it('starts a rank up on the old league, Gold I', () => {
		expect(rankFrame(0, 688, 712).view).toBe(leagueIndex('Gold I'));
	});

	it('ends a rank up on the new league, Gold II', () => {
		expect(rankFrame(RANK_END_MS, 688, 712).view).toBe(leagueIndex('Gold II'));
	});

	it('says RANK UP on a rank up', () => {
		expect(rankFrame(RANK_END_MS, 688, 712).tag).toBe('RANK UP');
	});

	it('says RANK DOWN on a rank down', () => {
		expect(rankFrame(RANK_END_MS, 708, 692).tag).toBe('RANK DOWN');
	});

	it('has no tag for a change inside one league', () => {
		expect(rankFrame(RANK_END_MS, 724, 742).tag).toBe('');
	});

	// Diamond has no next league, so its bar is always full.
	it('ends with a full bar in Diamond', () => {
		expect(rankFrame(RANK_END_MS, 2010, 2030).bar).toBe(100);
	});
});

describe('Rank emblems: the rank-update screen', () => {
	it('says VICTORY after a win', () => {
		render(<RankUpdate before={688} after={712} won onContinue={vi.fn()} />);
		expect(screen.getByText('VICTORY')).toBeTruthy();
	});

	it('says DEFEAT after a loss', () => {
		render(<RankUpdate before={708} after={692} won={false} onContinue={vi.fn()} />);
		expect(screen.getByText('DEFEAT')).toBeTruthy();
	});

	it('calls onContinue from Continue', async () => {
		const onContinue = vi.fn();
		render(<RankUpdate before={688} after={712} won onContinue={onContinue} />);
		await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
		expect(onContinue).toHaveBeenCalledTimes(1);
	});

	// No animation with reduced motion: the end state shows at once.
	it('shows the final rating straight away with reduced motion', () => {
		vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduce'), media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
		render(<RankUpdate before={688} after={712} won onContinue={vi.fn()} />);
		expect(screen.getByTestId('rank-shown').textContent).toBe('712');
	});
});

describe('Rank emblems: a ladder result hands over to the rank update', () => {
	function renderLadderResult(onLadderDone?: () => void) {
		return render(
			<ResultScreen
				result={{ winner: 'a', reason: 'solved' }}
				myTeam="a"
				scores={{ a: 150, b: 0 }}
				players={[{ userId: 'u1', displayName: 'Ada', team: 'a', connected: true, left: false }]}
				pool={[]}
				solved={{ a: [], b: [] }}
				ladder
				onLadderDone={onLadderDone}
			/>,
		);
	}

	it('calls onLadderDone after the 8 seconds', () => {
		vi.useFakeTimers();
		const onLadderDone = vi.fn();
		renderLadderResult(onLadderDone);
		act(() => {
			vi.advanceTimersByTime(8_000);
		});
		expect(onLadderDone).toHaveBeenCalledTimes(1);
	});

	it('does not open the Ladder itself when given onLadderDone', () => {
		vi.useFakeTimers();
		renderLadderResult(vi.fn());
		act(() => {
			vi.advanceTimersByTime(8_000);
		});
		expect(mocks.push).not.toHaveBeenCalled();
	});
});
