import { cleanUpDraws } from './no-draws';

// Brings the database up to date, then starts listening. A failed cleanup is
// logged and doesn't stop AuthService from starting.
export async function start(listen: () => void | Promise<void>): Promise<void> {
	try {
		await cleanUpDraws();
	} catch (err) {
		console.error('[auth-service] could not clean up old draws', err);
	}
	await listen();
}
