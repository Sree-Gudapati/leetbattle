'use client';

import Link from 'next/link';
import RequireAuth from '../login/protected';
import HomeTopBar from '../_home/components/topbar';

// US-9-T-1: lobbies live at /lobby/<code> now, so this page holds no lobby
// and opens no socket. It points the player at Host Lobby on the home screen.
export default function LobbyPage() {
	return (
		<RequireAuth>
			<div className="flex min-h-screen flex-col bg-page font-sans text-ink">
				<HomeTopBar />
				<main className="flex flex-1 flex-col items-center justify-center gap-4 px-5 text-center">
					<h1 className="text-[44px] font-extrabold leading-[1.05] tracking-[-0.04em]">Lobby</h1>
					<p className="text-muted">Host a lobby from the home screen and share its code with your friends.</p>
					<Link href="/" className="lb-press rounded-lg border border-line px-4 py-2 text-sm font-semibold hover:bg-raised">Back to home</Link>
				</main>
			</div>
		</RequireAuth>
	);
}
