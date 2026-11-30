import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import type { Socket } from 'socket.io';
import { authenticateToken } from './auth';

export type QueueMode = '1v1' | '2v2' | '3v3';

// Players per team in each queue.
const TEAM_SIZE: Record<QueueMode, number> = { '1v1': 1, '2v2': 2, '3v3': 3 };
const MODES = Object.keys(TEAM_SIZE) as QueueMode[];
// How long to wait for GameService to create the match before giving up.
const GAME_START_TIMEOUT_MS = 5_000;
// The biggest team any queue has, so the biggest party.
const MAX_PARTY_SIZE = 3;
// The most placings one match search tries, so a long queue that can't fill
// (say, only pairs in 3v3) never stalls the server.
const MAX_PICK_TRIES = 20_000;
// How long a party keeps a member who left the Ladder for their match.
const PARTY_HOLD_MS = 30 * 60_000;

interface QueuedPlayer {
	userId: string;
	displayName: string;
}

// One place in a queue: a solo player or a whole party, matched together.
interface QueueEntry {
	members: QueuedPlayer[];
	// Who pressed join; the rest of a party can't queue it elsewhere meanwhile.
	queuedBy: string;
}

interface Party {
	partyId: string;
	members: QueuedPlayer[];
}

interface ServiceOptions {
	origins?: string[];
	gameServiceUrl?: string;
	partyHoldMs?: number;
}

const isQueueMode = (value: unknown): value is QueueMode => typeof value === 'string' && value in TEAM_SIZE;

