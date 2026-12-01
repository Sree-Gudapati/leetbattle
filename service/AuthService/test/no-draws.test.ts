// Draws were removed (US-7 follow-up, from the PR #201 review).
// Before: draws were worked out as games_played - games_won - games_lost, and
// games_lost was a new column that started at 0 for every existing account, so
// an old account's losses showed as draws (10 played and 4 won read as 6 draws).
// Draws no longer exist (level scores at time go to the team that got there
// first; a 0-0 is a no contest that isn't rated), and accounts whose numbers
// don't add up have their match record reset. Ratings are left alone.
//
// The profile
//  - GET /me should not send a draws count
// Updating an existing database (re-running sql/schema.sql)
//  - An old account whose played count doesn't equal wins + losses should have its record reset to 0
//  - That account should keep its rating
//  - An account whose record adds up should keep its wins and losses
//  - Running the schema again after the reset should change nothing
//  - Old draw entries ('D') should be removed from match history
//  - The database should refuse a new draw entry
// The local demo player (npm run seed:demo)
//  - Its games played should equal its wins plus losses, so the schema never resets it
//  - Its 10 scripted matches should have no draw
//
// Run against a test database (see docs/service/services.md, "Running the
// AuthService tests safely").
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { request } from './setup';
import { pool } from '../src/db';
import { applySchema } from './db';
import { DEMO, demoMatches } from '../src/demo';

interface Player { id: string; token: string }

async function signUp(): Promise<Player> {
	const res = await request.post('/signup').send({
		email: `no-draws-${randomUUID()}@example.com`,
		password: 'correct-horse-battery-staple',
		name: 'No Draws',
	});
	return { id: res.body.user.id, token: res.body.token };
}

async function profileOf(player: Player) {
	const res = await request.get('/me').set('Authorization', `Bearer ${player.token}`);
	return res.body.user;
}

// Sets a player's counters (and rating) directly, as an account from before
// the change would have them.
async function setRecord(player: Player, record: { played: number; won: number; lost: number; rating?: number }) {
	await pool.query(
		'UPDATE users SET games_played = $2, games_won = $3, games_lost = $4, rating = COALESCE($5, rating) WHERE id = $1',
		[player.id, record.played, record.won, record.lost, record.rating ?? null],
	);
}

// The ticket's example: 10 played and 4 won from before games_lost existed.
async function oldAccount(): Promise<Player> {
	const player = await signUp();
	await setRecord(player, { played: 10, won: 4, lost: 0, rating: 300 });
	return player;
}

// A match_history entry written directly (as an older AuthService would have).
function historyRow(player: Player, result: string) {
	return pool.query(
		`INSERT INTO match_history (user_id, game_id, result, change, rating_after, team_size)
		 VALUES ($1, $2, $3, 0, 50, 1)`,
		[player.id, randomUUID(), result],
	);
}

describe('the profile has no draws', () => {
	it('does not send a draws count in GET /me', async () => {
		expect((await profileOf(await signUp())).draws).toBeUndefined();
	});
});

describe('updating an existing database', () => {
	it('resets the wins of an old account whose record doesn\'t add up', async () => {
		const player = await oldAccount();
		await applySchema();

		expect((await profileOf(player)).wins).toBe(0);
	});

	it('resets the losses of an old account whose record doesn\'t add up', async () => {
		const player = await oldAccount();
		await pool.query('UPDATE users SET games_lost = 1 WHERE id = $1', [player.id]);
		await applySchema();

		expect((await profileOf(player)).losses).toBe(0);
	});

	it('resets the games played of an old account whose record doesn\'t add up', async () => {
		const player = await oldAccount();
		await applySchema();
		const { rows } = await pool.query<{ games_played: number }>('SELECT games_played FROM users WHERE id = $1', [player.id]);

		expect(rows[0].games_played).toBe(0);
	});

	it('keeps the rating of an account whose record is reset', async () => {
		const player = await oldAccount();
		await applySchema();

		expect((await profileOf(player)).rating).toBe(300);
	});

	it('keeps the wins and losses of an account whose record adds up', async () => {
		const player = await signUp();
		await setRecord(player, { played: 5, won: 2, lost: 3 });
		await applySchema();
		const profile = await profileOf(player);

		expect({ wins: profile.wins, losses: profile.losses }).toEqual({ wins: 2, losses: 3 });
	});

	it('changes nothing when the schema is run again after the reset', async () => {
		const player = await oldAccount();
		await applySchema();
		await setRecord(player, { played: 1, won: 1, lost: 0 });
		await applySchema();

		expect((await profileOf(player)).wins).toBe(1);
	});

	it('removes old draw entries from match history', async () => {
		const player = await signUp();
		await pool.query('ALTER TABLE match_history DROP CONSTRAINT IF EXISTS match_history_result_check');
		await historyRow(player, 'D');
		await applySchema();

		expect((await profileOf(player)).recentMatches.length).toBe(0);
	});

	it('refuses a new draw entry in match history', async () => {
		const player = await signUp();

		await expect(historyRow(player, 'D')).rejects.toThrow();
	});
});

describe('the local demo player has no draws', () => {
	it('has a record that adds up, so updating the schema never resets it', () => {
		expect(DEMO.gamesPlayed).toBe(DEMO.gamesWon + DEMO.gamesLost);
	});

	it('has no draw among its scripted matches', () => {
		expect(demoMatches(new Date()).map((match) => match.result as string)).not.toContain('D');
	});
});
