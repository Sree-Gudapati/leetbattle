// US-9-T-1: the lobby socket uses the lobby's own URL (pseudocode: test/host-lobby-pseudo.md)
//
// These render the real lobby pages inside the real LobbySocketProvider, with
// socket.io-client replaced by a fake, so they check which URL a page really
// connects to without opening a network connection.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { fakeUser } from './helpers';

const socketMocks = vi.hoisted(() => ({
	io: vi.fn(),
	params: { code: 'QRST' } as Record<string, string>,
}));

vi.mock('socket.io-client', () => ({ io: (...args: unknown[]) => socketMocks.io(...args) }));
vi.mock('next/navigation', () => ({
	useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
	useParams: () => socketMocks.params,
}));
vi.mock('../app/login/context', () => ({ useAuth: () => ({ user: fakeUser, isLoading: false }) }));

import { LobbySocketProvider } from '../app/lobby/socket-context';
import LobbyCodePage from '../app/lobby/[code]/page';
import LobbyPage from '../app/lobby/page';

// LobbyService's default address (NEXT_PUBLIC_LOBBY_URL is unset in tests).
const LOBBY_URL = 'http://localhost:4003';
const TOKEN = 'test-login-token';

type Handler = (_payload: unknown) => void;

// A stand-in for a socket.io-client Socket that records its handlers, so a
// test can fire server events by hand.
function fakeSocket() {
	const handlers = new Map<string, Handler[]>();
	const socket = {
		connected: false,
		on: vi.fn((event: string, handler: Handler) => {
			handlers.set(event, [...(handlers.get(event) ?? []), handler]);
			return socket;
		}),
		connect: vi.fn(),
		disconnect: vi.fn(),
		emit: vi.fn(),
	};
	const fire = (event: string, payload?: unknown) => {
		for (const handler of handlers.get(event) ?? []) handler(payload);
	};
	return { socket, fire };
}

let sockets: ReturnType<typeof fakeSocket>[];

beforeEach(() => {
	vi.clearAllMocks();
	sockets = [];
	socketMocks.params = { code: 'QRST' };
	socketMocks.io.mockImplementation(() => {
		const fake = fakeSocket();
		sockets.push(fake);
		return fake.socket;
	});
	localStorage.setItem('authToken', TOKEN);
});
afterEach(() => {
	cleanup();
	localStorage.clear();
});

const renderInProvider = (page: ReactNode) => render(<LobbySocketProvider>{page}</LobbySocketProvider>);

// LobbyService refuses a connection while it is still connecting, so the
// refusal reaches the client as a connect_error carrying its code.
function refuse(code: string) {
	act(() => sockets[0].fire('connect_error', new Error(code)));
}

describe('US-9-T-1 the lobby socket uses the lobby\'s own URL (AC 12)', () => {
	// Each lobby is its own socket URL on LobbyService, and the server reads
	// who the player is from the token in the handshake.
	it('US-9-T-1 connects /lobby/<code> to that lobby\'s socket URL with the login token', () => {
		renderInProvider(<LobbyCodePage />);
		expect(socketMocks.io).toHaveBeenCalledWith(`${LOBBY_URL}/lobby/QRST`, expect.objectContaining({
			auth: expect.objectContaining({ token: TOKEN }),
		}));
	});

	// Socket.IO treats /lobby/abcd and /lobby/ABCD as different URLs, and the
	// server only has the uppercase one, so the page uppercases the code.
	it('US-9-T-1 connects /lobby/abcd to the ABCD lobby\'s socket URL, not the lowercase one', () => {
		socketMocks.params = { code: 'abcd' };
		renderInProvider(<LobbyCodePage />);
		expect(socketMocks.io.mock.calls[0]?.[0]).toBe(`${LOBBY_URL}/lobby/ABCD`);
	});

	// /lobby holds no lobby, and nothing holds a socket unless it is in a lobby.
	it('US-9-T-1 opens no socket on the /lobby page', () => {
		renderInProvider(<LobbyPage />);
		expect(socketMocks.io).not.toHaveBeenCalled();
	});
});

describe('US-9-T-1 a lobby that cannot be joined says why', () => {
	// A stale link or a closed lobby gets a real answer, not a generic error.
	it('US-9-T-1 says the lobby no longer exists when the connection is refused as unknown-lobby', () => {
		renderInProvider(<LobbyCodePage />);
		refuse('unknown-lobby');
		expect(screen.getByRole('alert').textContent).toMatch(/no longer exists/i);
	});

	// The dead end comes with a way out. (The top bar's "LeetBattle home"
	// logo is always there; this is the screen's own button.)
	it('US-9-T-1 shows a button back to the home page when the connection is refused as unknown-lobby', () => {
		renderInProvider(<LobbyCodePage />);
		refuse('unknown-lobby');
		expect(screen.getByRole('link', { name: 'Back to home' }).getAttribute('href')).toBe('/');
	});

	// A friend arriving late learns the match started, not that the code is wrong.
	it('US-9-T-1 says the match has already started when the connection is refused as match-started', () => {
		renderInProvider(<LobbyCodePage />);
		refuse('match-started');
		expect(screen.getByRole('alert').textContent).toMatch(/already started/i);
	});

	// Every seat is taken, so the player is told why they cannot get in.
	it('US-9-T-1 says the lobby is full when the connection is refused as lobby-full', () => {
		renderInProvider(<LobbyCodePage />);
		refuse('lobby-full');
		expect(screen.getByRole('alert').textContent).toMatch(/lobby is full/i);
	});
});
