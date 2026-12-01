// Numbers follow the app's main font, not the mono font (whose 0 has a dot).
// Pseudocode: test/profile-fit-test-pseudo.md, "Numbers follow the main font
// everywhere". Several of these only show mid-match or mid-countdown, so each
// is checked in its source: the line that draws the number has no font-mono.
import * as fs from 'fs';
import * as path from 'path';
import { describe, expect, it } from 'vitest';

const source = (file: string) => fs.readFileSync(path.resolve(__dirname, '../app', file), 'utf8');
// The source line holding `marker`.
const lineWith = (file: string, marker: string) => source(file).split('\n').find((line) => line.includes(marker)) ?? `missing: ${marker}`;

describe('numbers follow the main font', () => {
	it.each([
		['lobby/lobby-room.tsx', 'relative h-7 w-11 rounded-md', 'the team size buttons'],
		['lobby/lobby-room.tsx', '{teamSize}v{teamSize}</span>', 'the team size'],
		['lobby/lobby-room.tsx', '{seconds}</h1>', 'the start countdown'],
		['lobby/lobby-room.tsx', '{teamPlayers.length}/{teamSize}', 'the seat counts'],
		['game/[gameId]/page.tsx', 'function Clock(', 'the ban and pick clocks'],
		['game/components/result-screen.tsx', 'Q{i + 1}', 'the question numbers'],
		['ladder/page.tsx', 'data-testid="in-queue"', 'the IN QUEUE count'],
		['ladder/page.tsx', 'lb-lad-giant', 'the giant team size'],
		['ladder/page.tsx', 'text-[32px] leading-[34px]', 'the team size tile'],
		['ladder/page.tsx', 'flex h-11 items-center rounded-lg px-3 text-left', 'the team size menu'],
	])('in %s, draws %s without the mono font (%s)', (file, marker) => {
		expect(lineWith(file, marker)).not.toContain('font-mono');
	});

	// The lobby code keeps mono on purpose: the dotted 0 tells it apart from O.
	it('keeps the lobby code in mono', () => {
		expect(lineWith('lobby/lobby-room.tsx', 'Lobby code <span')).toContain('font-mono');
	});
});
