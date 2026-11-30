// US-7-T-3: Ladder parties: queue socket context (app/ladder/socket-context.tsx)
// Acceptance criteria covered:
//   7. When a player joins the party, every member of the party sees it
//      (`party:state` from QueueService is handed to the page)
// socket.io-client is replaced with a fake, so no real connection is opened.
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { fakeUser } from './helpers';

const socketMocks = vi.hoisted(() => ({
	io: vi.fn(),
}));

vi.mock('socket.io-client', () => ({ io: (...args: unknown[]) => socketMocks.io(...args) }));
vi.mock('../app/login/context', () => ({ useAuth: () => ({ user: fakeUser, isLoading: false }) }));

import { QueueSocketProvider, useQueueSocket } from '../app/ladder/socket-context';

type Handler = (_payload: unknown) => void;

// `fire` triggers a server event.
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

function Consumer() {
	const { connect, party } = useQueueSocket();
	useEffect(() => {
		connect();
	}, [connect]);
	return <span data-testid="party">{party ? party.members.map(({ displayName }) => displayName).join(',') : 'none'}</span>;
}

let sockets: ReturnType<typeof fakeSocket>[];

beforeEach(() => {
	vi.clearAllMocks();
	sockets = [];
	socketMocks.io.mockImplementation(() => {
		const fake = fakeSocket();
		sockets.push(fake);
		return fake.socket;
	});
	localStorage.setItem('authToken', 'token-1');
	render(
		<QueueSocketProvider>
			<Consumer />
		</QueueSocketProvider>,
	);
});

afterEach(() => {
	cleanup();
	localStorage.clear();
});

describe('US-7-T-3 party state from QueueService (criterion 7)', () => {
	it('US-7-T-3 has no party before QueueService sends one', () => {
		expect(screen.getByTestId('party').textContent).toBe('none');
	});

	it('US-7-T-3 exposes the party members from party:state', () => {
		act(() => sockets[0].fire('party:state', {
			partyId: 'party-1',
			members: [{ userId: 'u1', displayName: 'Ada' }, { userId: 'u2', displayName: 'Bob' }],
			queuedBy: null,
		}));

		expect(screen.getByTestId('party').textContent).toBe('Ada,Bob');
	});

	it('US-7-T-3 clears the party when party:state says the player is in none', () => {
		act(() => sockets[0].fire('party:state', { partyId: 'party-1', members: [{ userId: 'u1', displayName: 'Ada' }], queuedBy: null }));
		act(() => sockets[0].fire('party:state', null));

		expect(screen.getByTestId('party').textContent).toBe('none');
	});
});
