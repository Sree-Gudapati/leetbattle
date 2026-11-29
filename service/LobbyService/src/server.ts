import { randomInt } from 'node:crypto';
import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Server } from 'socket.io';
import type { Namespace, Socket } from 'socket.io';
import { authenticateToken } from './auth';
import type { AuthenticatedUser } from './auth';
import { LobbyError, LobbyState } from './lobby-state';
import type { LobbyPlayer, LobbyStore } from './lobby-state';
import type { TeamId } from './lobby-state';

const DEFAULT_MATCH_COUNTDOWN_MS = 5_000;
const GAME_SERVICE_URL = process.env.GAME_SERVICE_URL ?? 'http://localhost:4004';
// How long to wait for GameService to create the match before giving up.
const GAME_START_TIMEOUT_MS = 5_000;
// US-9-T-1: lobby codes leave out I, O, 0 and 1, which are easy to mix up
// when a code is read out to a friend.
const LOBBY_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const LOBBY_CODE_LENGTH = 4;
// Each lobby's socket URL. Anything else, lowercase included, is not a lobby
// URL, and Socket.IO turns it away as an invalid namespace.
const LOBBY_NAMESPACE = new RegExp(`^/lobby/[${LOBBY_CODE_ALPHABET}]{${LOBBY_CODE_LENGTH}}$`);
// How many codes POST /lobby draws before giving up. This guards against
// codes never being freed, not against the odd collision.
const DEFAULT_MAX_CODE_ATTEMPTS = 10;
// How long a lobby keeps its code after its match is due to end, so a late
// friend hears the match started rather than that the code is unknown.
const POST_MATCH_HOLD_MS = 5 * 60 * 1000;

interface UserData {
	id: string;
	email: string;
	displayName: string;
}

interface ServerOptions {
	disconnectGraceMs?: number;
	origins?: string[];
	store?: LobbyStore;
	matchCountdownMs?: number;
	drawCode?: () => string;
	maxCodeAttempts?: number;
}

// Everything one lobby owns. Before US-9-T-1 these were single values for
// the whole service.
interface LobbyRoom {
	code: string;
	lobby: LobbyState;
	// The lobby's namespace, set when a socket arrives. Socket.IO makes a new
	// one after an empty one is discarded, so it is refreshed on every connection.
	nsp?: Namespace;
	countdownStartedAt: number | null;
	countdownInterval?: ReturnType<typeof setInterval>;
	countdownTimeout?: ReturnType<typeof setTimeout>;
	// Set from the countdown reaching zero until PUT /game answers.
	matchStarted: boolean;
	// When the match is due to end, once one has started; the lobby sits empty
	// and refuses players as match-started until it closes.
	matchEndsAt: number | null;
	closeTimer?: ReturnType<typeof setTimeout>;
}

