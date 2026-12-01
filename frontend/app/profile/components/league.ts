import type { CSSProperties } from 'react';
import type { NextLeague } from '../../login/controller';

import { LEAGUES, leagueIndex } from '../../_shared/leagues';

const METALS = ['bronze', 'silver', 'gold', 'platinum', 'diamond'];

// Where a league sits, 0 (Bronze I) to 12 (Diamond, the top league since rank
// emblems); unknown names count as Bronze I.
export function leaguePlace(league: string): number {
	return leagueIndex(league);
}

// The CSS colour of a league's metal.
export function metalColour(league: string): string {
	const metal = league.split(' ')[0].toLowerCase();
	return `var(--lb-metal-${METALS.includes(metal) ? metal : 'bronze'})`;
}

// The card's metal colour and how much it shines: Bronze I is nearly matte
// (0) and Diamond is full foil (1). Set as CSS variables on the page.
export function leagueLook(league: string): CSSProperties {
	return {
		'--lb-pc-metal': metalColour(league),
		'--lb-pc-shine': (leaguePlace(league) / (LEAGUES.length - 1)).toFixed(3),
	} as CSSProperties;
}

// How far the rating is from the league's lowest rating to the next league,
// 0 to 100. With no next league (Diamond) the bar is full.
export function leagueProgress(rating: number, leagueMin: number, next: NextLeague | null): number {
	if (!next) return 100;
	const span = Math.max(1, next.at - leagueMin);
	return Math.min(100, Math.max(0, ((rating - leagueMin) / span) * 100));
}
