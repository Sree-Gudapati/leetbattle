// US-7-T-3: Ladder parties (QueueService)
// Acceptance criteria covered:
//   4. A player who opens the invite link is only added to the party after they
//      confirm (the server adds them on `party:join`, never on its own)
//   7. When a player joins the party, every member of the party is told
//      (`party:state` goes to every member)
//   9. When one party member clicks to join a queue, the whole party is queued
//      and the other members can't click the queue button
//  10. A party of 2 in the 2v2 queue is put on the same team in the created game
//  11. A party of 3 in the 3v3 queue is put on the same team in the created game
//  12. A party of 2 in the 3v3 queue is put on the same team, with one more
//      player from the queue filling the team
//  13. A party of 3 can't join the 2v2 or 1v1 queue, and a party of 2 can't
//      join the 1v1 queue
//  14. A party is never split across two matches, even when many players join
//      the same queue at once
//  15. LobbyService is never called when a ladder match starts
//  16. If GameService fails, the players and parties stay queued in their
//      original order and see an error
// Also (requirements): party membership comes from the login token, a party
// has at most 3 players, unknown party ids are rejected, and leaving the queue
// takes the whole party out while a member who disconnects only leaves it.
//
// Party protocol used here:
//   client -> `party:create`            server -> `party:state` to every member
//   client -> `party:join` (partyId)    server -> `party:state` to every member
//   `party:state` = { partyId, members: [{ userId, displayName }], queuedBy }
//   Rejections arrive as `queue:error` with a `code`.
import { describe, expect, it } from 'vitest';
import type { Socket } from 'socket.io-client';
import {
	GAME_SERVICE_URL,
	connectPlayers,
	connectUser,
	createdGame,
	gameRequests,
	gameServiceFetch,
	gameServiceResponse,
	joinInOrder,
	joinQueue,
	latestState,
	nextEvent,
	nextState,
	requestedUrls,
	settle,
} from './helpers';
import type { GamePlayer, QueueMode } from './helpers';

interface PartyMember {
	userId: string;
	displayName: string;
}

interface PartyState {
	partyId: string;
	members: PartyMember[];
	queuedBy: string | null;
}

// Waits for the next `party:state` that passes `predicate`.
function nextParty(socket: Socket, predicate: (_party: PartyState | null) => boolean = () => true): Promise<PartyState | null> {
	return new Promise((resolve, reject) => {
		const timeout = setTimeout(() => {
			socket.off('party:state', onParty);
			reject(new Error('Timed out waiting for the expected party state'));
		}, 2_000);
		const onParty = (party: PartyState | null) => {
			if (!predicate(party)) return;
			clearTimeout(timeout);
			socket.off('party:state', onParty);
			resolve(party);
		};
		socket.on('party:state', onParty);
	});
}

// The size of the last party each client was told about.
const partySizes = new WeakMap<Socket, number>();
function latestPartySize(socket: Socket): number | undefined {
	return partySizes.get(socket);
}

async function createParty(leader: Socket): Promise<PartyState> {
	leader.on('party:state', (party: PartyState | null) => partySizes.set(leader, party?.members.length ?? 0));
	const created = nextParty(leader, (party) => party !== null);
	leader.emit('party:create');
	return (await created) as PartyState;
}

// Joins `party` and waits until the joiner sees themselves in it.
async function joinParty(member: Socket, party: PartyState, size: number): Promise<PartyState> {
	const joined = nextParty(member, (state) => state?.partyId === party.partyId && state.members.length === size);
	member.emit('party:join', party.partyId);
	return (await joined) as PartyState;
}

// A party made of every socket in `players`, the first one creating it.
async function formParty(players: Socket[]): Promise<PartyState> {
	let party = await createParty(players[0]);
	for (const [index, member] of players.slice(1).entries()) party = await joinParty(member, party, index + 2);
	return party;
}

