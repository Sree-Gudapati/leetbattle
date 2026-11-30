// US-7-T-3: Ladder parties: Ladder page (app/ladder/page.tsx)
// Acceptance criteria covered:
//   1. A player who has picked the 2v2 or 3v3 queue (before or after pressing
//      PLAY) sees a rectangular invite button next to the YOUR TEAM label.
//   2. A player in the 1v1 queue does not see the invite button.
//   3. Clicking the invite button opens a popup with an invite link.
//   4. A signed-in player who opens the invite link sees a prompt asking if they
//      want to join the party, and is only added after they confirm.
//   7. When a player joins the party, an open seat in the "Your team" column
//      changes to show that player for every member of the party.
//   8. The team seats show by default on the Ladder page (their motion is
//      covered by the US-10-T-10 Ladder tests).
//   9. When one party member clicks to join a queue, the whole party is queued
//      and the other members can't click the queue button.
//  13. A party of 3 can't join the 2v2 or 1v1 queue, and a party of 2 can't
//      join the 1v1 queue.
// The page is the US-10-T-10 Ladder: a Team size tile, PLAY, then WAITING with
// a square Leave button beside it, and the team seats down the sides.
// The queue socket context is mocked; `emit` records what the page sends, so
// nothing here talks to QueueService. The signed-in player is fakeUser (u1, Ada).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fakeUser } from './helpers';

const ladderMocks = vi.hoisted(() => ({
	useQueueSocket: vi.fn(),
	emit: vi.fn(),
	connect: vi.fn(),
	push: vi.fn(),
	replace: vi.fn(),
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: ladderMocks.push, replace: ladderMocks.replace }) }));
vi.mock('../app/login/context', () => ({ useAuth: () => ({ user: fakeUser, isLoading: false }) }));
vi.mock('../app/ladder/socket-context', () => ({
	useQueueSocket: () => ladderMocks.useQueueSocket(),
}));

import LadderPage from '../app/ladder/page';

type QueueMode = '1v1' | '2v2' | '3v3';

interface PartyMember {
	userId: string;
	displayName: string;
}

interface Party {
	partyId: string;
	members: PartyMember[];
	queuedBy: string | null;
}

const ME: PartyMember = { userId: 'u1', displayName: 'Ada' };
const BOB: PartyMember = { userId: 'u2', displayName: 'Bob' };
const CY: PartyMember = { userId: 'u3', displayName: 'Cy' };

function partyOf(members: PartyMember[], queuedBy: string | null = null): Party {
	return { partyId: 'party-1', members, queuedBy };
}

interface QueueOptions {
	queue?: QueueMode | null;
	party?: Party | null;
}

// Default: connected, not queued, not in a party, no match, no error.
function configureQueue({ queue = null, party = null }: QueueOptions = {}) {
	ladderMocks.useQueueSocket.mockReturnValue({
		socket: { connected: true, emit: ladderMocks.emit },
		connected: true,
		queue: { queue, counts: { '1v1': 0, '2v2': 0, '3v3': 0 } },
		party,
		matched: null,
		error: null,
		connect: ladderMocks.connect,
	});
}

const playButton = () => screen.getByRole('button', { name: 'PLAY' }) as HTMLButtonElement;

// The seats in the player's own team column, and the name written on each.
const seats = () => Array.from(screen.getByRole('complementary', { name: 'Your team' }).querySelectorAll('[data-seat]'));
const seatNames = () => seats().map((seat) => seat.querySelector('[data-seat-name]')?.textContent);
const filledSeats = () => seats().filter((seat) => seat.getAttribute('data-filled') === 'true');

async function pickSize(size: QueueMode) {
	await userEvent.click(screen.getByRole('button', { name: /^Team size/ }));
	await userEvent.click(screen.getByRole('button', { name: size }));
}

beforeEach(() => {
	vi.clearAllMocks();
	window.history.replaceState({}, '', '/ladder');
	configureQueue();
});

afterEach(() => cleanup());

