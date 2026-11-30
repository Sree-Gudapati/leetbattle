// US-7-T-3: fixes from the PR review (QueueService)
// Acceptance criteria covered:
//  24. In the 3v3 queue, two solo players who join before two pairs are
//      matched with them: one solo player and one pair on each team
//  25. A player whose match is being set up can't accept a party invite or join
//      another queue, and is only ever sent to one match
//  26. When a member of a queued party disconnects, the rest of the party is
//      taken out of the queue and stays a party
//
// GameService is stubbed (see helpers.ts). To keep a match "being set up", a
// test makes the stubbed PUT /game hang until the test is over.
import { describe, expect, it } from 'vitest';
import type { Socket } from 'socket.io-client';
import {
	connectPlayers,
	connectUser,
	gameRequests,
	gameServiceFetch,
	joinQueue,
	latestParty,
	latestState,
	nextState,
	settle,
} from './helpers';
import { createParty, formParty, nextError, nextParty, queueParty, sameTeam, teamOf } from './party-helpers';

// p-0 and p-1 join 3v3 alone, then the pairs p-2 + p-3 and p-4 + p-5 queue.
// Resolves once the last pair is queued (and so the match, if any, is made).
async function solosThenPairsIn3v3(): Promise<Socket[]> {
	const players = await connectPlayers('p', 6);
	await formParty(players.slice(2, 4));
	await formParty(players.slice(4, 6));
	await joinQueue(players[0], '3v3');
	await joinQueue(players[1], '3v3');
	await queueParty(players[2], players.slice(2, 4), '3v3');
	players[4].emit('queue:join', '3v3');
	await settle();
	return players;
}

// Two solo players fill the 1v1 queue while GameService never answers, so
// their match stays "being set up". Resolves with [first, second].
async function matchBeingSetUp(): Promise<Socket[]> {
	gameServiceFetch.mockImplementationOnce(() => new Promise<Response>(() => undefined));
	const [first, second] = await Promise.all([connectUser('busy-1'), connectUser('busy-2')]);
	await joinQueue(first, '1v1');
	const taken = nextState(second, (state) => state.queue === null);
	second.emit('queue:join', '1v1');
	await taken;
	return [first, second];
}

describe('US-7-T-3 filling a 3v3 whatever order its players joined in (criterion 24)', () => {
	it('US-7-T-3 starts a 3v3 match when two solo players join before two pairs', async () => {
		await solosThenPairsIn3v3();

		expect(gameRequests().length).toBe(1);
	});

	it('US-7-T-3 puts the two solo players on different teams', async () => {
		await solosThenPairsIn3v3();

		expect(teamOf('p-0')).not.toBe(teamOf('p-1'));
	});

	it('US-7-T-3 puts the two pairs on different teams', async () => {
		await solosThenPairsIn3v3();

		expect(teamOf('p-2')).not.toBe(teamOf('p-4'));
	});

	it('US-7-T-3 still keeps each pair together', async () => {
		await solosThenPairsIn3v3();

		expect(sameTeam(['p-2', 'p-3']) && sameTeam(['p-4', 'p-5'])).toBe(true);
	});

	it('US-7-T-3 creates no 3v3 match when only pairs are waiting', async () => {
		const players = await connectPlayers('p', 8);
		for (let index = 0; index < 8; index += 2) {
			await formParty(players.slice(index, index + 2));
			await queueParty(players[index], players.slice(index, index + 2), '3v3');
		}
		await settle();

		// Pairs alone can never make a team of 3.
		expect(gameRequests().length).toBe(0);
	});

	it('US-7-T-3 picks the players who joined first when there is more than one way to fill', async () => {
		const players = await connectPlayers('p', 5);
		await joinQueue(players[0], '2v2');
		await formParty(players.slice(1, 3));
		await queueParty(players[1], players.slice(1, 3), '2v2');
		await joinQueue(players[3], '2v2');
		await joinQueue(players[4], '2v2');
		await settle();

		// p-0, the pair and p-3 make the match; p-4, who joined last, waits.
		expect(gameRequests()[0].some((player) => player.userId === 'p-4')).toBe(false);
	});
});

