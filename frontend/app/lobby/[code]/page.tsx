'use client';

import { useParams } from 'next/navigation';
import RequireAuth from '../../login/protected';
import LobbyRoom from '../lobby-room';

// US-9-T-1: a hosted lobby lives at /lobby/<code>. Codes are uppercase
// everywhere, so /lobby/abcd is the ABCD lobby.
function LobbyForRoute() {
	const { code } = useParams<{ code: string }>();
	return <LobbyRoom code={code.toUpperCase()} />;
}

// The route is read inside the login gate, as the game page does: the gate
// renders nothing while prerendering, so useParams only runs in the browser.
export default function LobbyCodePage() {
	return (
		<RequireAuth>
			<LobbyForRoute />
		</RequireAuth>
	);
}
