// US-9-T-1: hosting a lobby. LobbyService draws the code and reads who the
// host is from the login token, so the request has no body.
import { getToken } from '../login/controller';

export const LOBBY_SERVICE_URL = process.env.NEXT_PUBLIC_LOBBY_URL ?? 'http://localhost:4003';

// Resolves with the new lobby's code; rejects when LobbyService refuses.
export async function hostLobby(): Promise<string> {
	const response = await fetch(`${LOBBY_SERVICE_URL}/lobby`, {
		method: 'POST',
		headers: { Authorization: `Bearer ${getToken()}` },
	});
	const body = await response.json() as { code: string; error?: string };
	// The error's message is LobbyService's refusal code, e.g. already-in-lobby.
	if (!response.ok) throw new Error(body.error ?? 'host-failed');
	return body.code;
}