describe('US-7-T-3 nobody is in two matches at once (criterion 25)', () => {
	it('US-7-T-3 refuses a party invite from a player whose match is being set up', async () => {
		const [busy] = await matchBeingSetUp();
		const host = await connectUser('host');
		const party = await createParty(host);
		const error = nextError(busy);
		busy.emit('party:join', party.partyId);

		expect(await error).toBe('match-starting');
	});

	it('US-7-T-3 keeps that player out of the party', async () => {
		const [busy] = await matchBeingSetUp();
		const host = await connectUser('host');
		const party = await createParty(host);
		const error = nextError(busy);
		busy.emit('party:join', party.partyId);
		await error;
		await settle();

		expect(latestParty(host)?.members.length).toBe(1);
	});

	it('US-7-T-3 refuses another queue for a player whose match is being set up', async () => {
		const [busy] = await matchBeingSetUp();
		const error = nextError(busy);
		busy.emit('queue:join', '2v2');

		expect(await error).toBe('match-starting');
	});

	it('US-7-T-3 keeps that player out of the other queue', async () => {
		const [busy] = await matchBeingSetUp();
		const error = nextError(busy);
		busy.emit('queue:join', '2v2');
		await error;
		await settle();

		expect(latestState(busy)?.queue).toBeNull();
	});

	// The review's case: the invite is accepted while the player's own match is
	// being set up, and the party they joined then gets a match of its own.
	it('US-7-T-3 sends a player who tried to join a party mid-setup to only their one match', async () => {
		// The first match's PUT /game answers late; later ones answer at once.
		let answer: (_response: Response) => void = () => undefined;
		gameServiceFetch.mockImplementationOnce(() => new Promise<Response>((resolve) => {
			answer = resolve;
		}));
		const [busy, other, host, rivalOne, rivalTwo] = await Promise.all(['busy-1', 'busy-2', 'host', 'rival-1', 'rival-2'].map((id) => connectUser(id)));
		const matches: unknown[] = [];
		busy.on('queue:matched', (match) => matches.push(match));
		await joinQueue(busy, '1v1');
		const taken = nextState(other, (state) => state.queue === null);
		other.emit('queue:join', '1v1');
		await taken;
		// The host waits in 2v2 with a party of one, and busy-1 accepts the invite.
		const party = await createParty(host);
		await joinQueue(host, '2v2');
		busy.emit('party:join', party.partyId);
		await settle(100);
		await joinQueue(rivalOne, '2v2');
		rivalTwo.emit('queue:join', '2v2');
		await settle(100);
		answer(new Response(JSON.stringify({ gameId: 'late-game' }), { status: 201, headers: { 'Content-Type': 'application/json' } }));
		await settle();

		expect(matches.length).toBe(1);
	});
});

describe('US-7-T-3 a disconnect takes the party out of the queue (criterion 26)', () => {
	it('US-7-T-3 tells the other queues the party has left', async () => {
		const [leader, friend, watcher] = await connectPlayers('p', 3);
		await formParty([leader, friend]);
		await queueParty(leader, [leader, friend], '3v3');
		const emptied = nextState(watcher, (state) => state.counts['3v3'] === 0);
		friend.disconnect();

		expect((await emptied).counts['3v3']).toBe(0);
	});

	it('US-7-T-3 keeps the rest of the party together', async () => {
		const [leader, mate, friend] = await connectPlayers('p', 3);
		await formParty([leader, mate, friend]);
		await queueParty(leader, [leader, mate, friend], '3v3');
		const leaderSees = nextParty(leader, (party) => party?.members.length === 2);
		friend.disconnect();

		expect((await leaderSees)?.members.map(({ userId }) => userId)).toEqual(['p-0', 'p-1']);
	});

	it('US-7-T-3 lets the rest of the party queue again', async () => {
		const [leader, mate, friend] = await connectPlayers('p', 3);
		await formParty([leader, mate, friend]);
		await queueParty(leader, [leader, mate, friend], '3v3');
		const out = nextState(mate, (state) => state.queue === null);
		friend.disconnect();
		await out;
		const back = nextState(mate, (state) => state.queue === '2v2');
		leader.emit('queue:join', '2v2');

		expect((await back).queue).toBe('2v2');
	});

	// A player who disconnects while their match is being set up is gone: if
	// GameService then fails, only the others go back in the queue.
	it('US-7-T-3 does not put a player who disconnected back in the queue when the match fails', async () => {
		let answer: (_response: Response) => void = () => undefined;
		gameServiceFetch.mockImplementationOnce(() => new Promise<Response>((resolve) => {
			answer = resolve;
		}));
		const [gone, stays] = await Promise.all([connectUser('gone'), connectUser('stays')]);
		await joinQueue(gone, '1v1');
		const taken = nextState(stays, (state) => state.queue === null);
		stays.emit('queue:join', '1v1');
		await taken;
		gone.disconnect();
		await settle(100);
		const failed = nextError(stays);
		answer(new Response(JSON.stringify({ error: 'down' }), { status: 500 }));
		await failed;

		expect(latestState(stays)?.counts['1v1']).toBe(1);
	});
});
