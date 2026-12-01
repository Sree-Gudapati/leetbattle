// US-9-2: GET /lobby/join/<code> checks whether a lobby exists, so the
// frontend's join screen can tell a wrong code from a dead lobby before it
// ever opens a socket (pseudocode: test/join.test.pseudo.md).
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { hostLobbyCode, startTestService } from './helpers';

let lobbyService: Awaited<ReturnType<typeof startTestService>>['service'];
let baseUrl = '';

beforeEach(async () => {
	({ service: lobbyService, baseUrl } = await startTestService());
});

afterEach(async () => {
	await lobbyService.close();
});

describe('US-9-2 GET /lobby/join/<code> validates a lobby code', () => {
	// A code with a character outside the lobby code alphabet can never belong
	// to a lobby, so the request is refused before any lookup happens.
	it('US-9-2 answers a malformed code with 400', async () => {
		const response = await fetch(`${baseUrl}/lobby/join/AB-D`);
		expect(response.status).toBe(400);
	});

	// A code an open lobby was actually given resolves.
	it('US-9-2 answers an existing lobby\'s code with 200', async () => {
		const code = await hostLobbyCode(baseUrl, 'join-existing-host');
		const response = await fetch(`${baseUrl}/lobby/join/${code}`);
		expect(response.status).toBe(200);
	});

	// Well-formed, but nothing has drawn this code.
	it('US-9-2 answers a code no lobby holds with 404', async () => {
		const response = await fetch(`${baseUrl}/lobby/join/ZZZZ`);
		expect(response.status).toBe(404);
	});
});
