// US-9-T-1: Host a lobby and get a join code (pseudocode: test/host-lobby-pseudo.md)
//
// Every lobby is hosted over HTTP (POST /lobby) and then reached at its own
// socket URL, /lobby/<CODE>. These tests host lobbies, connect to them by
// code, and check that lobbies never leak into each other.
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';
import type { Socket } from 'socket.io-client';
import type { LobbySnapshot } from '../src/lobby-state';
import { pool } from '../src/db';
import { PostgresLobbyStore } from '../src/postgres-lobby-store';
import {
	GAME_SERVICE_URL,
	emitAndWaitForState,
	gameServiceResponse,
	hostLobby,
	hostLobbyCode,
	lobbyClient,
	nextEvent,
	nextLobbyState,
	startTestService,
	tokenFor,
} from './helpers';

// The code alphabet leaves out I, O, 0 and 1, which are easy to mix up.
const LOBBY_CODE = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/;
// Matches the disconnect grace startTestService sets, plus some slack.
const PAST_GRACE_MS = 800;
const FIVE_MINUTES_MS = 5 * 60 * 1000;

let lobbyService: Awaited<ReturnType<typeof startTestService>>['service'];
let baseUrl = '';
let clients: Socket[] = [];
// Stands in for GameService's PUT /game. Requests to LobbyService itself
// (POST /lobby) still go to the real fetch.
let gameService: Mock;

async function start(options: Parameters<typeof startTestService>[0] = {}): Promise<void> {
	await lobbyService?.close();
	({ service: lobbyService, baseUrl } = await startTestService({ matchCountdownMs: 50, ...options }));
}

beforeEach(async () => {
	clients = [];
	const realFetch = globalThis.fetch;
	gameService = vi.fn(() => Promise.resolve(gameServiceResponse(201, { gameId: 'stub-game-id', endsAt: Date.now() + 60_000 })));
	vi.stubGlobal('fetch', (url: string | URL, init?: RequestInit) => (
		String(url).startsWith(GAME_SERVICE_URL) ? gameService(url, init) : realFetch(url, init)
	));
	await start();
});

afterEach(async () => {
	for (const client of clients) client.disconnect();
	await lobbyService.close();
	vi.unstubAllGlobals();
});

// Opens a socket to `path` as `userId` without waiting for the outcome.
async function openSocket(path: string, userId: string): Promise<Socket> {
	const client = lobbyClient(baseUrl, path, await tokenFor(userId), `Player ${userId}`);
	clients.push(client);
	return client;
}

// Connects `userId` to the lobby with `code` and waits for the first state.
async function connectTo(code: string, userId: string): Promise<Socket> {
	const client = await openSocket(`/lobby/${code}`, userId);
	const initialState = nextEvent<LobbySnapshot>(client, 'lobby:state');
	client.connect();
	await initialState;
	return client;
}

// Connects `userId` to `path` and resolves with why the server refused it.
async function refusalAt(path: string, userId: string): Promise<string> {
	const client = await openSocket(path, userId);
	const refused = nextEvent<Error>(client, 'connect_error');
	client.connect();
	return (await refused).message;
}

// Connects and joins one more player, waiting until the lobby counts them.
async function joinPlayer(code: string, userId: string): Promise<Socket> {
	const client = await connectTo(code, userId);
	await emitAndWaitForState(client, 'lobby:join', undefined, (state) => state.players.some((player) => player.userId === userId));
	return client;
}

// Hosts a lobby and fills all six seats: the host plus five players.
async function hostFullLobby(prefix: string): Promise<{ code: string; sockets: Socket[] }> {
	const code = await hostLobbyCode(baseUrl, `${prefix}-host`);
	const sockets = [await connectTo(code, `${prefix}-host`)];
	for (let index = 1; index < 6; index += 1) sockets.push(await joinPlayer(code, `${prefix}-${index}`));
	return { code, sockets };
}

