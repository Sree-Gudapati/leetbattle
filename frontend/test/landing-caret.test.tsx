// The landing page has two blinking cursors: the pen tip after the wordmark
// (lb-hero-tip) and the tagline's (lb-typed). They blinked out of step because
// they started at different times. Pseudocode: test/profile-fit-test-pseudo.md,
// "Landing: the two cursors blink together". Read from app/globals.css.
import * as fs from 'fs';
import * as path from 'path';
import { describe, expect, it } from 'vitest';

const css = fs.readFileSync(path.resolve(__dirname, '../app/globals.css'), 'utf8');

// The blink length and start (after --lb-intro-delay) of a caret animation, in seconds.
function blink(name: string): { length: number; start: number } {
	// "infinite" may come before or after the start time.
	const found = css.match(new RegExp(`${name} ([\\d.]+)s [^;,]*?calc\\(var\\(--lb-intro-delay\\) \\+ ([\\d.]+)s\\)`));
	return { length: Number(found?.[1]), start: Number(found?.[2]) };
}

describe('the landing cursors blink together', () => {
	it('starts the tagline\'s blink a whole number of blinks after the wordmark\'s', () => {
		const tip = blink('lb-caret');
		const tagline = blink('lb-type-caret');
		const blinksApart = (tagline.start - tip.start) / tip.length;
		expect({ sameLength: tagline.length === tip.length, whole: Math.abs(blinksApart - Math.round(blinksApart)) < 1e-9 }).toEqual({ sameLength: true, whole: true });
	});
});
