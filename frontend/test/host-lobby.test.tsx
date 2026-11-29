// US-9-T-1: Host a lobby and get a join code (pseudocode: test/host-lobby-pseudo.md)
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fakeUser, jsonResponse, requestsOf, stubFetch } from './helpers';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, replace: vi.fn() }) }));
vi.mock('../app/login/context', () => ({
	useAuth: () => ({ user: fakeUser, logout: vi.fn(), isLoading: false }),
}));

import HomeActions from '../app/_home/components/home-actions';

// LobbyService's default address (NEXT_PUBLIC_LOBBY_URL is unset in tests).
const LOBBY_URL = 'http://localhost:4003';
const TOKEN = 'test-login-token';

beforeEach(() => {
	vi.clearAllMocks();
	localStorage.setItem('authToken', TOKEN);
});
afterEach(() => {
	cleanup();
	localStorage.clear();
	vi.unstubAllGlobals();
});

const hostLobbyButton = () => screen.getByRole('button', { name: /^Host Lobby/ });
// Lets the click's request and whatever follows it finish.
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 50)));

describe('US-9-T-1 the home screen has a Host Lobby button', () => {
	// Hosting is its own action (it creates a lobby on the server), so it is a
	// new button next to the existing Lobby row rather than a repurposed link.
	it('US-9-T-1 shows a Host Lobby button, separate from the Lobby option', () => {
		render(<HomeActions />);
		expect(screen.getByRole('button', { name: /^Host Lobby/ })).toBeTruthy();
	});

	// Hosting goes with the ways to play, so it sits after Ladder, before Settings.
	it('US-9-T-1 lists Host Lobby after Ladder and before Settings', () => {
		render(<HomeActions />);
		const rows = screen.getAllByRole('listitem').map((row) => row.textContent?.match(/^(Practice|Lobby|Ladder|Host Lobby|Settings|Log out)/)?.[1]);
		expect(rows).toEqual(['Practice', 'Lobby', 'Ladder', 'Host Lobby', 'Settings', 'Log out']);
	});

	// The highlight (white text, the marker and its description) comes from
	// data-selected, so hovering Host Lobby has to select it like any other row.
	it('US-9-T-1 selects Host Lobby when it is hovered, like the other options', async () => {
		render(<HomeActions />);
		await userEvent.hover(hostLobbyButton());
		expect(hostLobbyButton().getAttribute('data-selected')).toBe('true');
	});

	// The arrow keys walk the rows in order, so Host Lobby is reachable from
	// the keyboard too. Practice starts selected: down, down reaches Ladder.
	it('US-9-T-1 selects Host Lobby on arrow down from Ladder', async () => {
		render(<HomeActions />);
		await userEvent.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}');
		expect(hostLobbyButton().getAttribute('data-selected')).toBe('true');
	});
});

describe('US-9-T-1 Host Lobby creates the lobby and opens it', () => {
	// The server reads who the host is from the login token, so the request
	// carries it in the Authorization header (never in the body).
	it('US-9-T-1 sends a POST to LobbyService with the login token when Host Lobby is clicked', async () => {
		const fetchMock = stubFetch(() => jsonResponse({ code: 'ABCD' }, 201));
		render(<HomeActions />);
		await userEvent.click(hostLobbyButton());
		await waitFor(() => expect(requestsOf(fetchMock)[0]).toMatchObject({
			url: `${LOBBY_URL}/lobby`,
			method: 'POST',
			headers: { Authorization: `Bearer ${TOKEN}` },
		}));
	});

	// The lobby lives at its own URL, so hosting ends on that lobby's page.
	it('US-9-T-1 sends the player to /lobby/<code> once the host request answers with a code', async () => {
		stubFetch(() => jsonResponse({ code: 'ABCD' }, 201));
		render(<HomeActions />);
		await userEvent.click(hostLobbyButton());
		await waitFor(() => expect(push).toHaveBeenCalledWith('/lobby/ABCD'));
	});

	// A failed request has no lobby to open, so the player is not moved.
	it('US-9-T-1 keeps the player on the home screen when the host request fails', async () => {
		stubFetch(() => jsonResponse({ error: 'internal-error' }, 500));
		render(<HomeActions />);
		await userEvent.click(hostLobbyButton());
		await settle();
		expect(push).not.toHaveBeenCalled();
	});

	// The player is told the lobby was not created instead of the click
	// silently doing nothing.
	it('US-9-T-1 shows an error on the home screen when the host request fails', async () => {
		stubFetch(() => jsonResponse({ error: 'internal-error' }, 500));
		render(<HomeActions />);
		await userEvent.click(hostLobbyButton());
		expect((await screen.findByRole('alert')).textContent).toMatch(/could not host/i);
	});

	// LobbyService refuses a player who is already in a lobby; the screen
	// says why rather than a generic failure.
	it('US-9-T-1 says the player is already in a lobby when hosting is refused as already-in-lobby', async () => {
		stubFetch(() => jsonResponse({ error: 'already-in-lobby' }, 409));
		render(<HomeActions />);
		await userEvent.click(hostLobbyButton());
		expect((await screen.findByRole('alert')).textContent).toMatch(/already in a lobby/i);
	});
});
