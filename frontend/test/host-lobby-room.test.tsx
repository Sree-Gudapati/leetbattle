// US-9-T-1: the lobby screen at /lobby/<code> (pseudocode: test/host-lobby-pseudo.md)
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

// The route parameter, the auth context and the lobby socket context are all
// fakes: these tests never talk to LobbyService.
const roomMocks = vi.hoisted(() => ({
	params: { code: 'abcd' } as Record<string, string>,
	connect: vi.fn(),
	useLobbySocket: vi.fn(),
}));

vi.mock('next/navigation', () => ({
	useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
	useParams: () => roomMocks.params,
}));
vi.mock('../app/login/context', () => ({
	useAuth: () => ({ user: { id: 'u1', name: 'Ada', email: 'ada@example.test' }, isLoading: false }),
}));
vi.mock('../app/lobby/socket-context', () => ({
	useLobbySocket: () => roomMocks.useLobbySocket(),
}));

import LobbyCodePage from '../app/lobby/[code]/page';

// A one-player lobby the signed-in user (u1) hosts.
function configureLobby(context: Record<string, unknown> = {}) {
	roomMocks.useLobbySocket.mockReturnValue({
		socket: { connected: true, emit: vi.fn() },
		connected: true,
		lobby: {
			players: [{ userId: 'u1', displayName: 'Ada', team: null, connected: true, ready: false }],
			playerCount: 1,
			readyCount: 0,
			canReady: false,
			readyToStart: false,
			countdownSecondsRemaining: null,
			teamSize: 3,
			hostId: 'u1',
		},
		error: null,
		matchReadiness: null,
		gameStarted: null,
		connect: roomMocks.connect,
		clearError: vi.fn(),
		...context,
	});
}

beforeEach(() => {
	vi.clearAllMocks();
	roomMocks.params = { code: 'abcd' };
	configureLobby();
});
afterEach(() => cleanup());

describe('US-9-T-1 the lobby screen shows its code (AC 2)', () => {
	// Codes are uppercase everywhere, so a lowercase link still shows the
	// code the way friends will type it.
	it('US-9-T-1 shows the code of /lobby/abcd as ABCD', () => {
		render(<LobbyCodePage />);
		expect(screen.getByText('ABCD')).toBeTruthy();
	});

	// Every member can share the code without retyping it.
	it('US-9-T-1 writes the code to the clipboard when the copy button is clicked', async () => {
		// userEvent.setup() swaps in a clipboard the test can read back.
		const user = userEvent.setup();
		render(<LobbyCodePage />);
		await user.click(screen.getByRole('button', { name: /copy/i }));
		expect(await navigator.clipboard.readText()).toBe('ABCD');
	});
});
