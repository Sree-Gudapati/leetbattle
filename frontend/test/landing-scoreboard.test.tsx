// The landing page's tagline and the demo's scoreboard use the app's main
// font, like the wordmark, not the mono font. Pseudocode:
// test/profile-fit-test-pseudo.md, "Landing: the tagline and the demo's
// scoreboard use the main font". Pure rendering and source reading, no services.
import * as fs from 'fs';
import * as path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import MatchDemo from '../app/_landing/match-demo';

afterEach(cleanup);

const landingPage = fs.readFileSync(path.resolve(__dirname, '../app/_landing/landing-page.tsx'), 'utf8');

describe('the landing text uses the main font', () => {
	it('sets the tagline in the main font', () => {
		// The <p> around the tagline (data-testid="tagline").
		const tagline = landingPage.slice(landingPage.lastIndexOf('<p ', landingPage.indexOf('data-testid="tagline"')), landingPage.indexOf('data-testid="tagline"'));
		expect(tagline).not.toContain('font-mono');
	});

	it('sets the demo\'s scoreboard in the main font', () => {
		render(<MatchDemo />);
		expect(screen.getByLabelText('Match clock').parentElement?.className).not.toContain('font-mono');
	});

	// Team 1's score line had a fixed height and team 2's didn't, so TEAM 2 sat higher.
	it('puts both scores on lines of the same height', () => {
		render(<MatchDemo />);
		expect(screen.getByTestId('demo-score-2').className).toContain('h-8');
	});
});