function nextError(socket: Socket): Promise<string> {
	return nextEvent<{ code: string }>(socket, 'queue:error').then(({ code }) => code);
}

// The team each user was put on in the first game request.
function teamOf(userId: string, request: GamePlayer[] = gameRequests()[0]): string | undefined {
	return request.find((player) => player.userId === userId)?.team;
}

function sameTeam(userIdsInParty: string[], request: GamePlayer[] = gameRequests()[0]): boolean {
	return new Set(userIdsInParty.map((userId) => teamOf(userId, request))).size === 1 && teamOf(userIdsInParty[0], request) !== undefined;
}

// Every party member waits until the party shows as queued in `mode`.
async function queueParty(starter: Socket, members: Socket[], mode: QueueMode): Promise<void> {
	const queued = members.map((member) => nextState(member, (state) => state.queue === mode));
	starter.emit('queue:join', mode);
	await Promise.all(queued);
}

describe('US-7-T-3 creating and joining a party (criteria 4 and 7)', () => {
	it('US-7-T-3 puts the player who creates a party in it as its only member', async () => {
		const [leader] = await connectPlayers('p', 1);
		const party = await createParty(leader);

		expect(party.members).toEqual([{ userId: 'p-0', displayName: 'Player p-0' }]);
	});

	it('US-7-T-3 gives two parties two different invite ids', async () => {
		const [first, second] = await connectPlayers('p', 2);

		expect((await createParty(first)).partyId).not.toBe((await createParty(second)).partyId);
	});

	it('US-7-T-3 does not add anyone to the party until they send party:join', async () => {
		const [leader] = await connectPlayers('p', 1);
		await connectPlayers('friend', 1);
		await createParty(leader);
		await settle();

		expect(latestPartySize(leader)).toBe(1);
	});

	it('US-7-T-3 tells the player who joins that they are in the party', async () => {
		const [leader, friend] = await connectPlayers('p', 2);
		const party = await createParty(leader);

		expect((await joinParty(friend, party, 2)).members.map(({ userId }) => userId)).toEqual(['p-0', 'p-1']);
	});

	it('US-7-T-3 tells every member of the party when a new player joins', async () => {
		const [leader, friend] = await connectPlayers('p', 2);
		const party = await createParty(leader);
		const leaderSees = nextParty(leader, (state) => state?.members.length === 2);
		friend.emit('party:join', party.partyId);

		expect((await leaderSees)?.members.map(({ userId }) => userId)).toEqual(['p-0', 'p-1']);
	});

	it('US-7-T-3 adds the player from their login token, not a userId they sent', async () => {
		const [leader] = await connectPlayers('p', 1);
		const spoofer = await connectUser('p-1', { userId: 'someone-else' });
		const party = await createParty(leader);

		expect((await joinParty(spoofer, party, 2)).members[1].userId).toBe('p-1');
	});

	it('US-7-T-3 rejects an invite for a party that does not exist with party-not-found', async () => {
		const [player] = await connectPlayers('p', 1);
		const error = nextError(player);
		player.emit('party:join', 'no-such-party');

		expect(await error).toBe('party-not-found');
	});

	it('US-7-T-3 rejects a fourth player with party-full', async () => {
		const players = await connectPlayers('p', 4);
		const party = await formParty(players.slice(0, 3));
		const error = nextError(players[3]);
		players[3].emit('party:join', party.partyId);

		expect(await error).toBe('party-full');
	});

	it('US-7-T-3 rejects a player joining a party queued for 2v2 that already has 2 players with party-full', async () => {
		const players = await connectPlayers('p', 3);
		const party = await formParty(players.slice(0, 2));
		await queueParty(players[0], players.slice(0, 2), '2v2');
		const error = nextError(players[2]);
		players[2].emit('party:join', party.partyId);

		expect(await error).toBe('party-full');
	});

	it('US-7-T-3 puts a player who joins a queued party in that queue too', async () => {
		const [leader, friend] = await connectPlayers('p', 2);
		const party = await createParty(leader);
		await joinQueue(leader, '3v3');
		const friendQueued = nextState(friend, (state) => state.queue === '3v3');
		friend.emit('party:join', party.partyId);

		expect((await friendQueued).queue).toBe('3v3');
	});
});

