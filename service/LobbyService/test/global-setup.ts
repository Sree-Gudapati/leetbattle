// Runs once, before any test file starts (vitest.config.mts globalSetup), the
// same way GameService does. CI starts with an empty database, so this creates
// lobby_members before the Postgres store tests in host-lobby.test.ts use it.
import * as db from './db';

export async function setup(): Promise<void> {
	await db.reset();
	// Only this process's pool; each test file opens its own.
	await db.shutdown();
}
