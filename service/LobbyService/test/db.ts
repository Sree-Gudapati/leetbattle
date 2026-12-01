// Applies LobbyService's schema to the lobby_service database before the
// tests run, as GameService's test/db.ts does. schema.sql only creates what
// is missing (CREATE ... IF NOT EXISTS), so it never drops or clears data.
import * as fs from 'fs';
import * as path from 'path';

import { pool, shutdown } from '../src/db';

// Runs a .sql file one statement at a time, skipping comments and psql
// meta-commands such as `\c lobby_service`.
const run = async (file: string) => {
	const content = fs.readFileSync(file, 'utf8');
	const lines = content.split(/\r?\n/);
	let statement = '';
	for (let line of lines) {
		line = line.trim();
		if (!line.startsWith('--') && !line.startsWith('\\')) {
			statement += ' ' + line + '\n';
			if (line.endsWith(';')) {
				await pool.query(statement);
				statement = '';
			}
		}
	}
};

const reset = async () => {
	await run(path.resolve(__dirname, '../sql/schema.sql'));
};

export { reset, shutdown };
