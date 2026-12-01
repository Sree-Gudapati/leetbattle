// Upgrading an existing lobby_service database (US-9-T-1 follow-up).
// Hosting lobbies added lobby_members.lobby_code inside CREATE TABLE IF NOT
// EXISTS, which skips a table that already exists, so a database from before
// hosting never got the column and creating a lobby failed.
//
// A lobby_members table from before hosting
//  - Running the schema should add the lobby_code column
//  - The added lobby_code column should not allow empty values, as in a new database
//  - Seats saved before hosting (which belong to no lobby) should be removed
//  - Running the schema again should keep seats that have a lobby code
//
// Each test builds the old table in its own Postgres schema (namespace) and
// runs sql/schema.sql there, so the real lobby_members table, which the other
// test files use at the same time, is never touched.
import * as fs from 'fs';
import * as path from 'path';
import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { pool } from '../src/db';

const SCHEMA_SQL = fs.readFileSync(path.resolve(__dirname, '../sql/schema.sql'), 'utf8');

// lobby_members as it was before hosting: no lobby_code.
const OLD_TABLE = `CREATE TABLE lobby_members (
	user_id TEXT PRIMARY KEY,
	display_name VARCHAR(24) NOT NULL,
	team CHAR(1) CHECK (team IN ('a', 'b')),
	joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
)`;

let client: PoolClient;
let namespace: string;

// Runs sql/schema.sql on this test's client, one statement at a time, skipping
// comments and psql meta-commands (as test/db.ts does).
async function applySchema() {
	let statement = '';
	for (const raw of SCHEMA_SQL.split(/\r?\n/)) {
		const line = raw.trim();
		if (line.startsWith('--') || line.startsWith('\\')) continue;
		statement += ` ${line}\n`;
		if (line.endsWith(';')) {
			await client.query(statement);
			statement = '';
		}
	}
}

async function column() {
	const { rows } = await client.query<{ is_nullable: string }>(
		`SELECT is_nullable FROM information_schema.columns
		 WHERE table_schema = $1 AND table_name = 'lobby_members' AND column_name = 'lobby_code'`,
		[namespace],
	);
	return rows[0];
}

async function seatCount() {
	const { rows } = await client.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM lobby_members');
	return Number(rows[0].count);
}

beforeEach(async () => {
	client = await pool.connect();
	namespace = `upgrade_${randomUUID().replace(/-/g, '')}`;
	await client.query(`CREATE SCHEMA ${namespace}`);
	await client.query(`SET search_path TO ${namespace}`);
	await client.query(OLD_TABLE);
});

afterEach(async () => {
	await client.query(`DROP SCHEMA ${namespace} CASCADE`);
	await client.query('RESET search_path');
	client.release();
});

describe('upgrading a lobby_members table from before hosting', () => {
	it('adds the lobby_code column', async () => {
		await applySchema();

		expect(await column()).toBeDefined();
	});

	it('makes lobby_code required, as in a new database', async () => {
		await applySchema();

		expect((await column())?.is_nullable).toBe('NO');
	});

	it('removes seats saved before hosting, which belong to no lobby', async () => {
		await client.query('INSERT INTO lobby_members (user_id, display_name) VALUES (\'old-seat\', \'Ada\')');
		await applySchema();

		expect(await seatCount()).toBe(0);
	});

	it('keeps seats that have a lobby code when the schema runs again', async () => {
		await applySchema();
		await client.query('INSERT INTO lobby_members (user_id, lobby_code, display_name) VALUES (\'new-seat\', \'ABCD\', \'Ada\')');
		await applySchema();

		expect(await seatCount()).toBe(1);
	});
});
