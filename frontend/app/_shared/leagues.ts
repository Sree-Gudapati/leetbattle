// Rank emblems: the 13 leagues, lowest first, and where each one starts. It
// mirrors AuthService's table (service/AuthService/src/utils/rating.ts). A
// player's own league always comes from AuthService; this table is for the
// leagues around it: the next one, the ones on the rank-update road, and the
// league a rating was in before a match.
export const LEAGUES: { name: string; from: number }[] = [
	{ name: 'Bronze I', from: 1 },
	{ name: 'Bronze II', from: 100 },
	{ name: 'Bronze III', from: 200 },
	{ name: 'Silver I', from: 300 },
	{ name: 'Silver II', from: 400 },
	{ name: 'Silver III', from: 500 },
	{ name: 'Gold I', from: 600 },
	{ name: 'Gold II', from: 700 },
	{ name: 'Gold III', from: 800 },
	{ name: 'Platinum I', from: 1000 },
	{ name: 'Platinum II', from: 1250 },
	{ name: 'Platinum III', from: 1500 },
	// The top league, above Platinum, with no divisions.
	{ name: 'Diamond', from: 2000 },
];

export type Tier = 'bronze' | 'silver' | 'gold' | 'platinum' | 'diamond';

export interface LeagueAt {
	league: string;
	leagueMin: number;
	nextLeague: { name: string; at: number } | null;
}

// A league's number, 0 (Bronze I) to 12 (Diamond); an unknown name counts as Bronze I.
export function leagueIndex(name: string): number {
	return Math.max(0, LEAGUES.findIndex((league) => league.name === name));
}

// The league a rating is in, where it starts, and the league after it (null in Diamond).
export function leagueFor(rating: number): LeagueAt {
	let index = 0;
	LEAGUES.forEach((league, i) => {
		if (rating >= league.from) index = i;
	});
	const next = LEAGUES[index + 1];
	return { league: LEAGUES[index].name, leagueMin: LEAGUES[index].from, nextLeague: next ? { name: next.name, at: next.from } : null };
}

// The tier ("gold") and division (1 to 3, 0 for Diamond) of a known league name.
export function tierOf(name: string): Tier {
	return LEAGUES[leagueIndex(name)].name.split(' ')[0].toLowerCase() as Tier;
}

export function divisionOf(name: string): number {
	const roman = LEAGUES[leagueIndex(name)].name.split(' ')[1];
	return roman ? roman.length : 0;
}
