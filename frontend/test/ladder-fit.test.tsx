// US-10-T-11 follow-up: the Ladder went past the bottom of a short window,
// worst while queued (the IN QUEUE count opens). Pseudocode:
// test/profile-fit-test-pseudo.md, "The Ladder fits one screen too".
// Sizes are read from app/globals.css, since jsdom has no layout. The auth
// context is mocked; nothing here reaches a backend service.
import * as fs from 'fs';
import * as path from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { fakeUser } from './helpers';
import LadderRank from '../app/ladder/rank';
import RankEmblem from '../app/_shared/rank-emblem';
import RankUpdate from '../app/game/components/rank-update';

const css = fs.readFileSync(path.resolve(__dirname, '../app/globals.css'), 'utf8');
const rule = (selector: string) => css.match(new RegExp(`(^|\\n)${selector.replace('.', '\\.')} \\{([^}]*)\\}`))?.[2] ?? '';
const ladderPage = fs.readFileSync(path.resolve(__dirname, '../app/ladder/page.tsx'), 'utf8');

const user = { ...fakeUser, rating: 50, league: 'Bronze I', leagueMin: 1, nextLeague: { name: 'Bronze II', at: 100 } };

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
});

describe('the Ladder fits one screen', () => {
	it('gives the emblem the lb-lad-emblem class', () => {
		render(<LadderRank user={user} />);
		expect(screen.getByRole('img', { name: 'Bronze I' }).getAttribute('class')).toContain('lb-lad-emblem');
	});

	it('sizes the emblem with the window\'s height', () => {
		expect(rule('.lb-lad-emblem')).toMatch(/width: clamp\([^)]*vh/);
	});

	// It looked small in its space, so it grows to 240px on tall windows.
	it('lets the emblem grow to 240px', () => {
		expect(rule('.lb-lad-emblem')).toMatch(/width: clamp\(.*, 240px\);/);
	});

	// Bronze to Gold have no wings or crown, so the Ladder crops their empty sides.
	it('crops the Ladder emblem close to its parts', () => {
		render(<LadderRank user={user} />);
		expect(screen.getByRole('img', { name: 'Bronze I' }).getAttribute('viewBox')).not.toBe('0 0 240 240');
	});

	it('keeps the full width for an emblem with wings', () => {
		render(<RankEmblem league="Platinum I" size={120} tight />);
		expect(screen.getByRole('img', { name: 'Platinum I' }).getAttribute('viewBox')?.split(' ')[2]).toBe('240');
	});

	it('spaces the rank area 12px apart', () => {
		render(<LadderRank user={user} />);
		expect(screen.getByRole('region', { name: 'Rank' }).className).toContain('gap-3');
	});

	// The mono font's 0 has a dot in it; the numbers follow the main font.
	it.each(['rank-rating', 'rank-from', 'rank-to'])('sets %s in the main font', (testId) => {
		render(<LadderRank user={user} />);
		expect(screen.getByTestId(testId).className).not.toContain('font-mono');
	});

	it('sets the rank update\'s rating in the main font', () => {
		render(<RankUpdate before={688} after={712} won onContinue={vi.fn()} />);
		expect(screen.getByTestId('rank-shown').parentElement?.className).not.toContain('font-mono');
	});

	// Even-width digits leave gaps around a 1; the numbers keep the main font's natural spacing.
	it('keeps natural digit spacing in the rank update\'s rating', () => {
		render(<RankUpdate before={688} after={712} won onContinue={vi.fn()} />);
		expect(screen.getByTestId('rank-shown').parentElement?.className).not.toContain('tabular-nums');
	});

	it('makes the emblems at the bar\'s ends 36px', () => {
		render(<LadderRank user={user} />);
		expect(screen.getByTestId('rank-from').parentElement?.querySelector('svg')?.getAttribute('width')).toBe('36');
	});

	it('shows the next league\'s emblem at 80%', () => {
		render(<LadderRank user={user} />);
		expect(screen.getByTestId('rank-to').parentElement?.querySelector('svg')?.parentElement?.className).toContain('opacity-80');
	});

	it('gives the page the lb-lad-main class', () => {
		expect(ladderPage).toContain('lb-lad-main');
	});

	it('shrinks the page\'s top and bottom space on short windows', () => {
		expect(rule('.lb-lad-main')).toMatch(/padding-block: clamp\([^)]*vh/);
	});

	it('shrinks the space between sections on short windows', () => {
		expect(rule('.lb-lad-main')).toMatch(/gap: clamp\([^)]*vh/);
	});
});
