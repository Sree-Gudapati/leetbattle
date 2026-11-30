// Ratings never changed in a default local setup (found in the PR #201 review):
// GameService sent `Bearer ` with no key, AuthService refused it with 401, and
// GameService only logged that. These tests cover the follow-up:
//  - INTERNAL_API_KEY is in .env.example, with a note to set the same long
//    random value for AuthService and GameService
//  - the setup docs (service/README.md) mention it
//  - GameService warns clearly at startup when the key is missing
//
// warnIfNoInternalKey is what src/index.ts calls at startup. It is called on
// its own here, with a stand-in env and warn function: no server is started
// and nothing is sent to AuthService.
import * as fs from 'fs';
import * as path from 'path';
import { describe, expect, it, vi } from 'vitest';
import { warnIfNoInternalKey } from '../src/config';

const REPO = path.resolve(__dirname, '../../..');
const envExample = fs.readFileSync(path.join(REPO, '.env.example'), 'utf8');
const serviceReadme = fs.readFileSync(path.join(REPO, 'service/README.md'), 'utf8');

// Runs the startup check against `env` and returns what it warned, if anything.
function warningFor(env: Record<string, string | undefined>): string | undefined {
	const warn = vi.fn();
	warnIfNoInternalKey(env, warn);
	return warn.mock.calls[0]?.[0] as string | undefined;
}

describe('GameService warns at startup when INTERNAL_API_KEY is missing', () => {
	it('warns when INTERNAL_API_KEY is not set', () => {
		expect(warningFor({})).toBeDefined();
	});

	it('warns when INTERNAL_API_KEY is empty', () => {
		expect(warningFor({ INTERNAL_API_KEY: '' })).toBeDefined();
	});

	it('warns when INTERNAL_API_KEY is only spaces', () => {
		expect(warningFor({ INTERNAL_API_KEY: '   ' })).toBeDefined();
	});

	it('names INTERNAL_API_KEY in the warning', () => {
		expect(warningFor({})).toContain('INTERNAL_API_KEY');
	});

	it('says ratings will not be updated', () => {
		expect(warningFor({})).toMatch(/ratings/i);
	});

	it('says to set the same value for AuthService', () => {
		expect(warningFor({})).toContain('AuthService');
	});

	it('does not warn when INTERNAL_API_KEY is set', () => {
		expect(warningFor({ INTERNAL_API_KEY: 'a'.repeat(64) })).toBeUndefined();
	});
});

describe('INTERNAL_API_KEY in the setup files', () => {
	it('lists INTERNAL_API_KEY in .env.example', () => {
		expect(envExample).toMatch(/^INTERNAL_API_KEY=/m);
	});

	// The comment just above the INTERNAL_API_KEY line. One word per test, so a
	// failure says which part of the note is missing.
	const note = envExample.slice(0, envExample.search(/^INTERNAL_API_KEY=/m)).trimEnd().split(/\n(?!#)/).pop() ?? '';

	it('tells .env.example readers to use the same value', () => {
		expect(note).toMatch(/same/i);
	});

	it('tells .env.example readers to use a random value', () => {
		expect(note).toMatch(/random/i);
	});

	it('names AuthService in the .env.example note', () => {
		expect(note).toContain('AuthService');
	});

	it('names GameService in the .env.example note', () => {
		expect(note).toContain('GameService');
	});

	// PR #210 review: a filled-in placeholder counted as "set", so the startup
	// warning never showed, and a known value could end up deployed.
	it('leaves INTERNAL_API_KEY empty in .env.example', () => {
		expect(envExample).toMatch(/^INTERNAL_API_KEY=$/m);
	});

	it('mentions INTERNAL_API_KEY in the setup docs', () => {
		expect(serviceReadme).toContain('INTERNAL_API_KEY');
	});

	// PR #210 review: `>> .env` added a second INTERNAL_API_KEY line under the
	// one copied from .env.example.
	it('does not tell readers to append the key to .env with >>', () => {
		expect(serviceReadme).not.toContain('>> .env');
	});
});