describe('US-7-T-3 queueing as a party (criterion 9)', () => {
	it('US-7-T-3 queues every party member when one of them joins a queue', async () => {
		const [leader, friend] = await connectPlayers('p', 2);
		await formParty([leader, friend]);
		const friendQueued = nextState(friend, (state) => state.queue === '2v2');
		leader.emit('queue:join', '2v2');

		expect((await friendQueued).queue).toBe('2v2');
	});

	it('US-7-T-3 counts every party member in the queue size', async () => {
		const [leader, friend] = await connectPlayers('p', 2);
		await formParty([leader, friend]);
		await queueParty(leader, [leader, friend], '3v3');

		expect(latestState(leader)?.counts['3v3']).toBe(2);
	});

	it('US-7-T-3 tells the party which member started queueing', async () => {
		const [leader, friend] = await connectPlayers('p', 2);
		await formParty([leader, friend]);
		const friendSees = nextParty(friend, (party) => party?.queuedBy !== null);
		friend.emit('queue:join', '2v2');

		expect((await friendSees)?.queuedBy).toBe('p-1');
	});

	it('US-7-T-3 rejects a queue join from another member while the party is queued with party-queued', async () => {
		const [leader, friend] = await connectPlayers('p', 2);
		await formParty([leader, friend]);
		await queueParty(leader, [leader, friend], '2v2');
		const error = nextError(friend);
		friend.emit('queue:join', '3v3');

		expect(await error).toBe('party-queued');
	});

	it('US-7-T-3 keeps the party in its queue when another member tries to switch', async () => {
		const [leader, friend] = await connectPlayers('p', 2);
		await formParty([leader, friend]);
		await queueParty(leader, [leader, friend], '2v2');
		const error = nextError(friend);
		friend.emit('queue:join', '3v3');
		await error;

		expect(latestState(leader)?.queue).toBe('2v2');
	});

	it('US-7-T-3 takes the whole party out of the queue when one member leaves it', async () => {
		const [leader, friend] = await connectPlayers('p', 2);
		await formParty([leader, friend]);
		await queueParty(leader, [leader, friend], '2v2');
		const friendOut = nextState(friend, (state) => state.queue === null);
		leader.emit('queue:leave');

		expect((await friendOut).queue).toBeNull();
	});

	it('US-7-T-3 keeps the rest of the party queued when a member disconnects', async () => {
		const [leader, friend] = await connectPlayers('p', 2);
		await formParty([leader, friend]);
		await queueParty(leader, [leader, friend], '3v3');
		const leaderSees = nextParty(leader, (party) => party?.members.length === 1);
		friend.disconnect();
		await leaderSees;

		expect(latestState(leader)?.queue).toBe('3v3');
	});

	it('US-7-T-3 tells the others when a member disconnects from the party', async () => {
		const [leader, friend] = await connectPlayers('p', 2);
		await formParty([leader, friend]);
		const leaderSees = nextParty(leader, (party) => party?.members.length === 1);
		friend.disconnect();

		expect((await leaderSees)?.members.map(({ userId }) => userId)).toEqual(['p-0']);
	});
});

describe('US-7-T-3 parties that are too big for a queue (criterion 13)', () => {
	it.each([
		[3, '2v2'],
		[3, '1v1'],
		[2, '1v1'],
	] as [number, QueueMode][])('US-7-T-3 rejects a party of %i joining the %s queue with party-too-large', async (size, mode) => {
		const players = await connectPlayers('p', size);
		await formParty(players);
		const error = nextError(players[0]);
		players[0].emit('queue:join', mode);

		expect(await error).toBe('party-too-large');
	});

	it('US-7-T-3 does not queue a party that is too big for the queue', async () => {
		const players = await connectPlayers('p', 3);
		await formParty(players);
		const error = nextError(players[0]);
		players[0].emit('queue:join', '2v2');
		await error;

		expect(latestState(players[0])?.counts['2v2']).toBe(0);
	});
});

