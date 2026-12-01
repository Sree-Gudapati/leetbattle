// US-9-2: Join a lobby by code (pseudocode: test/join.test.pseudo.md)
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fakeUser, jsonResponse, requestsOf, stubFetch } from './helpers';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, replace: vi.fn() }) }));
vi.mock('../app/login/context', () => ({
	useAuth: () => ({ user: fakeUser, logout: vi.fn(), isLoading: false }),
}));

import JoinPage from '../app/lobby/page';
import { LOBBY_SERVICE_URL } from '../app/lobby/host-lobby';

beforeEach(() => {
	vi.clearAllMocks();
});
afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

const codeField = () => screen.getByLabelText('Lobby code') as HTMLInputElement;
const joinButton = () => screen.getByRole('button', { name: 'Join Lobby' });

describe('US-9-2 typing a lobby code', () => {
	// A lobby code is always four characters, so a fifth never lands in the field.
	it('US-9-2 keeps only the first four characters typed into the lobby code field', async () => {
		render(<JoinPage />);
		await userEvent.type(codeField(), 'ABCDEF');
		expect(codeField().value).toBe('ABCD');
	});

	// Anything that is not a letter or a digit never reaches the field's value.
	it('US-9-2 drops a non-alphanumeric character typed into the lobby code field', async () => {
		render(<JoinPage />);
		await userEvent.type(codeField(), 'A1!2');
		expect(codeField().value).toBe('A12');
	});
});

describe('US-9-2 submitting a lobby code', () => {
	// The typed code becomes the endpoint's path parameter.
	it('US-9-2 calls GET /lobby/join/<code> with the typed code when Join Lobby is submitted', async () => {
		const fetchMock = stubFetch(() => jsonResponse({}, 200));
		render(<JoinPage />);
		await userEvent.type(codeField(), 'ABCD');
		await userEvent.click(joinButton());
		await waitFor(() => expect(requestsOf(fetchMock)[0]).toMatchObject({
			url: `${LOBBY_SERVICE_URL}/lobby/join/ABCD`,
			method: 'GET',
		}));
	});

	// A 200 means the lobby exists, so the player is sent straight to it.
	it('US-9-2 navigates to /lobby/<code> when the join request answers 200', async () => {
		stubFetch(() => jsonResponse({}, 200));
		render(<JoinPage />);
		await userEvent.type(codeField(), 'ABCD');
		await userEvent.click(joinButton());
		await waitFor(() => expect(push).toHaveBeenCalledWith('/lobby/ABCD'));
	});

	// A 404 means no lobby has that code; the player is told in red text, not sent anywhere.
	it('US-9-2 shows "Lobby not found, please try again" when the join request answers 404', async () => {
		stubFetch(() => jsonResponse({}, 404));
		render(<JoinPage />);
		await userEvent.type(codeField(), 'ABCD');
		await userEvent.click(joinButton());
		expect((await screen.findByRole('alert')).textContent).toBe('Lobby not found, please try again');
	});

	// Any other failure (a 500, or the request never reaching the server) gets the generic message.
	it('US-9-2 shows "Failed to communicate with server, please try again" when the join request fails for any other reason', async () => {
		stubFetch(() => jsonResponse({}, 500));
		render(<JoinPage />);
		await userEvent.type(codeField(), 'ABCD');
		await userEvent.click(joinButton());
		expect((await screen.findByRole('alert')).textContent).toBe('Failed to communicate with server, please try again');
	});
});
