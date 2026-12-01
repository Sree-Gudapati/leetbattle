'use client';
import type { User } from '../login/controller';
import RankEmblem from '../_shared/rank-emblem';
import ShinyEmblem from '../_shared/shiny-emblem';
import { leagueFor } from '../_shared/leagues';
import { leagueProgress, metalColour } from '../profile/components/league';

// A new player's rating until AuthService sends one.
const STARTING_RATING = 50;

// Rank emblems: the Ladder's rank, where the placeholder card was. The shiny
// emblem stands on the page with the rating under it, then a bar from where
// the league starts to where the next one does, an emblem at each end.
export default function LadderRank({ user }: { user: User | null }) {
	const rating = user?.rating ?? STARTING_RATING;
	const fallback = leagueFor(rating);
	const league = user?.league ?? fallback.league;
	const min = user?.leagueMin ?? fallback.leagueMin;
	const next = user?.nextLeague === undefined ? fallback.nextLeague : user.nextLeague;
	const pct = leagueProgress(rating, min, next);
	const metal = metalColour(league);
	return (
		<section aria-label="Rank" className="relative flex flex-col items-center gap-4 pt-2">
			<ShinyEmblem league={league} size={200} testId="rank-tilt" />
			<span data-testid="rank-rating" className="font-mono text-[40px] leading-none font-extrabold tracking-[-0.02em]" style={{ color: metal }}>{rating}</span>
			<div className="flex w-full flex-col gap-2.5">
				<div role="progressbar" aria-label="Progress to the next league" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)} className="relative h-1.5 bg-raised">
					<div className="absolute inset-y-0 left-0" style={{ width: `${pct.toFixed(1)}%`, background: metal }} />
				</div>
				<div className="flex items-center justify-between">
					<span className="flex items-center gap-2">
						<RankEmblem league={league} size={48} decorative />
						<span data-testid="rank-from" className="font-mono text-sm font-bold text-muted">{min}</span>
					</span>
					<span className="flex items-center gap-2">
						<span data-testid="rank-to" className="font-mono text-sm font-bold text-muted">{next ? next.at : 'Top'}</span>
						{next && <span className="opacity-55"><RankEmblem league={next.name} size={48} decorative /></span>}
					</span>
				</div>
			</div>
		</section>
	);
}