describe('US-7-T-3 parties in matches (criteria 10, 11 and 12)', () => {
	it('US-7-T-3 puts a party of 2 in the 2v2 queue on the same team', async () => {
		const [solo1, partyA, partyB, solo2] = await connectPlayers('p', 4);
		await formParty([partyA, partyB]);
		await joinQueue(solo1, '2v2');
		await queueParty(partyA, [partyA, partyB], '2v2');
		const matched = nextEvent(solo2, 'queue:matched');
		solo2.emit('queue:join', '2v2');
		await matched;

		expect(sameTeam(['p-1', 'p-2'])).toBe(true);
	});

	it('US-7-T-3 creates no game for a party of 2 and one more player in the 2v2 queue', async () => {
		const [solo, partyA, partyB] = await connectPlayers('p', 3);
		await formParty([partyA, partyB]);
		await queueParty(partyA, [partyA, partyB], '2v2');
		await joinQueue(solo, '2v2');
		await settle();

		expect(gameServiceFetch).not.toHaveBeenCalled();
	});

	it('US-7-T-3 puts a party of 3 in the 3v3 queue on the same team', async () => {
		const players = await connectPlayers('p', 6);
		await formParty(players.slice(1, 4));
		await joinQueue(players[0], '3v3');
		await queueParty(players[1], players.slice(1, 4), '3v3');
		await joinQueue(players[4], '3v3');
		const matched = nextEvent(players[5], 'queue:matched');
		players[5].emit('queue:join', '3v3');
		await matched;

		expect(sameTeam(['p-1', 'p-2', 'p-3'])).toBe(true);
	});

	it('US-7-T-3 puts a party of 2 in the 3v3 queue on the same team', async () => {
		const players = await connectPlayers('p', 6);
		await formParty(players.slice(1, 3));
		await joinQueue(players[0], '3v3');
		await queueParty(players[1], players.slice(1, 3), '3v3');
		await joinInOrder(players.slice(3, 5), '3v3');
		const matched = nextEvent(players[5], 'queue:matched');
		players[5].emit('queue:join', '3v3');
		await matched;

		expect(sameTeam(['p-1', 'p-2'])).toBe(true);
	});

	it('US-7-T-3 fills the team of a party of 2 in the 3v3 queue with one more player', async () => {
		const players = await connectPlayers('p', 6);
		await formParty(players.slice(1, 3));
		await joinQueue(players[0], '3v3');
		await queueParty(players[1], players.slice(1, 3), '3v3');
		await joinInOrder(players.slice(3, 5), '3v3');
		const matched = nextEvent(players[5], 'queue:matched');
		players[5].emit('queue:join', '3v3');
		await matched;

		expect(gameRequests()[0].filter((player) => player.team === teamOf('p-1')).length).toBe(3);
	});

	it('US-7-T-3 sends every party member the same gameId', async () => {
		const [solo1, partyA, partyB, solo2] = await connectPlayers('p', 4);
		await formParty([partyA, partyB]);
		await joinQueue(solo1, '2v2');
		await queueParty(partyA, [partyA, partyB], '2v2');
		const matched = [partyA, partyB].map((member) => nextEvent<{ gameId: string }>(member, 'queue:matched'));
		solo2.emit('queue:join', '2v2');

		expect(new Set((await Promise.all(matched)).map(({ gameId }) => gameId)).size).toBe(1);
	});
});

