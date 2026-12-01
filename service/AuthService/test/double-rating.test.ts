// The same match is never rated twice (US-7 follow-up, from the PR #201 review).
// Before: POST /internal/match-results didn't check for a player listed twice,
// or for a gameId that was already rated, so a retried report (or endGame
// racing with itself) moved ratings twice, counted the match twice and added
// two chart points.
//
// A report listing a player twice
//  - A report listing the same userId twice should return 400
//  - That report should change no player's rating
// Reporting a gameId that was already rated
//  - A second report for the same gameId should return 200 (a retry isn't an error)
//  - The second report should list no players as changed
//  - After the second report, the winner's rating should be what the first report left
//  - After the second report, the winner should have 1 win, not 2
//  - After the second report, the winner's last-10 chart should have 1 point for that match
//  - Two reports for the same gameId sent at the same moment should rate the match once
//  - The same players in a different game (a new gameId) should still be rated
//  - The database should refuse a second match_history row for the same player and game
//
// Run against a test database (see docs/service/services.md, "Running the
// AuthService tests safely"): these tests sign up players and report matches.
import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { request } from './setup';
import { pool } from '../src/db';

// The key GameService and AuthService share; tests set their own.
const INTERNAL_KEY = 'test-internal-api-key';

beforeAll(() => {
	process.env.INTERNAL_API_KEY = INTERNAL_KEY;
});

interface Player { id: string; token: string }

async function signUp(): Promise<Player> {
	const res = await request.post('/signup').send({
		email: `double-${randomUUID()}@example.com`,
		password: 'correct-horse-battery-staple',
		name: 'Double Rated',
	});
	return { id: res.body.user.id, token: res.body.token };
}

async function profileOf(player: Player) {
	const res = await request.get('/me').set('Authorization', `Bearer ${player.token}`);
	return res.body.user;
}

// POST /internal/match-results the way GameService sends it.
function report(body: unknown) {
	return request.post('/internal/match-results').set('Authorization', `Bearer ${INTERNAL_KEY}`).send(body);
}

// A 1v1 that Team A (`winner`) wins, as GameService reports it.
function oneVsOne(gameId: string, winner: Player, loser: Player) {
	return { gameId, winner: 'a', players: [{ userId: winner.id, team: 'a' }, { userId: loser.id, team: 'b' }] };
}

// Two new players and a 1v1 between them, reported once. Two new players at 50
// means the winner ends the first report at 66.
async function ratedMatch() {
	const [winner, loser] = await Promise.all([signUp(), signUp()]);
	const match = oneVsOne(randomUUID(), winner, loser);
	await report(match);
	return { winner, loser, match };
}

describe('a report that lists a player twice', () => {
	it('returns 400 for a report listing the same userId twice', async () => {
		const [a, b] = await Promise.all([signUp(), signUp()]);
		const res = await report({ gameId: randomUUID(), winner: 'a', players: [{ userId: a.id, team: 'a' }, { userId: a.id, team: 'a' }, { userId: b.id, team: 'b' }] });

		expect(res.status).toBe(400);
	});

	it('changes no rating for a report listing a player twice', async () => {
		const [a, b] = await Promise.all([signUp(), signUp()]);
		await report({ gameId: randomUUID(), winner: 'a', players: [{ userId: a.id, team: 'a' }, { userId: a.id, team: 'b' }, { userId: b.id, team: 'b' }] });

		expect((await profileOf(a)).rating).toBe(50);
	});
});

describe('reporting a gameId that was already rated', () => {
	it('answers a second report for the same gameId with 200', async () => {
		const { match } = await ratedMatch();
		const res = await report(match);

		expect(res.status).toBe(200);
	});

	it('lists no players as changed for the second report', async () => {
		const { match } = await ratedMatch();
		const res = await report(match);

		expect(res.body.players).toEqual([]);
	});

	it('leaves the winner\'s rating where the first report put it', async () => {
		const { winner, match } = await ratedMatch();
		await report(match);

		expect((await profileOf(winner)).rating).toBe(66);
	});

	it('counts the match as one win, not two', async () => {
		const { winner, match } = await ratedMatch();
		await report(match);

		expect((await profileOf(winner)).wins).toBe(1);
	});

	it('shows one chart point for the match, not two', async () => {
		const { winner, match } = await ratedMatch();
		await report(match);

		expect((await profileOf(winner)).recentMatches.length).toBe(1);
	});

	it('rates the match once when two reports for it arrive at the same moment', async () => {
		const [winner, loser] = await Promise.all([signUp(), signUp()]);
		const match = oneVsOne(randomUUID(), winner, loser);
		await Promise.all([report(match), report(match)]);

		expect((await profileOf(winner)).rating).toBe(66);
	});

	it('still rates the same players in a different game', async () => {
		const { winner, loser } = await ratedMatch();
		await report(oneVsOne(randomUUID(), winner, loser));

		expect((await profileOf(winner)).wins).toBe(2);
	});

	it('refuses a second match_history row for the same player and game', async () => {
		const { winner, match } = await ratedMatch();
		const duplicate = pool.query(
			`INSERT INTO match_history (user_id, game_id, result, change, rating_after, team_size)
			 VALUES ($1, $2, 'W', 16, 66, 1)`,
			[winner.id, match.gameId],
		);

		await expect(duplicate).rejects.toThrow();
	});
});
