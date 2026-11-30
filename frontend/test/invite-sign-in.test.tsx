// US-7-T-3: Ladder parties: opening an invite link while signed out
// Acceptance criteria covered:
//   5. A player who is not signed in and opens the invite link is asked to sign
//      in first, then sees the prompt (they come back to the invite link).
//   6. A new user who opens the invite link can create an account, then sees
//      the prompt (they come back to the invite link).
// Also (requirements): only same-site paths are followed after signing in, so
// a crafted link can't send the player to another site.
// Auth and navigation are mocked, so nothing here talks to AuthService.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const authMocks = vi.hoisted(() => ({
	push: vi.fn(),
	replace: vi.fn(),
	login: vi.fn(),
	signup: vi.fn(),
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: authMocks.push, replace: authMocks.replace }) }));
vi.mock('../app/login/context', () => ({
	useAuth: () => ({ login: authMocks.login, signup: authMocks.signup, user: null, isLoading: false }),
}));

import RequireAuth from '../app/login/protected';
import LoginPage from '../app/login/page';

const INVITE = '/ladder?party=abc';

async function fillLogin() {
	await userEvent.type(screen.getByLabelText('Email'), 'ada@example.com');
	await userEvent.type(screen.getByLabelText('Password'), 'long-enough-pw');
}

beforeEach(() => {
	vi.clearAllMocks();
	authMocks.login.mockResolvedValue(undefined);
	authMocks.signup.mockResolvedValue(undefined);
});

afterEach(() => {
	cleanup();
	window.history.replaceState({}, '', '/');
});

describe('US-7-T-3 signed out on an invite link (criterion 5)', () => {
	it('US-7-T-3 sends a signed-out player to log in with the invite link to come back to', () => {
		window.history.replaceState({}, '', INVITE);
		render(<RequireAuth><p>Ladder</p></RequireAuth>);

		expect(authMocks.replace).toHaveBeenCalledWith(`/login?next=${encodeURIComponent(INVITE)}`);
	});

	it('US-7-T-3 still sends a signed-out player on the home page to plain /login', () => {
		window.history.replaceState({}, '', '/');
		render(<RequireAuth><p>Home</p></RequireAuth>);

		expect(authMocks.replace).toHaveBeenCalledWith('/login');
	});

	it('US-7-T-3 takes the player back to the invite link after logging in', async () => {
		window.history.replaceState({}, '', `/login?next=${encodeURIComponent(INVITE)}`);
		render(<LoginPage />);
		await fillLogin();
		await userEvent.click(screen.getByRole('button', { name: 'Log in' }));

		await waitFor(() => expect(authMocks.push).toHaveBeenCalledWith(INVITE));
	});

	it('US-7-T-3 ignores a next address on another site and goes home after logging in', async () => {
		window.history.replaceState({}, '', `/login?next=${encodeURIComponent('//evil.example/ladder')}`);
		render(<LoginPage />);
		await fillLogin();
		await userEvent.click(screen.getByRole('button', { name: 'Log in' }));

		await waitFor(() => expect(authMocks.push).toHaveBeenCalledWith('/'));
	});
});

describe('US-7-T-3 new account from an invite link (criterion 6)', () => {
	it('US-7-T-3 takes a new player back to the invite link after signing up', async () => {
		window.history.replaceState({}, '', `/login?next=${encodeURIComponent(INVITE)}`);
		render(<LoginPage />);
		await userEvent.click(screen.getByRole('tab', { name: 'Sign up' }));
		await userEvent.type(screen.getByLabelText('Name'), 'Ada');
		await fillLogin();
		await userEvent.click(screen.getByRole('button', { name: 'Sign up' }));

		await waitFor(() => expect(authMocks.push).toHaveBeenCalledWith(INVITE));
	});
});