describe('US-7-T-3 parties joining at the same time (criterion 14)', () => {
	it('US-7-T-3 keeps each of 6 parties of 2 together when they all join the 2v2 queue at once', async () => {
		const players = await connectPlayers('p', 12);
		const parties: Socket[][] = [];
		for (let index = 0; index < 12; index += 2) parties.push(players.slice(index, index + 2));
		for (const party of parties) await formParty(party);
		for (const [leader] of parties) leader.emit('queue:join', '2v2');
		await settle(600);

		const together = parties.every((_, index) => sameTeam([`p-${index * 2}`, `p-${index * 2 + 1}`], gameRequests().find((request) => teamOf(`p-${index * 2}`, request))));
		expect(together).toBe(true);
	});

	it('US-7-T-3 puts parties and solo players in exactly one game each when they join the 3v3 queue at once', async () => {
		const players = await connectPlayers('p', 12);
		await formParty(players.slice(0, 3));
		await formParty(players.slice(3, 5));
		await formParty(players.slice(5, 7));
		for (const player of [players[0], players[3], players[5], ...players.slice(7)]) player.emit('queue:join', '3v3');
		await settle(600);

		expect(gameRequests().flat().map(({ userId }) => userId).sort()).toEqual(players.map((_, index) => `p-${index}`).sort());
	});
});

describe('US-7-T-3 GameService and LobbyService (criteria 15 and 16)', () => {
	it('US-7-T-3 only calls GameService /game when a party match starts', async () => {
		const [solo1, partyA, partyB, solo2] = await connectPlayers('p', 4);
		await formParty([partyA, partyB]);
		await joinQueue(solo1, '2v2');
		await queueParty(partyA, [partyA, partyB], '2v2');
		const matched = nextEvent(solo2, 'queue:matched');
		solo2.emit('queue:join', '2v2');
		await matched;

		expect(requestedUrls()).toEqual([`${GAME_SERVICE_URL}/game`]);
	});

	it('US-7-T-3 sends game-start-failed to party members when GameService fails', async () => {
		gameServiceFetch.mockResolvedValueOnce(gameServiceResponse(500, { error: 'down' }));
		const [solo1, partyA, partyB, solo2] = await connectPlayers('p', 4);
		await formParty([partyA, partyB]);
		await joinQueue(solo1, '2v2');
		await queueParty(partyA, [partyA, partyB], '2v2');
		const error = nextError(partyB);
		solo2.emit('queue:join', '2v2');

		expect(await error).toBe('game-start-failed');
	});

	it('US-7-T-3 keeps the party queued after GameService fails', async () => {
		gameServiceFetch.mockResolvedValueOnce(gameServiceResponse(500, { error: 'down' }));
		const [solo1, partyA, partyB, solo2] = await connectPlayers('p', 4);
		await formParty([partyA, partyB]);
		await joinQueue(solo1, '2v2');
		await queueParty(partyA, [partyA, partyB], '2v2');
		const error = nextError(partyB);
		solo2.emit('queue:join', '2v2');
		await error;
		await settle();

		expect(latestState(partyB)?.queue).toBe('2v2');
	});

	it('US-7-T-3 keeps the party together and the original order when the match is retried after a failure', async () => {
		gameServiceFetch.mockResolvedValueOnce(gameServiceResponse(500, { error: 'down' })).mockImplementation(createdGame);
		const [solo1, partyA, partyB, solo2, late] = await connectPlayers('p', 5);
		await formParty([partyA, partyB]);
		await joinQueue(solo1, '2v2');
		await queueParty(partyA, [partyA, partyB], '2v2');
		const error = nextError(solo1);
		solo2.emit('queue:join', '2v2');
		await error;
		await settle();
		// A new join retries the match with everyone put back in order.
		const matched = nextEvent(solo1, 'queue:matched');
		late.emit('queue:join', '2v2');
		await matched;

		expect(gameRequests()[1].map(({ userId, team }) => [userId, team])).toEqual([
			['p-0', 'a'], ['p-3', 'a'], ['p-1', 'b'], ['p-2', 'b'],
		]);
	});
});