export function createQueueService(options: ServiceOptions = {}) {
	const origins = options.origins ?? (process.env.FRONTEND_URL ?? 'http://localhost:3000')
		.split(',')
		.map((origin) => origin.trim())
		.filter(Boolean);
	const gameServiceUrl = options.gameServiceUrl ?? process.env.GAME_SERVICE_URL ?? 'http://localhost:4004';
	const partyHoldMs = options.partyHoldMs ?? PARTY_HOLD_MS;

	const httpServer = createServer((request, response) => {
		if (request.url === '/health') {
			response.writeHead(200, { 'Content-Type': 'application/json' });
			response.end(JSON.stringify({ service: 'queue-service', status: 'ok' }));
			return;
		}
		response.writeHead(404);
		response.end();
	});
	const io = new Server(httpServer, { cors: { origin: origins, methods: ['GET', 'POST'] } });

	const queues: Record<QueueMode, QueueEntry[]> = { '1v1': [], '2v2': [], '3v3': [] };
	// The queue each waiting player is in. A player is in at most one queue.
	const queueOf = new Map<string, QueueMode>();
	// Players whose match GameService is creating right now, and the queue they
	// came from. If the request fails, the ones still here go back to that queue.
	const matching = new Map<string, QueueMode>();
	const parties = new Map<string, Party>();
	const partyOf = new Map<string, Party>();
	const socketsByUserId = new Map<string, Socket>();
	// Party members whose match was just made. Leaving the Ladder for the game
	// keeps them in their party until the timer runs out or they come back.
	const held = new Map<string, ReturnType<typeof setTimeout>>();
	// One lock per queue: match attempts for a queue run one after another, so
	// two attempts can never take the same players. Queues don't wait on each other.
	const locks: Record<QueueMode, Promise<void>> = { '1v1': Promise.resolve(), '2v2': Promise.resolve(), '3v3': Promise.resolve() };
	const withLock = (mode: QueueMode, task: () => void) => {
		locks[mode] = locks[mode].then(task).catch((error: unknown) => {
			console.error('[queue-service] match attempt failed', error);
		});
	};

	const counts = () => Object.fromEntries(MODES.map((mode) => [mode, queues[mode].reduce((sum, entry) => sum + entry.members.length, 0)])) as Record<QueueMode, number>;
	const entryOf = (userId: string) => {
		const mode = queueOf.get(userId);
		return mode ? queues[mode].find((entry) => entry.members.some((member) => member.userId === userId)) : undefined;
	};
	// The players who queue together with this one: their party, or just them.
	const unitOf = (user: QueuedPlayer) => partyOf.get(user.userId)?.members ?? [user];

	const emitParty = (party: Party) => {
		const queuedBy = entryOf(party.members[0].userId)?.queuedBy ?? null;
		for (const { userId } of party.members) {
			socketsByUserId.get(userId)?.emit('party:state', { partyId: party.partyId, members: party.members, queuedBy });
		}
	};
	const emitParties = () => {
		for (const party of parties.values()) emitParty(party);
	};
	const emitState = () => {
		const current = counts();
		for (const [userId, socket] of socketsByUserId) {
			socket.emit('queue:state', { queue: queueOf.get(userId) ?? null, counts: current });
		}
		emitParties();
	};

	// Takes a player's whole queue place (their party too) out of the queue, and
	// out of any match being created, so it can't be put back if that match fails.
	const removeEntry = (user: QueuedPlayer) => {
		const mode = queueOf.get(user.userId);
		const entry = entryOf(user.userId);
		if (mode && entry) queues[mode] = queues[mode].filter((other) => other !== entry);
		for (const { userId } of [...(entry?.members ?? []), ...unitOf(user)]) {
			queueOf.delete(userId);
			matching.delete(userId);
		}
	};

	// Takes one player out of their party. The rest stay together, and stay queued.
	const leaveParty = (userId: string) => {
		const party = partyOf.get(userId);
		if (!party) return;
		party.members = party.members.filter((member) => member.userId !== userId);
		partyOf.delete(userId);
		const entry = entryOf(userId);
		if (entry) {
			entry.members = entry.members.filter((member) => member.userId !== userId);
			// Someone still waiting has to be able to switch or leave the queue.
			if (entry.queuedBy === userId && entry.members.length > 0) entry.queuedBy = entry.members[0].userId;
		}
		const mode = queueOf.get(userId);
		if (mode && entry?.members.length === 0) queues[mode] = queues[mode].filter((other) => other !== entry);
		queueOf.delete(userId);
		matching.delete(userId);
		if (party.members.length === 0) parties.delete(party.partyId);
		socketsByUserId.get(userId)?.emit('party:state', null);
	};

	const release = (userId: string) => {
		clearTimeout(held.get(userId));
		held.delete(userId);
	};
	const hold = (userId: string) => {
		release(userId);
		held.set(userId, setTimeout(() => {
			held.delete(userId);
			if (socketsByUserId.has(userId) || !partyOf.has(userId)) return;
			leaveParty(userId);
			emitState();
		}, partyHoldMs));
	};
	// Members not on the Ladder right now (still away after their match) leave
	// the party, so they never hold it back or get matched without being there.
	const dropAway = (userId: string) => {
		for (const member of partyOf.get(userId)?.members ?? []) {
			if (socketsByUserId.has(member.userId)) continue;
			release(member.userId);
			leaveParty(member.userId);
		}
	};

	const startGame = async (mode: QueueMode, entries: QueueEntry[], teams: [QueueEntry[], QueueEntry[]]) => {
		try {
			const response = await fetch(`${gameServiceUrl}/game`, {
				method: 'PUT',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					players: teams.flatMap((team, index) => team.flatMap((entry) => entry.members.map((player) => ({ ...player, team: index === 0 ? 'a' : 'b' })))),
				}),
				signal: AbortSignal.timeout(GAME_START_TIMEOUT_MS),
			});
			if (!response.ok) throw new Error(`GameService responded with status ${response.status}`);
			const { gameId } = await response.json() as { gameId: string };
			// The same teams as sent to GameService (parties are never split, so
			// join order alone doesn't say who is on which team).
			const names = teams.map((team) => team.flatMap((entry) => entry.members.map((player) => player.displayName)));
			teams.forEach((team, index) => {
				for (const { userId } of team.flatMap((entry) => entry.members)) {
					matching.delete(userId);
					if (partyOf.has(userId)) hold(userId);
					socketsByUserId.get(userId)?.emit('queue:matched', { gameId, yourTeam: names[index], rivals: names[1 - index] });
				}
			});
		} catch (error) {
			console.error('[queue-service] could not start the game', error);
			// Back to the front of the queue, in their original order. The next
			// join retries the match, so a GameService outage can't loop forever.
			const stillWaiting = entries
				.map((entry) => ({ ...entry, members: entry.members.filter(({ userId }) => matching.get(userId) === mode) }))
				.filter((entry) => entry.members.length > 0);
			for (const { userId } of stillWaiting.flatMap((entry) => entry.members)) {
				matching.delete(userId);
				queueOf.set(userId, mode);
			}
			queues[mode] = [...stillWaiting, ...queues[mode]];
			emitState();
			for (const { userId } of stillWaiting.flatMap((entry) => entry.members)) {
				socketsByUserId.get(userId)?.emit('queue:error', {
					code: 'game-start-failed',
					message: 'The match could not be started. You are still in the queue.',
				});
			}
		}
	};

	// Fills two teams from the queue without splitting a party, or null if the
	// waiting players can't make two full teams. It searches the placings in join
	// order (each place on team a, then team b, then left out), so it finds a
	// match whatever order the players joined in, and the first one it finds
	// uses the players who joined first. (Placing each place on the first team it
	// fits missed some: solo, solo, pair, pair put both solos on one team.)
	const pickTeams = (mode: QueueMode): [QueueEntry[], QueueEntry[]] | null => {
		const teamSize = TEAM_SIZE[mode];
		const queue = queues[mode];
		const teams: [QueueEntry[], QueueEntry[]] = [[], []];
		const sizes = [0, 0];
		let tries = 0;
		const fill = (from: number): boolean => {
			if (sizes[0] === teamSize && sizes[1] === teamSize) return true;
			for (let index = from; index < queue.length && tries < MAX_PICK_TRIES; index += 1) {
				const size = queue[index].members.length;
				for (const team of [0, 1]) {
					// Two teams the same size so far are interchangeable: try only one.
					if (team === 1 && sizes[0] === sizes[1]) continue;
					if (sizes[team] + size > teamSize) continue;
					tries += 1;
					teams[team].push(queue[index]);
					sizes[team] += size;
					if (fill(index + 1)) return true;
					teams[team].pop();
					sizes[team] -= size;
				}
			}
			return false;
		};
		return fill(0) ? teams : null;
	};

	// Takes every full match out of the queue and asks GameService for each one.
	// The GameService calls run in parallel; only taking the players is locked.
	const matchQueue = (mode: QueueMode) => withLock(mode, () => {
		let took = false;
		for (let teams = pickTeams(mode); teams; teams = pickTeams(mode)) {
			const picked = new Set([...teams[0], ...teams[1]]);
			// Kept in join order, so a failed match goes back the way it was.
			const entries = queues[mode].filter((entry) => picked.has(entry));
			queues[mode] = queues[mode].filter((entry) => !picked.has(entry));
			for (const { userId } of entries.flatMap((entry) => entry.members)) {
				queueOf.delete(userId);
				matching.set(userId, mode);
			}
			took = true;
			void startGame(mode, entries, teams);
		}
		if (took) emitState();
	});

	const queueError = (socket: Socket, code: string, message: string) => socket.emit('queue:error', { code, message });

	io.use(async (socket, next) => {
		try {
			const user = await authenticateToken(socket.handshake.auth?.token);
			const requestedName = socket.handshake.auth?.displayName;
			const displayName = typeof requestedName === 'string' && requestedName.trim().length > 0
				? requestedName.trim().slice(0, 24)
				: user.email.split('@')[0].slice(0, 24);
			socket.data.user = { userId: user.id, displayName } satisfies QueuedPlayer;
			next();
		} catch {
			next(new Error('unauthorized'));
		}
	});

	io.on('connection', (socket) => {
		const user = socket.data.user as QueuedPlayer;
		const previousSocket = socketsByUserId.get(user.userId);
		socketsByUserId.set(user.userId, socket);
		if (previousSocket && previousSocket.id !== socket.id) previousSocket.disconnect(true);
		release(user.userId);
		socket.emit('queue:state', { queue: queueOf.get(user.userId) ?? null, counts: counts() });
		const currentParty = partyOf.get(user.userId);
		if (currentParty) emitParty(currentParty);

		// Joining a different queue moves the player (and their party); joining
		// their own queue keeps their place.
		socket.on('queue:join', (mode: unknown) => {
			if (!isQueueMode(mode)) {
				queueError(socket, 'invalid-queue', 'Choose the 1v1, 2v2 or 3v3 queue.');
				return;
			}
			// Their match is being made: they can't be put in a second one.
			if (matching.has(user.userId)) {
				queueError(socket, 'match-starting', 'Your match is starting.');
				return;
			}
			dropAway(user.userId);
			const unit = unitOf(user);
			if (unit.length > TEAM_SIZE[mode]) {
				queueError(socket, 'party-too-large', `Your party is too big for the ${mode} queue.`);
				return;
			}
			const entry = entryOf(user.userId);
			if (entry && entry.queuedBy !== user.userId) {
				queueError(socket, 'party-queued', 'A teammate already has your party in a queue.');
				return;
			}
			if (queueOf.get(user.userId) !== mode) {
				removeEntry(user);
				queues[mode].push({ members: [...unit], queuedBy: user.userId });
				for (const { userId } of unit) queueOf.set(userId, mode);
			}
			emitState();
			matchQueue(mode);
		});

		socket.on('queue:leave', () => {
			removeEntry(user);
			emitState();
		});

		socket.on('party:create', () => {
			let party = partyOf.get(user.userId);
			if (!party) {
				party = { partyId: randomUUID(), members: [user] };
				parties.set(party.partyId, party);
				partyOf.set(user.userId, party);
				// A player already waiting brings their place in the queue with them.
				const entry = entryOf(user.userId);
				if (entry) entry.members = party.members;
			}
			emitParty(party);
		});

		// Sent once the invited player confirms the prompt.
		socket.on('party:join', (partyId: unknown) => {
			const party = typeof partyId === 'string' ? parties.get(partyId) : undefined;
			if (!party) {
				queueError(socket, 'party-not-found', 'That invite link has expired.');
				return;
			}
			if (party.members.some((member) => member.userId === user.userId)) {
				emitParty(party);
				return;
			}
			if (matching.has(user.userId)) {
				queueError(socket, 'match-starting', 'Your match is starting.');
				return;
			}
			const leaderId = party.members[0].userId;
			if (matching.has(leaderId)) {
				queueError(socket, 'party-busy', 'That party is starting a match.');
				return;
			}
			const mode = queueOf.get(leaderId);
			if (party.members.length >= (mode ? TEAM_SIZE[mode] : MAX_PARTY_SIZE)) {
				queueError(socket, 'party-full', 'That party is full.');
				return;
			}
			// Out of any old party first, so that party keeps its queue place.
			leaveParty(user.userId);
			removeEntry(user);
			party.members = [...party.members, user];
			partyOf.set(user.userId, party);
			const entry = entryOf(leaderId);
			if (mode && entry) {
				entry.members = party.members;
				queueOf.set(user.userId, mode);
			}
			emitState();
			if (mode) matchQueue(mode);
		});

		socket.on('disconnect', () => {
			if (socketsByUserId.get(user.userId)?.id !== socket.id) return;
			socketsByUserId.delete(user.userId);
			// Off to their match: the party keeps them for when they come back.
			if (held.has(user.userId)) return;
			// A queued party leaves the queue with them (the sprint plan), so the rest
			// are never matched short; they stay a party and can queue again. A match
			// being set up for them isn't put back in the queue if GameService fails.
			if (queueOf.has(user.userId) || matching.has(user.userId)) removeEntry(user);
			leaveParty(user.userId);
			emitState();
		});
	});

	return {
		httpServer,
		io,
		close: () => new Promise<void>((resolve) => {
			for (const userId of [...held.keys()]) release(userId);
			io.close(() => resolve());
		}),
	};
}
