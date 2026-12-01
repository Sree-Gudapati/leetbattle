// Startup checks for GameService's settings.

// GameService sends INTERNAL_API_KEY with every finished match, and AuthService
// refuses the report (401) when it doesn't have the same key. Without it,
// matches still end but no rating, record or match history is saved, and the
// only sign is a 401 in the log after each match, so say so at startup.
export function warnIfNoInternalKey(
	env: Record<string, string | undefined> = process.env,
	warn: (_message: string) => void = console.warn,
): void {
	if (env.INTERNAL_API_KEY?.trim()) return;
	warn(
		'[game-service] WARNING: INTERNAL_API_KEY is not set. Match results will be refused by AuthService, '
		+ 'so ratings, records and match history will not be updated. Set the same long random value for '
		+ 'AuthService and GameService (see .env.example).',
	);
}
