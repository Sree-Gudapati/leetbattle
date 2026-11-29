// Helpers shared by the LobbyService test files: login tokens, a test server
// on a random port, and small waits for socket events.
import { EncryptJWT } from 'jose';
import { io } from 'socket.io-client';
import type { Socket } from 'socket.io-client';
import { createLobbyService } from '../src/server';
import type { LobbySnapshot } from '../src/lobby-state';

export const SECRET = 'local-test-secret-'.padEnd(64, 'x');
export const GAME_SERVICE_URL = 'http://localhost:4004';

export async function tokenFor(userId: string): Promise<string> {
	return new EncryptJWT({ id: userId, email: `${userId}@example.test` })
		.setProtectedHeader({ alg: 'dir', enc: 'A256CBC-HS512' })
		.setIssuedAt()
		.setExpirationTime('5m')
		.encrypt(new TextEncoder().encode(SECRET));
}

// Starts a LobbyService on a random port. The defaults match production apart
// from a short disconnect grace; tests pass overrides for the rest.
export async function startTestService(options: Parameters<typeof createLobbyService>[0] = {}) {
	process.env.SECRET = SECRET;
	const service = createLobbyService({ disconnectGraceMs: 500, origins: ['http://localhost:3000'], ...options });
	await new Promise<void>((resolve) => service.httpServer.listen(0, '127.0.0.1', resolve));
	const address = service.httpServer.address();
	if (!address || typeof address === 'string') throw new Error('Lobby test server did not bind a TCP port.');
	return { service, baseUrl: `http://127.0.0.1:${address.port}` };
}

// Hosts a lobby as `userId`, sending the login token the way the browser
// does: in the Authorization header, never in the body.
export async function hostLobby(baseUrl: string, userId: string): Promise<Response> {
	return fetch(`${baseUrl}/lobby`, {
		method: 'POST',
		headers: { Authorization: `Bearer ${await tokenFor(userId)}` },
	});
}

// Hosts a lobby and returns just its code.
export async function hostLobbyCode(baseUrl: string, userId: string): Promise<string> {
	const response = await hostLobby(baseUrl, userId);
	const body = await response.json() as { code: string };
	return body.code;
}

// A socket for the lobby at `path` (e.g. `/lobby/ABCD`), not yet connected.
export function lobbyClient(baseUrl: string, path: string, token: string, displayName: string): Socket {
	return io(`${baseUrl}${path}`, {
		autoConnect: false,
		reconnection: false,
		transports: ['websocket'],
		auth: { token, displayName },
	});
}

export function nextEvent<T>(socket: Socket, event: string, timeoutMs = 2_000): Promise<T> {
	return new Promise((resolve, reject) => {
		const timeout = setTimeout(() => reject(new Error(`Timed out waiting for ${event}`)), timeoutMs);
		socket.once(event, (value: T) => {
			clearTimeout(timeout);
			resolve(value);
		});
	});
}

export function nextLobbyState(socket: Socket, predicate: (_state: LobbySnapshot) => boolean = () => true): Promise<LobbySnapshot> {
	return new Promise((resolve, reject) => {
		const timeout = setTimeout(() => {
			socket.off('lobby:state', onState);
			reject(new Error('Timed out waiting for the expected lobby state'));
		}, 2_000);
		const onState = (state: LobbySnapshot) => {
			if (!predicate(state)) return;
			clearTimeout(timeout);
			socket.off('lobby:state', onState);
			resolve(state);
		};
		socket.on('lobby:state', onState);
	});
}

export function expectNoEvent(socket: Socket, event: string, waitMs: number): Promise<void> {
	return new Promise((resolve, reject) => {
		const timeout = setTimeout(() => {
			socket.off(event, onEvent);
			resolve();
		}, waitMs);
		const onEvent = () => {
			clearTimeout(timeout);
			reject(new Error(`Unexpectedly received ${event}`));
		};
		socket.once(event, onEvent);
	});
}

export async function emitAndWaitForState(
	socket: Socket,
	event: string,
	payload?: unknown,
	predicate: (_state: LobbySnapshot) => boolean = () => true,
): Promise<LobbySnapshot> {
	const state = nextLobbyState(socket, predicate);
	socket.emit(event, payload);
	return state;
}

export function gameServiceResponse(status: number, body: unknown): Response {
	return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}
