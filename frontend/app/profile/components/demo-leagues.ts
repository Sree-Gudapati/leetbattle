import type { NextLeague } from '../../login/controller';

// DEV ONLY: used by the profile's demo panel (demo-panel.tsx), nowhere else,
// so a pretend win or loss can show the league it would land in without asking
// AuthService. Real profiles always take their league from AuthService. The
// table itself is the shared mirror of AuthService's (app/_shared/leagues.ts).
import { leagueFor } from '../../_shared/leagues';

export interface DemoLeague {
	league: string;
	leagueMin: number;
	nextLeague: NextLeague | null;
}

// The league a rating is in, where it starts, and the league above (null in Diamond).
export function demoLeagueFor(rating: number): DemoLeague {
	return leagueFor(rating);
}
