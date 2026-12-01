// US-10-T-11 follow-up: the profile is fixed to one screen on desktop, and
// the rank emblems made it scroll. Pseudocode: test/profile-fit-test-pseudo.md.
// Sizes are read from app/globals.css (as the motion-rule tests do), since
// jsdom has no layout. Nothing here reaches a backend service.
import * as fs from 'fs';
import * as path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import PlayerCard from '../app/profile/components/player-card';
import LeagueRow from '../app/profile/components/league-row';
import RankEmblem from '../app/_shared/rank-emblem';

const css = fs.readFileSync(path.resolve(__dirname, '../app/globals.css'), 'utf8');
// The declarations of one CSS rule, found by its selector.
const rule = (selector: string) => css.match(new RegExp(`(^|\\n)${selector.replace('.', '\\.')} \\{([^}]*)\\}`))?.[2] ?? '';

const profile = {
	id: 'u1', name: 'Ada', icon: 'katana', description: '', picture: null,
	rating: 145, league: 'Bronze II', leagueMin: 100, nextLeague: { name: 'Bronze III', at: 200 },
	wins: 6, losses: 0, createdAt: '2026-01-01T00:00:00Z',
};

afterEach(cleanup);

describe('the card\'s emblem fits', () => {
	it('carries the lb-pc-card-emblem class', () => {
		render(<PlayerCard profile={profile} />);
		expect(within(screen.getByRole('article', { name: 'Player card' })).getByRole('img', { name: 'Bronze II' }).getAttribute('class')).toContain('lb-pc-card-emblem');
	});

	it('sizes with the window\'s height', () => {
		expect(rule('.lb-pc-card-emblem')).toMatch(/width: clamp\([^)]*vh/);
	});

	it('sits in the middle of the card', () => {
		expect(rule('.lb-pc-card-emblem')).toContain('margin-inline: auto');
	});
});

// The card's content is what overflows a short window, so the page's space
// and the avatar give way there; tall windows keep the sizes they had.
describe('short windows', () => {
	it('works the page\'s top and bottom space out from the window\'s height', () => {
		expect(css).toContain('--lb-pc-pad-y: clamp(24px, calc(16vh - 70px), 120px);');
	});

	it('shrinks the avatar with the window\'s height', () => {
		expect(rule('.lb-pc-avatar')).toContain('calc(30vh - 70px)');
	});
});

describe('the league row\'s emblems fit', () => {
	it('gives the big emblem the lb-pc-league-emblem class', () => {
		render(<LeagueRow profile={profile} />);
		expect(document.querySelector('.lb-pc-league-emblem')).not.toBeNull();
	});

	it('sizes the big emblem with the window\'s height', () => {
		expect(rule('.lb-pc-league-emblem')).toMatch(/width: clamp\([^)]*vh/);
	});

	// 30px hid the division chevrons.
	it('makes the emblems at the bar\'s ends 36px', () => {
		render(<LeagueRow profile={profile} />);
		expect(screen.getByTestId('league-from').querySelector('svg')?.getAttribute('width')).toBe('36');
	});

	// 55% made the next league's emblem hard to see.
	it('shows the next league\'s emblem at 80%', () => {
		render(<LeagueRow profile={profile} />);
		expect(screen.getByTestId('league-to').querySelector('svg')?.parentElement?.className).toContain('opacity-80');
	});
});

describe('small emblems keep their division readable', () => {
	it('draws bold chevrons under 64px', () => {
		render(<RankEmblem league="Bronze II" size={36} />);
		expect(screen.getByRole('img', { name: 'Bronze II' }).getAttribute('data-compact')).toBe('true');
	});

	it('draws the normal chevrons at 64px or more', () => {
		render(<RankEmblem league="Bronze II" size={64} />);
		expect(screen.getByRole('img', { name: 'Bronze II' }).getAttribute('data-compact')).toBe('false');
	});
});