describe('US-7-T-3 invite button (criteria 1 and 2)', () => {
	it.each(['2v2', '3v3'] as QueueMode[])('US-7-T-3 shows an Invite friends button while waiting in the %s queue', (mode) => {
		configureQueue({ queue: mode });
		render(<LadderPage />);

		expect(screen.getByRole('button', { name: 'Invite friends' })).toBeTruthy();
	});

	// The button lives in the header above the player's team seats, beside the
	// YOUR TEAM label (it used to sit beside Leave, under the rank card).
	it('US-7-T-3 puts the invite button next to the YOUR TEAM label', () => {
		configureQueue({ queue: '2v2' });
		render(<LadderPage />);
		const invite = screen.getByRole('button', { name: 'Invite friends' });

		expect(invite.parentElement?.textContent).toContain('YOUR TEAM');
	});

	it('US-7-T-3 no longer puts the invite button beside Leave', () => {
		configureQueue({ queue: '2v2' });
		render(<LadderPage />);
		const leaveRow = screen.getByRole('button', { name: 'Leave' }).parentElement as HTMLElement;

		expect(within(leaveRow).queryByRole('button', { name: 'Invite friends' })).toBeNull();
	});

	// A rectangle to fit the label's row: a short fixed height, not Leave's
	// 72px square.
	it('US-7-T-3 makes the invite button a rectangle, not the square Leave button', () => {
		configureQueue({ queue: '2v2' });
		render(<LadderPage />);

		expect(screen.getByRole('button', { name: 'Invite friends' }).className).not.toContain('size-[72px]');
	});

	it('US-7-T-3 gives the invite button a short fixed height for the label row', () => {
		configureQueue({ queue: '2v2' });
		render(<LadderPage />);

		expect(screen.getByRole('button', { name: 'Invite friends' }).className).toMatch(/\bh-7\b/);
	});

	// The team column ignores the mouse (pointer-events-none), so the button
	// has to take clicks back for itself.
	it('US-7-T-3 keeps the invite button clickable inside the team column', () => {
		configureQueue({ queue: '2v2' });
		render(<LadderPage />);

		expect(screen.getByRole('button', { name: 'Invite friends' }).className).toContain('pointer-events-auto');
	});

	it('US-7-T-3 does not show the invite button while waiting in the 1v1 queue', () => {
		configureQueue({ queue: '1v1' });
		render(<LadderPage />);

		expect(screen.queryByRole('button', { name: 'Invite friends' })).toBeNull();
	});

	// The button shows by default, not only once PLAY is pressed: the Ladder
	// opens on 2v2, so it is there before the player queues.
	it('US-7-T-3 shows the invite button before the player presses PLAY', () => {
		render(<LadderPage />);

		expect(screen.getByRole('button', { name: 'Invite friends' })).toBeTruthy();
	});

	it('US-7-T-3 shows the invite button before PLAY once 3v3 is picked', async () => {
		render(<LadderPage />);
		await pickSize('3v3');

		expect(screen.getByRole('button', { name: 'Invite friends' })).toBeTruthy();
	});

	it('US-7-T-3 hides the invite button before PLAY once 1v1 is picked', async () => {
		render(<LadderPage />);
		await pickSize('1v1');

		expect(screen.queryByRole('button', { name: 'Invite friends' })).toBeNull();
	});

	it('US-7-T-3 opens the invite popup before the player presses PLAY', async () => {
		render(<LadderPage />);
		await userEvent.click(screen.getByRole('button', { name: 'Invite friends' }));

		expect(screen.getByRole('dialog', { name: 'Invite friends' })).toBeTruthy();
	});
});

