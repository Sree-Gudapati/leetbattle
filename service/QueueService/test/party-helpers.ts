// US-7-T-3: party helpers shared by the QueueService party tests.
import type { Socket } from 'socket.io-client';
import { gameRequests, nextEvent, nextState } from './helpers';
import type { GamePlayer, QueueMode } from './helpers';

export interface PartyMember {
	userId: string;
	displayName: string;
}

export interface PartyState {
	partyId: string;
	members: PartyMember[];
	queuedBy: string | null;
}

// Waits for the next `party:state` that passes `predicate`.
export function nextParty(socket: Socket, predicate: (_party: PartyState | null) => boolean = () => true): Promise<PartyState | null> {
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
export function latestPartySize(socket: Socket): number | undefined {
	return partySizes.get(socket);
}

export async function createParty(leader: Socket): Promise<PartyState> {
	leader.on('party:state', (party: PartyState | null) => partySizes.set(leader, party?.members.length ?? 0));
	const created = nextParty(leader, (party) => party !== null);
	leader.emit('party:create');
	return (await created) as PartyState;
}

// Joins `party` and waits until the joiner sees themselves in it.
export async function joinParty(member: Socket, party: PartyState, size: number): Promise<PartyState> {
	const joined = nextParty(member, (state) => state?.partyId === party.partyId && state.members.length === size);
	member.emit('party:join', party.partyId);
	return (await joined) as PartyState;
}

// A party made of every socket in `players`, the first one creating it.
export async function formParty(players: Socket[]): Promise<PartyState> {
	let party = await createParty(players[0]);
	for (const [index, member] of players.slice(1).entries()) party = await joinParty(member, party, index + 2);
	return party;
}

export function nextError(socket: Socket): Promise<string> {
	return nextEvent<{ code: string }>(socket, 'queue:error').then(({ code }) => code);
}

// The team each user was put on in the first game request.
export function teamOf(userId: string, request: GamePlayer[] = gameRequests()[0]): string | undefined {
	return request.find((player) => player.userId === userId)?.team;
}

export function sameTeam(userIdsInParty: string[], request: GamePlayer[] = gameRequests()[0]): boolean {
	return new Set(userIdsInParty.map((userId) => teamOf(userId, request))).size === 1 && teamOf(userIdsInParty[0], request) !== undefined;
}

// Every party member waits until the party shows as queued in `mode`.
export async function queueParty(starter: Socket, members: Socket[], mode: QueueMode): Promise<void> {
	const queued = members.map((member) => nextState(member, (state) => state.queue === mode));
	starter.emit('queue:join', mode);
	await Promise.all(queued);
}
