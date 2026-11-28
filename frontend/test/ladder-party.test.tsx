// US-7-T-3: Ladder parties: Ladder page (app/ladder/page.tsx)
// Acceptance criteria covered:
//   1. A player waiting in the 2v2 or 3v3 queue sees an invite button with the
//      same shape as the Leave queue button.
//   2. A player in the 1v1 queue does not see the invite button.
//   3. Clicking the invite button opens a popup with an invite link.
//   4. A signed-in player who opens the invite link sees a prompt asking if they
//      want to join the party, and is only added after they confirm.
//   7. When a player joins the party, a question-mark circle changes to show
//      that player for every member of the party.
//   8. The player circles show by default on the Ladder page and animate
//      smoothly when switching between team sizes.
//   9. When one party member clicks to join a queue, the whole party is queued
//      and the other members can't click the queue button.
//  13. A party of 3 can't join the 2v2 or 1v1 queue, and a party of 2 can't
//      join the 1v1 queue.
// The queue socket context is mocked; `emit` records what the page sends, so
// nothing here talks to QueueService. The signed-in player is fakeUser (u1, Ada).
import fs from 'node:fs';
import path from 'node:path';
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

function joinButton(mode: QueueMode) {
	return screen.getByRole('button', { name: `Join ${mode}` }) as HTMLButtonElement;
}

function teamSlots() {
	return Array.from(screen.getByRole('group', { name: 'Your team' }).querySelectorAll('[data-party-slot]'));
}

function shownSlots() {
	return teamSlots().filter((slot) => slot.getAttribute('data-shown') === 'true');
}

const css = fs.readFileSync(path.resolve(__dirname, '../app/globals.css'), 'utf8');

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

	it('US-7-T-3 gives the invite button the same shape as the Leave queue button', () => {
		configureQueue({ queue: '2v2' });
		render(<LadderPage />);
		const invite = screen.getByRole('button', { name: 'Invite friends' });
		const leave = screen.getByRole('button', { name: 'Leave queue' });

		expect(invite.className).toBe(leave.className);
	});

	it('US-7-T-3 does not show the invite button while waiting in the 1v1 queue', () => {
		configureQueue({ queue: '1v1' });
		render(<LadderPage />);

		expect(screen.queryByRole('button', { name: 'Invite friends' })).toBeNull();
	});

	it('US-7-T-3 does not show the invite button when the player is not in a queue', () => {
		render(<LadderPage />);

		expect(screen.queryByRole('button', { name: 'Invite friends' })).toBeNull();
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

describe('US-7-T-3 team circles (criteria 7 and 8)', () => {
	it('US-7-T-3 shows the team circles on the Ladder page by default', () => {
		render(<LadderPage />);

		expect(screen.getByRole('group', { name: 'Your team' })).toBeTruthy();
	});

	it('US-7-T-3 shows one circle, the player, when they are not queued and not in a party', () => {
		render(<LadderPage />);

		expect(shownSlots().length).toBe(1);
	});

	it.each([
		['2v2', 2],
		['3v3', 3],
	] as [QueueMode, number][])('US-7-T-3 shows a circle for each seat on the team while waiting in %s', (mode, seats) => {
		configureQueue({ queue: mode });
		render(<LadderPage />);

		expect(shownSlots().length).toBe(seats);
	});

	it('US-7-T-3 shows the player in the first circle', () => {
		configureQueue({ queue: '2v2' });
		render(<LadderPage />);

		expect(shownSlots()[0].getAttribute('aria-label')).toBe('You');
	});

	it('US-7-T-3 shows a question mark in a circle nobody has joined yet', () => {
		configureQueue({ queue: '2v2', party: partyOf([ME]) });
		render(<LadderPage />);

		expect(shownSlots()[1].textContent).toBe('?');
	});

	it('US-7-T-3 shows a teammate who joined the party in the next circle', () => {
		configureQueue({ queue: '3v3', party: partyOf([ME, BOB]) });
		render(<LadderPage />);

		expect(shownSlots()[1].getAttribute('aria-label')).toBe('Bob');
	});

	it('US-7-T-3 shows the teammate\'s initial instead of the question mark', () => {
		configureQueue({ queue: '3v3', party: partyOf([ME, BOB]) });
		render(<LadderPage />);

		expect(shownSlots()[1].textContent).toBe('B');
	});

	it('US-7-T-3 keeps the player first when a teammate created the party', () => {
		configureQueue({ queue: '3v3', party: partyOf([BOB, ME]) });
		render(<LadderPage />);

		expect(shownSlots().map((slot) => slot.getAttribute('aria-label'))).toEqual(['You', 'Bob', 'Open seat']);
	});

	it('US-7-T-3 shows every party member when the party is not queued', () => {
		configureQueue({ party: partyOf([ME, BOB, CY]) });
		render(<LadderPage />);

		expect(shownSlots().length).toBe(3);
	});

	it('US-7-T-3 keeps all three circles on the page so switching team size can animate them', () => {
		render(<LadderPage />);

		expect(teamSlots().length).toBe(3);
	});

	it('US-7-T-3 moves the circles with transform and opacity transitions', () => {
		expect(css).toMatch(/\.lb-party-slot\s*\{[^}]*transition:[^};]*transform[^};]*opacity/);
	});

	it('US-7-T-3 turns the circle transitions off with reduced motion', () => {
		expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{[^@]*\.lb-party-slot[^{]*\{[^}]*transition:\s*none/);
	});

	it('US-7-T-3 labels the team circles for each member of the party', () => {
		configureQueue({ queue: '3v3', party: partyOf([ME, BOB, CY]) });
		render(<LadderPage />);

		expect(within(screen.getByRole('group', { name: 'Your team' })).getByLabelText('Cy')).toBeTruthy();
	});
});

describe('US-7-T-3 one member queues the party (criterion 9)', () => {
	it('US-7-T-3 disables the join buttons while a teammate has the party queued', () => {
		configureQueue({ queue: '3v3', party: partyOf([ME, BOB], 'u2') });
		render(<LadderPage />);

		expect(joinButton('2v2').disabled).toBe(true);
	});

	it('US-7-T-3 keeps the join buttons enabled for the member who queued the party', () => {
		configureQueue({ queue: '3v3', party: partyOf([ME, BOB], 'u1') });
		render(<LadderPage />);

		expect(joinButton('2v2').disabled).toBe(false);
	});
});

describe('US-7-T-3 party size limits the queues (criterion 13)', () => {
	it.each(['1v1', '2v2'] as QueueMode[])('US-7-T-3 disables Join %s for a party of 3', (mode) => {
		configureQueue({ party: partyOf([ME, BOB, CY]) });
		render(<LadderPage />);

		expect(joinButton(mode).disabled).toBe(true);
	});

	it('US-7-T-3 keeps Join 3v3 enabled for a party of 3', () => {
		configureQueue({ party: partyOf([ME, BOB, CY]) });
		render(<LadderPage />);

		expect(joinButton('3v3').disabled).toBe(false);
	});

	it('US-7-T-3 disables Join 1v1 for a party of 2', () => {
		configureQueue({ party: partyOf([ME, BOB]) });
		render(<LadderPage />);

		expect(joinButton('1v1').disabled).toBe(true);
	});

	it('US-7-T-3 keeps Join 2v2 enabled for a party of 2', () => {
		configureQueue({ party: partyOf([ME, BOB]) });
		render(<LadderPage />);

		expect(joinButton('2v2').disabled).toBe(false);
	});
});