// Hosts a 1v1 lobby, seats both players on opposite teams and readies them
// both, so its countdown is running when this returns.
async function hostReadyOneVsOne(prefix: string): Promise<{ code: string; host: Socket; guest: Socket }> {
	const code = await hostLobbyCode(baseUrl, `${prefix}-host`);
	const host = await connectTo(code, `${prefix}-host`);
	const guest = await joinPlayer(code, `${prefix}-guest`);
	await emitAndWaitForState(host, 'lobby:set-team-size', 1, (state) => state.teamSize === 1);
	await emitAndWaitForState(host, 'lobby:join-team', 'a', (state) => state.players.some((player) => player.team === 'a'));
	await emitAndWaitForState(guest, 'lobby:join-team', 'b', (state) => state.players.some((player) => player.team === 'b'));
	const countingDown = nextLobbyState(host, (state) => (state as LobbySnapshot & { countdownSecondsRemaining: number | null }).countdownSecondsRemaining !== null);
	host.emit('lobby:set-ready', true);
	guest.emit('lobby:set-ready', true);
	await countingDown;
	return { code, host, guest };
}

// Hosts a 1v1 lobby and lets its match start; the players' sockets close.
async function hostStartedMatch(prefix: string): Promise<string> {
	const { code, host } = await hostReadyOneVsOne(prefix);
	await nextEvent(host, 'lobby:game-started');
	return code;
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Makes the code generator hand out `codes` in order, repeating the last.
function drawCodes(...codes: string[]): () => string {
	let next = 0;
	return () => codes[Math.min(next++, codes.length - 1)];
}

describe('US-9-T-1 hosting creates a lobby and answers with its code (AC 1)', () => {
	// The server draws the code; the client never picks one. The answer is
	// what the host shares with friends, so it has to be in the alphabet
	// they can read back without confusing characters.
	it('US-9-T-1 answers a POST /lobby with a code of four characters from the unambiguous alphabet', async () => {
		const response = await hostLobby(baseUrl, 'host-1');
		// A missing route answers with no JSON at all; treat that as no code.
		const body = await response.json().catch(() => ({})) as { code?: unknown };
		expect(body.code).toMatch(LOBBY_CODE);
	});

	// The caller becomes the host from the moment the lobby exists, before
	// their socket even arrives, so it is their lobby to configure.
	it('US-9-T-1 names the caller of POST /lobby as the host of the created lobby', async () => {
		const code = await hostLobbyCode(baseUrl, 'host-2');
		const host = await openSocket(`/lobby/${code}`, 'host-2');
		const state = nextEvent<LobbySnapshot>(host, 'lobby:state');
		host.connect();
		expect((await state).hostId).toBe('host-2');
	});

	// Who the host is comes from the login token, so a request without one
	// cannot create a lobby on nobody's behalf.
	it('US-9-T-1 rejects a POST /lobby with no Authorization header as unauthorized', async () => {
		const response = await fetch(`${baseUrl}/lobby`, { method: 'POST' });
		expect(response.status).toBe(401);
	});

	// The redraw cap: if codes are never freed, every draw comes back taken.
	// The request must give up rather than loop forever.
	it('US-9-T-1 fails a POST /lobby once every redraw comes back taken', async () => {
		await start({ drawCode: () => 'AAAA' });
		await hostLobby(baseUrl, 'cap-first');
		const response = await hostLobby(baseUrl, 'cap-second');
		expect(response.status).toBe(503);
	});
});

describe('US-9-T-1 a browser can host from the frontend\'s origin', () => {
	// The frontend runs on another origin and sends an Authorization header,
	// so the browser asks first (a CORS preflight) and only sends the POST if
	// LobbyService allows that origin. Node's fetch skips this, so it is checked here.
	it('US-9-T-1 allows the frontend\'s origin in its answer to the preflight for POST /lobby', async () => {
		const response = await fetch(`${baseUrl}/lobby`, {
			method: 'OPTIONS',
			headers: {
				Origin: 'http://localhost:3000',
				'Access-Control-Request-Method': 'POST',
				'Access-Control-Request-Headers': 'authorization',
			},
		});
		expect(response.headers.get('access-control-allow-origin')).toBe('http://localhost:3000');
	});

	// The browser also checks the real response, not just the preflight,
	// before it lets the page read the lobby's code.
	it('US-9-T-1 allows the frontend\'s origin on the POST /lobby response', async () => {
		const response = await fetch(`${baseUrl}/lobby`, {
			method: 'POST',
			headers: { Origin: 'http://localhost:3000', Authorization: `Bearer ${await tokenFor('cors-host')}` },
		});
		expect(response.headers.get('access-control-allow-origin')).toBe('http://localhost:3000');
	});
});

describe('US-9-T-1 the code is uppercase only (AC 2)', () => {
	// Socket.IO treats /lobby/abcd and /lobby/ABCD as different namespaces,
	// so the server only ever accepts the uppercase one. The screen uppercases
	// what a player types before it connects.
	it('US-9-T-1 turns away a socket using the lowercase spelling of an open lobby\'s code', async () => {
		await start({ drawCode: () => 'ABCD' });
		await hostLobbyCode(baseUrl, 'upper-host');
		expect(await refusalAt('/lobby/abcd', 'lower-guest')).toBe('Invalid namespace');
	});
});

describe('US-9-T-1 two lobbies never hold the same code (AC 3)', () => {
	// Uniqueness comes from the insert itself: a taken code writes nothing,
	// so the server draws again rather than handing out the same code twice.
	it('US-9-T-1 answers with a different free code when the first draw is already held', async () => {
		await start({ drawCode: drawCodes('AAAA', 'AAAA', 'BBBB') });
		await hostLobbyCode(baseUrl, 'unique-first');
		expect(await hostLobbyCode(baseUrl, 'unique-second')).toBe('BBBB');
	});
});

describe('US-9-T-1 two lobbies run at once without touching each other (AC 4)', () => {
	// Seats are counted per lobby, so one full lobby never blocks another.
	it('US-9-T-1 lets a player into a second lobby while the first is full', async () => {
		await hostFullLobby('seats');
		const otherCode = await hostLobbyCode(baseUrl, 'seats-other-host');
		const guest = await openSocket(`/lobby/${otherCode}`, 'seats-other-guest');
		const admitted = nextEvent<LobbySnapshot>(guest, 'lobby:state');
		guest.connect();
		await expect(admitted).resolves.toBeDefined();
	});

	// Ready states are per lobby: a whole lobby readying up leaves another
	// lobby's ready count alone.
	it('US-9-T-1 keeps a second lobby\'s ready count at 0 when every player in the first readies up', async () => {
		await hostReadyOneVsOne('ready');
		const otherCode = await hostLobbyCode(baseUrl, 'ready-other-host');
		const other = await openSocket(`/lobby/${otherCode}`, 'ready-other-host');
		const state = nextEvent<LobbySnapshot>(other, 'lobby:state');
		other.connect();
		expect((await state).readyCount).toBe(0);
	});

	// Team size is per lobby: one host changing it leaves the other at 3.
	it('US-9-T-1 keeps a second lobby\'s team size when the first lobby\'s host changes it', async () => {
		const firstCode = await hostLobbyCode(baseUrl, 'size-first-host');
		const firstHost = await connectTo(firstCode, 'size-first-host');
		await emitAndWaitForState(firstHost, 'lobby:set-team-size', 1, (state) => state.teamSize === 1);
		const otherCode = await hostLobbyCode(baseUrl, 'size-other-host');
		const other = await openSocket(`/lobby/${otherCode}`, 'size-other-host');
		const state = nextEvent<LobbySnapshot>(other, 'lobby:state');
		other.connect();
		expect((await state).teamSize).toBe(3);
	});
});

// These run the real Postgres store against the lobby_service database: the
// other tests run without a store, so they never reach the store's SQL.
describe('US-9-T-1 two lobbies count their seats and teams separately in the database (AC 4)', () => {
	const store = new PostgresLobbyStore(pool);

	// Puts `count` players (optionally all on `team`) straight into lobby `code`'s rows. Plain SQL, not the
	// store, so the setup can't quietly do something else if the store's
	// arguments don't line up (vitest does not typecheck).
	async function seat(code: string, prefix: string, count: number, team: 'a' | 'b' | null = null): Promise<void> {
		for (let index = 0; index < count; index += 1) {
			await pool.query(
				'INSERT INTO lobby_members (user_id, display_name, lobby_code, team) VALUES ($1, $2, $3, $4)',
				[`${prefix}-${index}`, `Player ${index}`, code, team],
			);
		}
	}

	beforeEach(async () => {
		await pool.query('DELETE FROM lobby_members');
	});

	afterAll(async () => {
		await pool.end();
	});

	// Seats were counted across the whole table, so six players anywhere
	// filled every lobby. Each lobby gets its own six.
	it('US-9-T-1 seats a player in a second lobby while another lobby already has 6 members', async () => {
		await seat('AAAA', 'full', 6);
		await expect(store.addMember('BBBB', 'second-lobby-player', 'Second')).resolves.toBeUndefined();
	});

	// Team spots were counted across the whole table too, so a full Team 1 in
	// one lobby blocked Team 1 in every other.
	it('US-9-T-1 lets a player in a second lobby join Team 1 while another lobby\'s Team 1 is full', async () => {
		await seat('AAAA', 'team', 3, 'a');
		await store.addMember('BBBB', 'second-team-player', 'Second');
		await expect(store.setTeam('BBBB', 'second-team-player', 'a')).resolves.toBeUndefined();
	});
});

describe('US-9-T-1 a closed lobby\'s code stops resolving and can be drawn again (AC 5)', () => {
	// A lobby whose last member is gone closes, so its code is unknown again.
	it('US-9-T-1 refuses as unknown-lobby once the last member left and the grace has ended', async () => {
		const code = await hostLobbyCode(baseUrl, 'closing-host');
		const host = await connectTo(code, 'closing-host');
		host.disconnect();
		await wait(PAST_GRACE_MS);
		expect(await refusalAt(`/lobby/${code}`, 'closing-late')).toBe('unknown-lobby');
	});

	// Closing frees the code, so a later draw of the same code succeeds.
	it('US-9-T-1 answers with a closed lobby\'s old code when the generator draws it again', async () => {
		await start({ drawCode: () => 'CCCC' });
		await hostLobbyCode(baseUrl, 'reuse-first');
		await wait(PAST_GRACE_MS);
		expect(await hostLobbyCode(baseUrl, 'reuse-second')).toBe('CCCC');
	});
});

describe('US-9-T-1 the host is handed to the longest-present member (AC 6)', () => {
	// The lobby stores its host. When they leave, whoever has been in the
	// lobby longest takes over, not whoever happened to act last.
	it('US-9-T-1 makes whichever remaining player took their seat earliest the host when the host leaves', async () => {
		const code = await hostLobbyCode(baseUrl, 'handoff-host');
		const host = await connectTo(code, 'handoff-host');
		const earlier = await joinPlayer(code, 'handoff-earlier');
		await joinPlayer(code, 'handoff-later');
		const handedOff = nextLobbyState(earlier, (state) => !state.players.some((player) => player.userId === 'handoff-host'));
		host.emit('lobby:leave');
		expect((await handedOff).hostId).toBe('handoff-earlier');
	});
});

describe('US-9-T-1 a host who never connects loses the lobby (AC 7)', () => {
	// The host is a member from the start but counts as not connected, so
	// the usual disconnect grace removes them and the lobby closes.
	it('US-9-T-1 stops resolving a hosted lobby\'s URL once the grace passes without the host connecting', async () => {
		const code = await hostLobbyCode(baseUrl, 'absent-host');
		await wait(PAST_GRACE_MS);
		expect(await refusalAt(`/lobby/${code}`, 'absent-guest')).toBe('unknown-lobby');
	});
});

describe('US-9-T-1 an unknown code and a full lobby are both refused (AC 8)', () => {
	// The refusal happens while connecting, so the player never reaches a lobby.
	it('US-9-T-1 refuses a socket for a code no lobby holds as unknown-lobby', async () => {
		expect(await refusalAt('/lobby/ZZZZ', 'unknown-guest')).toBe('unknown-lobby');
	});

	it('US-9-T-1 refuses a socket for a lobby whose every seat is taken as lobby-full', async () => {
		const { code } = await hostFullLobby('full');
		expect(await refusalAt(`/lobby/${code}`, 'full-extra')).toBe('lobby-full');
	});

	// A member already holds a seat, so a full lobby still lets them back in
	// (a page refresh, say).
	it('US-9-T-1 lets a member of a full lobby reconnect to it', async () => {
		const { code, sockets } = await hostFullLobby('rejoin');
		sockets[1].disconnect();
		const back = await openSocket(`/lobby/${code}`, 'rejoin-1');
		const admitted = nextEvent<LobbySnapshot>(back, 'lobby:state');
		back.connect();
		await expect(admitted).resolves.toBeDefined();
	});
});

describe('US-9-T-1 a player belongs to one lobby at a time (AC 9)', () => {
	// Connecting to a second lobby leaves the first, wherever the old socket was.
	it('US-9-T-1 drops a player from the first lobby\'s state when they connect to a second lobby', async () => {
		const firstCode = await hostLobbyCode(baseUrl, 'move-first-host');
		const firstHost = await connectTo(firstCode, 'move-first-host');
		await joinPlayer(firstCode, 'move-player');
		const secondCode = await hostLobbyCode(baseUrl, 'move-second-host');
		const left = nextLobbyState(firstHost, (state) => !state.players.some((player) => player.userId === 'move-player'));
		await connectTo(secondCode, 'move-player');
		await expect(left).resolves.toBeDefined();
	});

	// Hosting would put them in a second lobby, so it is refused.
	it('US-9-T-1 refuses a POST /lobby from a player already in a lobby as already-in-lobby', async () => {
		await hostLobbyCode(baseUrl, 'twice-host');
		const response = await hostLobby(baseUrl, 'twice-host');
		const body = await response.json().catch(() => ({})) as { error?: unknown };
		expect(body.error).toBe('already-in-lobby');
	});

	// The refusal changes nothing: they are still in the lobby they were in.
	it('US-9-T-1 still lists a player in their lobby after their POST /lobby is refused', async () => {
		const code = await hostLobbyCode(baseUrl, 'stay-host');
		await hostLobby(baseUrl, 'stay-host');
		const host = await openSocket(`/lobby/${code}`, 'stay-host');
		const state = nextEvent<LobbySnapshot>(host, 'lobby:state');
		host.connect();
		expect((await state).players.some((player) => player.userId === 'stay-host')).toBe(true);
	});
});

describe('US-9-T-1 a lobby whose match has started refuses as started (AC 10)', () => {
	// The lobby keeps its code and sits empty during the match, so a late
	// friend learns the match started instead of being told the code is wrong.
	it('US-9-T-1 refuses a socket for a lobby whose match has started as match-started', async () => {
		const code = await hostStartedMatch('started');
		expect(await refusalAt(`/lobby/${code}`, 'started-late')).toBe('match-started');
	});

	// The code is held until 5 minutes after the match is due to end.
	it('US-9-T-1 still refuses as match-started after the match\'s end time but within 5 minutes of it', async () => {
		gameService.mockImplementation(() => Promise.resolve(gameServiceResponse(201, { gameId: 'ended-game', endsAt: Date.now() - 1_000 })));
		const code = await hostStartedMatch('ended');
		expect(await refusalAt(`/lobby/${code}`, 'ended-late')).toBe('match-started');
	});

	// After that the lobby closes and its code is unknown again.
	it('US-9-T-1 stops resolving a lobby\'s URL once 5 minutes have passed after its match was due to end', async () => {
		gameService.mockImplementation(() => Promise.resolve(gameServiceResponse(201, { gameId: 'old-game', endsAt: Date.now() - FIVE_MINUTES_MS - 1_000 })));
		const code = await hostStartedMatch('expired');
		await wait(100);
		expect(await refusalAt(`/lobby/${code}`, 'expired-late')).toBe('unknown-lobby');
	});
});

describe('US-9-T-1 a lobby counting down takes no more players (AC 11)', () => {
	// A player arriving mid-countdown could otherwise change the roster or
	// reset everyone's ready state, so the lobby stops taking players.
	it('US-9-T-1 refuses a socket connecting while the lobby counts down as match-started', async () => {
		await start({ matchCountdownMs: 1_000 });
		const { code } = await hostReadyOneVsOne('countdown');
		expect(await refusalAt(`/lobby/${code}`, 'countdown-late')).toBe('match-started');
	});

	// The refused player never reaches the lobby, so the countdown runs on.
	it('US-9-T-1 still starts the match after refusing a socket during the countdown', async () => {
		await start({ matchCountdownMs: 300 });
		const { code, host } = await hostReadyOneVsOne('runs-on');
		const started = nextEvent(host, 'lobby:game-started');
		await refusalAt(`/lobby/${code}`, 'runs-on-late');
		await expect(started).resolves.toBeDefined();
	});

	// A start that fails clears the block, so the lobby takes players again.
	it('US-9-T-1 takes connections again once GameService fails to start the match', async () => {
		gameService.mockImplementation(() => Promise.resolve(gameServiceResponse(500, { error: 'down' })));
		const { code, host } = await hostReadyOneVsOne('failed');
		await nextEvent(host, 'lobby:error');
		await emitAndWaitForState(host, 'lobby:set-team-size', 2, (state) => state.teamSize === 2);
		const guest = await openSocket(`/lobby/${code}`, 'failed-late');
		const admitted = nextEvent<LobbySnapshot>(guest, 'lobby:state');
		guest.connect();
		await expect(admitted).resolves.toBeDefined();
	});
});

describe('US-9-T-1 each lobby has its own socket URL (AC 12)', () => {
	// One namespace per lobby, so one lobby's events reach only its players.
	it('US-9-T-1 never delivers one lobby\'s lobby:state to a socket connected to another lobby', async () => {
		const firstCode = await hostLobbyCode(baseUrl, 'quiet-first-host');
		const firstHost = await connectTo(firstCode, 'quiet-first-host');
		const otherCode = await hostLobbyCode(baseUrl, 'quiet-other-host');
		const otherHost = await connectTo(otherCode, 'quiet-other-host');
		// The other lobby may still be sending its own states, so this looks
		// for the first lobby's rename arriving, not for silence.
		const seen: LobbySnapshot[] = [];
		otherHost.on('lobby:state', (state: LobbySnapshot) => seen.push(state));
		await emitAndWaitForState(firstHost, 'lobby:set-name', 'Renamed', (state) => state.players.some((player) => player.displayName === 'Renamed'));
		await wait(100);
		expect(seen.some((state) => state.players.some((player) => player.displayName === 'Renamed'))).toBe(false);
	});

	// GameService and the players learn which lobby a match came from.
	it('US-9-T-1 sends the lobby\'s own code in lobby:ready-for-match', async () => {
		await start({ matchCountdownMs: 300 });
		const { code, host } = await hostReadyOneVsOne('ready-code');
		const readiness = await nextEvent<{ lobbyId: string }>(host, 'lobby:ready-for-match');
		expect(readiness.lobbyId).toBe(code);
	});

	// Anything but four uppercase characters of the code alphabet is not a
	// lobby URL at all, so Socket.IO turns it away before any lobby code runs.
	it('US-9-T-1 turns away a socket for a URL that is not four characters of the code alphabet', async () => {
		expect(await refusalAt('/lobby/AB1O', 'shape-guest')).toBe('Invalid namespace');
	});
});