export function createLobbyService(options: ServerOptions = {}) {
	const origins = options.origins ?? (process.env.FRONTEND_URL ?? 'http://localhost:3000')
		.split(',')
		.map((origin) => origin.trim())
		.filter(Boolean);
	const matchCountdownMs = options.matchCountdownMs ?? DEFAULT_MATCH_COUNTDOWN_MS;
	const drawCode = options.drawCode ?? drawLobbyCode;
	const maxCodeAttempts = options.maxCodeAttempts ?? DEFAULT_MAX_CODE_ATTEMPTS;
	const lobbies = new Map<string, LobbyRoom>();
	// Tracked across every lobby, so a player's old socket is dropped wherever it was.
	const socketsByUserId = new Map<string, Socket>();

	const roomOf = (userId: string) => [...lobbies.values()].find((room) => room.lobby.hasMember(userId));

	const lobbyStatePayload = (room: LobbyRoom) => ({
		...room.lobby.snapshot(),
		countdownSecondsRemaining: room.countdownStartedAt === null
			? null
			: Math.max(1, Math.ceil((room.countdownStartedAt + matchCountdownMs - Date.now()) / 1000)),
	});
	const emitLobbyState = (room: LobbyRoom) => room.nsp?.emit('lobby:state', lobbyStatePayload(room));
	const clearCountdown = (room: LobbyRoom) => {
		if (room.countdownInterval) clearInterval(room.countdownInterval);
		if (room.countdownTimeout) clearTimeout(room.countdownTimeout);
		room.countdownInterval = undefined;
		room.countdownTimeout = undefined;
		room.countdownStartedAt = null;
	};
	// Deletes the lobby and kicks anyone still in it, which frees its code.
	const closeLobby = (room: LobbyRoom) => {
		if (lobbies.get(room.code) !== room) return;
		lobbies.delete(room.code);
		clearCountdown(room);
		if (room.closeTimer) clearTimeout(room.closeTimer);
		room.lobby.stop();
		room.nsp?.disconnectSockets(true);
	};
	// Asks GameService to create the match for the ready players. On success
	// every lobby client hears `lobby:game-started` with the gameId, the
	// players' lobby sockets are closed (they move to GameService's socket)
	// and their seats are released. The lobby keeps its code, empty, until 5
	// minutes after the match is due to end.
	// `matchStarted` is already set by the countdown, so a second countdown
	// can't fire a duplicate call; it is cleared again if GameService fails,
	// so the players can ready up and retry.
	const startGame = async (room: LobbyRoom, players: LobbyPlayer[]) => {
		try {
			const response = await fetch(`${GAME_SERVICE_URL}/game`, {
				method: 'PUT',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					players: players.map(({ userId, displayName, team }) => ({ userId, displayName, team })),
				}),
				signal: AbortSignal.timeout(GAME_START_TIMEOUT_MS),
			});
			if (!response.ok) throw new Error(`GameService responded with status ${response.status}`);
			const { gameId, endsAt } = await response.json() as { gameId: string; endsAt?: number };
			room.matchEndsAt = endsAt ?? Date.now();
			room.closeTimer = setTimeout(() => closeLobby(room), room.matchEndsAt + POST_MATCH_HOLD_MS - Date.now());
			room.closeTimer.unref?.();
			room.nsp?.emit('lobby:game-started', { gameId });
			for (const { userId } of players) socketsByUserId.get(userId)?.disconnect(true);
			await room.lobby.removePlayers(players.map(({ userId }) => userId));
			room.matchStarted = false;
		} catch (error) {
			console.error('[lobby-service] could not start the game', error);
			room.matchStarted = false;
			// Reset first: clients clear their error on every lobby:state, so the
			// error has to arrive after the state that resets readiness.
			room.lobby.unreadyAll();
			room.nsp?.emit('lobby:error', { code: 'game-start-failed', message: 'The match could not be started. Ready up to try again.' });
		}
	};
	const updateCountdown = (room: LobbyRoom) => {
		const { lobby } = room;
		if (lobby.snapshot().readyToStart && room.countdownStartedAt === null && !room.matchStarted) {
			room.countdownStartedAt = Date.now();
			room.countdownInterval = setInterval(() => emitLobbyState(room), 1_000);
			room.countdownTimeout = setTimeout(() => {
				if (!lobby.snapshot().readyToStart) {
					clearCountdown(room);
					emitLobbyState(room);
					return;
				}
				if (room.countdownInterval) clearInterval(room.countdownInterval);
				room.countdownInterval = undefined;
				room.countdownTimeout = undefined;
				room.countdownStartedAt = null;
				room.matchStarted = true;
				emitLobbyState(room);
				const readyPlayers = lobby.snapshot().players;
				room.nsp?.emit('lobby:ready-for-match', {
					lobbyId: room.code,
					players: readyPlayers,
				});
				void startGame(room, readyPlayers);
			}, matchCountdownMs);
		} else if (!lobby.snapshot().readyToStart && room.countdownStartedAt !== null) {
			clearCountdown(room);
		}
		emitLobbyState(room);
	};
	// A lobby whose last member is gone closes, unless it is holding its code
	// through a match.
	const onLobbyChange = (room: LobbyRoom) => {
		updateCountdown(room);
		if (room.lobby.snapshot().playerCount === 0 && !room.matchStarted && room.matchEndsAt === null) closeLobby(room);
	};

	// POST /lobby: hosts a new lobby for the player in the login token and
	// answers with its code. The creator is the host and the first member,
	// counted as not connected until their socket arrives.
	const hostLobby = async (request: IncomingMessage, response: ServerResponse) => {
		let user: AuthenticatedUser;
		try {
			user = await authenticateToken(request.headers.authorization?.replace(/^Bearer /, ''));
		} catch {
			return sendJson(response, 401, { error: 'unauthorized' });
		}
		if (roomOf(user.id)) return sendJson(response, 409, { error: 'already-in-lobby' });
		// A taken code writes nothing, so draw again. Taking the free code in the
		// same step as the check is what stops two lobbies drawing the same one.
		let room: LobbyRoom | undefined;
		for (let attempt = 0; attempt < maxCodeAttempts && !room; attempt += 1) {
			const code = drawCode();
			if (lobbies.has(code)) continue;
			const created: LobbyRoom = { code, lobby: undefined as unknown as LobbyState, countdownStartedAt: null, matchStarted: false, matchEndsAt: null };
			created.lobby = new LobbyState(options.disconnectGraceMs, () => onLobbyChange(created), options.store, code);
			lobbies.set(code, created);
			room = created;
		}
		if (!room) return sendJson(response, 503, { error: 'no-free-code' });
		await room.lobby.addHost(user.id, user.email.split('@')[0].slice(0, 24));
		return sendJson(response, 201, { code: room.code });
	};

	// Marks a response as readable by the frontend when the request comes from
	// one of its origins; answers whether it did.
	const allowFrontendOrigin = (request: IncomingMessage, response: ServerResponse) => {
		const origin = request.headers.origin;
		if (!origin || !origins.includes(origin)) return false;
		response.setHeader('Access-Control-Allow-Origin', origin);
		response.setHeader('Vary', 'Origin');
		return true;
	};

	const httpServer = createServer((request, response) => {
		if (request.url === '/health') {
			sendJson(response, 200, { service: 'lobby-service', status: 'ok' });
			return;
		}
		// The browser asks before a cross-origin POST with an Authorization header
		// (a CORS preflight). Only the frontend's own origins, the same list
		// Socket.IO allows, are told yes; any other origin gets no CORS headers.
		if (request.method === 'OPTIONS' && request.url === '/lobby') {
			if (allowFrontendOrigin(request, response)) {
				response.setHeader('Access-Control-Allow-Methods', 'POST');
				response.setHeader('Access-Control-Allow-Headers', 'Authorization');
			}
			response.writeHead(204);
			response.end();
			return;
		}
		if (request.method === 'POST' && request.url === '/lobby') {
			// The browser checks the real response too before the page can read it.
			allowFrontendOrigin(request, response);
			hostLobby(request, response).catch((error: unknown) => {
				console.error('[lobby-service] could not host a lobby', error);
				sendJson(response, 500, { error: 'internal-error' });
			});
			return;
		}
		response.writeHead(404);
		response.end();
	});
	const io = new Server(httpServer, { cors: { origin: origins, methods: ['GET', 'POST'] } });
	const lobbyNamespaces = io.of(LOBBY_NAMESPACE);

	// Checks the token and whether this lobby can take the player, all while
	// the socket is still connecting: a refused player never reaches the lobby.
	lobbyNamespaces.use(async (socket, next) => {
		let user: AuthenticatedUser;
		try {
			user = await authenticateToken(socket.handshake.auth?.token);
		} catch {
			next(new Error('unauthorized'));
			return;
		}
		const requestedName = socket.handshake.auth?.displayName;
		const displayName = typeof requestedName === 'string' && requestedName.trim().length > 0
			? requestedName.trim().slice(0, 24)
			: user.email.split('@')[0].slice(0, 24);
		socket.data.user = { ...user, displayName } satisfies UserData;
		const room = lobbies.get(socket.nsp.name.slice('/lobby/'.length));
		if (!room) return next(new Error('unknown-lobby'));
		// Checked before lobby-full: a lobby counting down is always full.
		if (room.matchStarted || room.countdownStartedAt !== null || room.matchEndsAt !== null) return next(new Error('match-started'));
		if (!room.lobby.hasMember(user.id) && room.lobby.isFull()) return next(new Error('lobby-full'));
		socket.data.room = room;
		next();
	});

	lobbyNamespaces.on('connection', async (socket) => {
		const user = socket.data.user as UserData;
		const room = socket.data.room as LobbyRoom;
		const { lobby } = room;
		room.nsp = socket.nsp;
		const previousSocket = socketsByUserId.get(user.id);
		socketsByUserId.set(user.id, socket);
		if (previousSocket && previousSocket.id !== socket.id) previousSocket.disconnect(true);
		// One lobby at a time: arriving here leaves whichever lobby they were in.
		const previousRoom = roomOf(user.id);
		if (previousRoom && previousRoom !== room) await previousRoom.lobby.leave(user.id);

		await lobby.connect(user.id, user.displayName);
		socket.emit('lobby:state', lobbyStatePayload(room));

		socket.on('lobby:join', async () => {
			try {
				await lobby.join(user.id, user.displayName);
			} catch (error) {
				emitError(socket, error);
			}
		});

		socket.on('lobby:leave', async () => {
			try {
				await lobby.leave(user.id);
			} catch (error) {
				emitError(socket, error);
			}
		});

		socket.on('lobby:set-name', async (value: unknown) => {
			try {
				if (typeof value !== 'string' || value.trim().length < 1 || value.trim().length > 24) {
					throw new LobbyError('invalid-name', 'Choose a name between 1 and 24 characters.');
				}
				await lobby.setName(user.id, value.trim());
			} catch (error) {
				emitError(socket, error);
			}
		});

		socket.on('lobby:join-team', async (value: unknown) => {
			try {
				if (value !== 'a' && value !== 'b') {
					throw new LobbyError('invalid-team', 'Choose Team 1 or Team 2.');
				}
				await lobby.joinTeam(user.id, value as TeamId);
			} catch (error) {
				emitError(socket, error);
			}
		});

		socket.on('lobby:set-team-size', async (value: unknown) => {
			try {
				await lobby.setTeamSize(user.id, value);
			} catch (error) {
				emitError(socket, error);
			}
		});

		socket.on('lobby:set-ready', (value: unknown) => {
			try {
				if (room.matchStarted) throw new LobbyError('match-started', 'The lobby has already started the match.');
				if (typeof value !== 'boolean') throw new LobbyError('invalid-ready-status', 'Choose whether you are ready.');
				lobby.setReady(user.id, value);
			} catch (error) {
				emitError(socket, error);
			}
		});

		socket.on('disconnect', () => {
			if (socketsByUserId.get(user.id)?.id !== socket.id) return;
			socketsByUserId.delete(user.id);
			void lobby.disconnect(user.id).catch((error: unknown) => {
				console.error('[lobby-service] could not update disconnected player', error);
			});
		});
	});

	return {
		httpServer,
		io,
		// The open lobby with this code, for tests that inspect its state.
		lobbyFor: (code: string) => lobbies.get(code)?.lobby,
		// Kept so start-up waits on something; lobbies are not restored from
		// the store until it records which lobby each member is in.
		ready: Promise.resolve(),
		close: () => new Promise<void>((resolve) => {
			for (const room of [...lobbies.values()]) closeLobby(room);
			io.close(() => resolve());
		}),
	};
}

function drawLobbyCode(): string {
	return Array.from({ length: LOBBY_CODE_LENGTH }, () => LOBBY_CODE_ALPHABET[randomInt(LOBBY_CODE_ALPHABET.length)]).join('');
}

function sendJson(response: ServerResponse, status: number, body: unknown): void {
	response.writeHead(status, { 'Content-Type': 'application/json' });
	response.end(JSON.stringify(body));
}

function emitError(socket: Socket, error: unknown): void {
	if (error instanceof LobbyError) {
		socket.emit('lobby:error', { code: error.code, message: error.message });
		return;
	}
	console.error('[lobby-service] unexpected socket error', error);
	socket.emit('lobby:error', { code: 'internal-error', message: 'The lobby could not process that request.' });
}
