import { pool } from './db';

// Draws were removed. This brings a database from before that up to date, and
// AuthService runs it every time it starts (src/start.ts), so existing
// databases, the deployed one included, are fixed without a manual step. It
// is safe to run again: once a database is fixed, it changes nothing.
// It lives here rather than in sql/schema.sql because seed-demo and the tests
// re-run schema.sql, and resetting records must never happen as a side effect.
export async function cleanUpDraws(): Promise<void> {
	// Old draw entries leave the chart.
	await pool.query('DELETE FROM match_history WHERE result = \'D\'');

	// The result check allows only W and L. It is rebuilt only while it still
	// allows 'D', since rebuilding it locks and rescans the table.
	const { rows } = await pool.query<{ definition: string }>(
		'SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE conname = \'match_history_result_check\'',
	);
	if (!rows[0] || rows[0].definition.includes('\'D\'')) {
		await pool.query('ALTER TABLE match_history DROP CONSTRAINT IF EXISTS match_history_result_check');
		await pool.query('ALTER TABLE match_history ADD CONSTRAINT match_history_result_check CHECK (result IN (\'W\', \'L\'))');
	}

	// Accounts from before games_lost existed (it started at 0), or with old
	// draws, have records that don't add up: their losses and draws can't be
	// told apart, so their record starts again, with their match history, so
	// the chart and the record agree. Ratings are left alone.
	await pool.query(`
		WITH reset AS (
			UPDATE users SET games_played = 0, games_won = 0, games_lost = 0
			WHERE COALESCE(games_played, 0) <> COALESCE(games_won, 0) + games_lost
			RETURNING id
		)
		DELETE FROM match_history WHERE user_id IN (SELECT id FROM reset)`);
}