describe('US-7-T-3 invite popup (criterion 3)', () => {
	it('US-7-T-3 creates a party when Invite friends is clicked and the player has none', async () => {
		configureQueue({ queue: '2v2' });
		render(<LadderPage />);
		await userEvent.click(screen.getByRole('button', { name: 'Invite friends' }));

		expect(ladderMocks.emit).toHaveBeenCalledWith('party:create');
	});

	it('US-7-T-3 opens a popup when Invite friends is clicked', async () => {
		configureQueue({ queue: '2v2' });
		render(<LadderPage />);
		await userEvent.click(screen.getByRole('button', { name: 'Invite friends' }));

		expect(screen.getByRole('dialog', { name: 'Invite friends' })).toBeTruthy();
	});

	it('US-7-T-3 shows the invite link for the party in the popup', async () => {
		configureQueue({ queue: '2v2', party: partyOf([ME]) });
		render(<LadderPage />);
		await userEvent.click(screen.getByRole('button', { name: 'Invite friends' }));

		expect((screen.getByLabelText('Invite link') as HTMLInputElement).value).toBe(`${window.location.origin}/ladder?party=party-1`);
	});

	it('US-7-T-3 copies the invite link when Copy link is clicked', async () => {
		const user = userEvent.setup();
		configureQueue({ queue: '2v2', party: partyOf([ME]) });
		render(<LadderPage />);
		await user.click(screen.getByRole('button', { name: 'Invite friends' }));
		await user.click(screen.getByRole('button', { name: 'Copy link' }));

		expect(await navigator.clipboard.readText()).toBe(`${window.location.origin}/ladder?party=party-1`);
	});

	it('US-7-T-3 closes the popup when Done is clicked', async () => {
		configureQueue({ queue: '2v2', party: partyOf([ME]) });
		render(<LadderPage />);
		await userEvent.click(screen.getByRole('button', { name: 'Invite friends' }));
		await userEvent.click(screen.getByRole('button', { name: 'Done' }));

		expect(screen.queryByRole('dialog', { name: 'Invite friends' })).toBeNull();
	});
});

describe('US-7-T-3 opening an invite link (criterion 4)', () => {
	beforeEach(() => window.history.replaceState({}, '', '/ladder?party=abc'));

	it('US-7-T-3 asks the player if they want to join the party', () => {
		render(<LadderPage />);

		expect(screen.getByRole('dialog', { name: 'Join this party?' })).toBeTruthy();
	});

	it('US-7-T-3 does not join the party before the player confirms', () => {
		render(<LadderPage />);

		expect(ladderMocks.emit).not.toHaveBeenCalledWith('party:join', 'abc');
	});

	it('US-7-T-3 joins the party from the link when the player confirms', async () => {
		render(<LadderPage />);
		await userEvent.click(screen.getByRole('button', { name: 'Join party' }));

		expect(ladderMocks.emit).toHaveBeenCalledWith('party:join', 'abc');
	});

	it('US-7-T-3 closes the prompt once the player confirms', async () => {
		render(<LadderPage />);
		await userEvent.click(screen.getByRole('button', { name: 'Join party' }));

		expect(screen.queryByRole('dialog', { name: 'Join this party?' })).toBeNull();
	});

	it('US-7-T-3 does not join the party when the player picks Not now', async () => {
		render(<LadderPage />);
		await userEvent.click(screen.getByRole('button', { name: 'Not now' }));

		expect(ladderMocks.emit).not.toHaveBeenCalledWith('party:join', 'abc');
	});

	it('US-7-T-3 closes the prompt when the player picks Not now', async () => {
		render(<LadderPage />);
		await userEvent.click(screen.getByRole('button', { name: 'Not now' }));

		expect(screen.queryByRole('dialog', { name: 'Join this party?' })).toBeNull();
	});

	it('US-7-T-3 takes the invite out of the address once the prompt is answered', async () => {
		render(<LadderPage />);
		await userEvent.click(screen.getByRole('button', { name: 'Not now' }));

		expect(ladderMocks.replace).toHaveBeenCalledWith('/ladder');
	});

	it('US-7-T-3 shows no prompt when the address has no invite', () => {
		window.history.replaceState({}, '', '/ladder');
		render(<LadderPage />);

		expect(screen.queryByRole('dialog', { name: 'Join this party?' })).toBeNull();
	});
});

