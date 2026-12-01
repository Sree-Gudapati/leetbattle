'use client';

import { useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import RequireAuth from '../login/protected';
import HomeTopBar from '../_home/components/topbar';
import { LOBBY_SERVICE_URL } from '../lobby/host-lobby';

const BUTTON = 'lb-press inline-flex items-center justify-center font-semibold disabled:cursor-not-allowed';
const FILLED = 'lb-press-lift disabled:opacity-40';

// US-9-T-2: checks a typed code against LobbyService before sending the
// player anywhere, so a wrong code never opens a socket just to be refused.
function JoinContent() {
	const router = useRouter();
	const [code, setCode] = useState('');
	const [error, setError] = useState<string | null>(null);
	const [submitting, setSubmitting] = useState(false);

	// Only letters and digits reach the field, and never more than four of them.
	function handleChange(event: ChangeEvent<HTMLInputElement>) {
		setCode(event.target.value.replace(/[^a-zA-Z0-9]/g, '').slice(0, 4));
	}

	async function handleSubmit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setError(null);
		setSubmitting(true);
		try {
			const response = await fetch(`${LOBBY_SERVICE_URL}/lobby/join/${code}`);
			if (response.ok) {
				router.push(`/lobby/${code}`);
				return;
			}
			setError(response.status === 404 ? 'Lobby not found, please try again' : 'Failed to communicate with server, please try again');
		} catch {
			setError('Failed to communicate with server, please try again');
		} finally {
			setSubmitting(false);
		}
	}

	return (
		<div className="flex min-h-screen flex-col bg-page font-sans text-ink">
			<HomeTopBar />
			<main className="flex flex-1 flex-col items-center justify-center gap-4 px-5 text-center">
				<h1 className="text-[44px] font-extrabold leading-[1.05] tracking-[-0.04em]">Join a lobby</h1>
				<form onSubmit={handleSubmit} className="flex flex-col items-center gap-3">
					<label htmlFor="join-lobby-code" className="text-sm text-muted">Lobby code</label>
					<input
						id="join-lobby-code"
						value={code}
						onChange={handleChange}
						maxLength={4}
						autoComplete="off"
						className="h-12 w-40 rounded-lg border border-line bg-page text-center font-mono text-lg uppercase tracking-[0.3em] outline-none focus:border-primary"
					/>
					{error && <div role="alert" className="max-w-xs text-sm text-danger">{error}</div>}
					<button
						type="submit"
						disabled={submitting || code.length !== 4}
						className={`${BUTTON} ${FILLED} h-11 w-40 rounded-xl bg-primary text-sm text-on-primary`}
					>
						Join Lobby
					</button>
				</form>
			</main>
		</div>
	);
}

export default function JoinPage() {
	return (
		<RequireAuth>
			<JoinContent />
		</RequireAuth>
	);
}
