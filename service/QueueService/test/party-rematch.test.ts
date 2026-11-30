// US-7-T-3: Ladder parties after a match (QueueService)
// Acceptance criteria covered:
//  19. After a ladder match, party members who come back to the Ladder are still
//      in the same party, and can queue together and be put on the same team again
//  20. When a party joins a queue while a member hasn't come back to the Ladder,
//      that member is taken out of the party and the rest queue without them
//  21. A party member who hasn't come back to the Ladder 30 minutes after the
//      match was made is taken out of the party (the hold is shortened here with
//      the `partyHoldMs` option, so the test doesn't wait 30 minutes)
//  22. A player who comes back to the Ladder after a match can join a queue
//      straight away
//
// How a match looks from QueueService: the server sends `queue:matched`, then
// every player's Ladder page opens the game, which closes their queue socket.
// Coming back to the Ladder later opens a new socket for the same user.
import { describe, expect, it } from 'vitest';
import type { Socket } from 'socket.io-client';
import {
	connectUser,
	gameRequests,
	joinQueue,
	joinUntilMatched,
	latestParty,
	nextEvent,
	nextState,
	restartQueueService,
	settle,
} from './helpers';
import { formParty, queueParty, sameTeam } from './party-helpers';
import type { PartyState } from './party-helpers';

// Long enough for QueueService to handle the disconnects and reconnects.
const SETTLE_MS = 100;

// The party ['lead', 'mate'] plays one 2v2 against two solo players, then
// everyone leaves the Ladder for the game page. Resolves with the party as it
// was when the match was made.
async function playPartyMatch(): Promise<PartyState> {
	const [lead, mate, rivalOne, rivalTwo] = await Promise.all(['lead', 'mate', 'rival-1', 'rival-2'].map((id) => connectUser(id)));
	const party = await formParty([lead, mate]);
	const matched = [lead, mate].map((player) => nextEvent(player, 'queue:matched'));
	await queueParty(lead, [lead, mate], '2v2');
	await joinUntilMatched([rivalOne, rivalTwo], '2v2');
	await Promise.all(matched);
	// Off to the game page: every Ladder socket closes.
	for (const player of [lead, mate, rivalOne, rivalTwo]) player.disconnect();
	await settle(SETTLE_MS);
	return party;
}

// Opens the Ladder again for each user, one after the other.
async function comeBack(...userIds: string[]): Promise<Socket[]> {
	const sockets: Socket[] = [];
	for (const userId of userIds) sockets.push(await connectUser(userId));
	await settle(SETTLE_MS);
	return sockets;
}

describe('US-7-T-3 a party comes back from its match together (criterion 19)', () => {
	it('US-7-T-3 puts a member who comes back to the Ladder back in the same party', async () => {
		const party = await playPartyMatch();
		const [lead] = await comeBack('lead');

		// The new socket is told about the party it was in before the match.
		expect(latestParty(lead)?.partyId).toBe(party.partyId);
	});

	it('US-7-T-3 keeps every member in the party once they have all come back', async () => {
		await playPartyMatch();
		const [lead] = await comeBack('lead', 'mate');

		expect(latestParty(lead)?.members.length).toBe(2);
	});

	it('US-7-T-3 puts the party on the same team again in its next match', async () => {
		await playPartyMatch();
		const [lead, mate, rivalOne, rivalTwo] = await comeBack('lead', 'mate', 'rival-1', 'rival-2');
		await queueParty(lead, [lead, mate], '2v2');
		await joinUntilMatched([rivalOne, rivalTwo], '2v2');

		// gameRequests()[1] is the second match: the party is on one team again.
		expect(sameTeam(['lead', 'mate'], gameRequests()[1])).toBe(true);
	});
});

describe('US-7-T-3 a member who doesn\'t come back never holds the party back (criterion 20)', () => {
	it('US-7-T-3 takes a member who hasn\'t come back out of the party when it queues', async () => {
		await playPartyMatch();
		const [lead] = await comeBack('lead');
		await joinQueue(lead, '2v2');
		await settle(SETTLE_MS);

		// 'mate' never came back, so the party queued as just 'lead'.
		expect(latestParty(lead)?.members.length).toBe(1);
	});

	it('US-7-T-3 never puts a member who hasn\'t come back in the next match', async () => {
		await playPartyMatch();
		const [lead, rivalOne, rivalTwo, filler] = await comeBack('lead', 'rival-1', 'rival-2', 'filler');
		await joinQueue(lead, '2v2');
		await joinUntilMatched([filler, rivalOne, rivalTwo], '2v2');

		expect(gameRequests()[1].some((player) => player.userId === 'mate')).toBe(false);
	});

	it('US-7-T-3 has no party for a member who comes back after the party queued without them', async () => {
		await playPartyMatch();
		const [lead] = await comeBack('lead');
		await joinQueue(lead, '2v2');
		const [mate] = await comeBack('mate');

		// Never told about a party, or told it is in none.
		expect(latestParty(mate) ?? null).toBeNull();
	});
});

describe('US-7-T-3 the party only waits so long (criterion 21)', () => {
	// The hold is 30 minutes in the real service; 300ms here.
	const HOLD_MS = 300;

	it('US-7-T-3 takes a member out of the party once the hold runs out', async () => {
		await restartQueueService({ partyHoldMs: HOLD_MS });
		await playPartyMatch();
		const [lead] = await comeBack('lead');
		await settle(HOLD_MS * 2);

		// 'mate' stayed away past the hold, so the rest of the party is told.
		expect(latestParty(lead)?.members.length).toBe(1);
	});

	it('US-7-T-3 keeps a member who came back in time in the party after the hold', async () => {
		await restartQueueService({ partyHoldMs: HOLD_MS });
		await playPartyMatch();
		const [lead] = await comeBack('lead', 'mate');
		await settle(HOLD_MS * 2);

		expect(latestParty(lead)?.members.length).toBe(2);
	});
});

describe('US-7-T-3 coming back to the Ladder after a match (criterion 22)', () => {
	it('US-7-T-3 lets a solo player join a queue straight away after their match', async () => {
		await playPartyMatch();
		const [rival] = await comeBack('rival-1');
		const state = await joinQueue(rival, '1v1');

		expect(state.queue).toBe('1v1');
	});

	it('US-7-T-3 lets a party queue straight away after its match', async () => {
		await playPartyMatch();
		const [lead, mate] = await comeBack('lead', 'mate');
		const queued = nextState(mate, (state) => state.queue === '3v3');
		lead.emit('queue:join', '3v3');

		// The teammate's page shows the party in the queue the lead picked.
		expect((await queued).queue).toBe('3v3');
	});
});