describe('US-7-T-3 team seats (criteria 7 and 8)', () => {
	it('US-7-T-3 shows the player\'s team seats on the Ladder page by default', () => {
		render(<LadderPage />);

		expect(screen.getByRole('complementary', { name: 'Your team' })).toBeTruthy();
	});

	it('US-7-T-3 fills one seat, the player, when they are not queued and not in a party', () => {
		render(<LadderPage />);

		expect(filledSeats().length).toBe(1);
	});

	it.each([
		['2v2', 2],
		['3v3', 3],
	] as [QueueMode, number][])('US-7-T-3 shows a seat for each player on the team while waiting in %s', (mode, count) => {
		configureQueue({ queue: mode });
		render(<LadderPage />);

		expect(seats().length).toBe(count);
	});

	it('US-7-T-3 puts the player in the first seat', () => {
		configureQueue({ queue: '2v2' });
		render(<LadderPage />);

		expect(seatNames()[0]).toBe('Ada');
	});

	it('US-7-T-3 leaves a seat nobody has joined open', () => {
		configureQueue({ party: partyOf([ME]) });
		render(<LadderPage />);

		expect(seatNames()[1]).toBe('Open');
	});

	it('US-7-T-3 shows a teammate who joined the party in the next seat', () => {
		configureQueue({ queue: '3v3', party: partyOf([ME, BOB]) });
		render(<LadderPage />);

		expect(seatNames()[1]).toBe('Bob');
	});

	it('US-7-T-3 fills the teammate\'s seat', () => {
		configureQueue({ party: partyOf([ME, BOB]) });
		render(<LadderPage />);

		expect(filledSeats().length).toBe(2);
	});

	it('US-7-T-3 keeps the player first when a teammate created the party', () => {
		configureQueue({ queue: '3v3', party: partyOf([BOB, ME]) });
		render(<LadderPage />);

		expect(seatNames().slice(0, 2)).toEqual(['Ada', 'Bob']);
	});

	it('US-7-T-3 shows every party member when the party is not queued', () => {
		configureQueue({ party: partyOf([ME, BOB, CY]) });
		render(<LadderPage />);

		expect(seatNames()).toEqual(['Ada', 'Bob', 'Cy']);
	});
});

describe('US-7-T-3 one member queues the party (criterion 9)', () => {
	it('US-7-T-3 shows no PLAY button while a teammate has the party queued', () => {
		configureQueue({ queue: '3v3', party: partyOf([ME, BOB], 'u2') });
		render(<LadderPage />);

		expect(screen.queryByRole('button', { name: 'PLAY' })).toBeNull();
	});

	it('US-7-T-3 shows the party\'s queue to the teammate who didn\'t queue it', () => {
		configureQueue({ queue: '3v3', party: partyOf([ME, BOB], 'u2') });
		render(<LadderPage />);

		expect((screen.getByRole('button', { name: 'Team size 3v3' }) as HTMLButtonElement).disabled).toBe(true);
	});
});

describe('US-7-T-3 party size limits the queues (criterion 13)', () => {
	it('US-7-T-3 moves a party of 3 up to the 3v3 queue', () => {
		configureQueue({ party: partyOf([ME, BOB, CY]) });
		render(<LadderPage />);

		expect(screen.getByRole('button', { name: 'Team size 3v3' })).toBeTruthy();
	});

	it.each(['1v1', '2v2'] as QueueMode[])('US-7-T-3 keeps a party of 3 out of %s when it is picked', async (mode) => {
		configureQueue({ party: partyOf([ME, BOB, CY]) });
		render(<LadderPage />);
		await pickSize(mode);

		expect(screen.getByRole('button', { name: 'Team size 3v3' })).toBeTruthy();
	});

	it('US-7-T-3 keeps a party of 2 out of 1v1 when it is picked', async () => {
		configureQueue({ party: partyOf([ME, BOB]) });
		render(<LadderPage />);
		await pickSize('1v1');

		expect(screen.getByRole('button', { name: 'Team size 2v2' })).toBeTruthy();
	});

	it('US-7-T-3 queues a party of 3 for 3v3 on PLAY', async () => {
		configureQueue({ party: partyOf([ME, BOB, CY]) });
		render(<LadderPage />);
		await userEvent.click(playButton());

		expect(ladderMocks.emit).toHaveBeenCalledWith('queue:join', '3v3');
	});

	it('US-7-T-3 lets a party of 2 press PLAY for 2v2', () => {
		configureQueue({ party: partyOf([ME, BOB]) });
		render(<LadderPage />);

		expect(playButton().disabled).toBe(false);
	});
});
