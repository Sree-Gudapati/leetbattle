// US-7-T-3: the games the Ladder opened in this tab, so their result screen
// sends the player back to the Ladder. sessionStorage, so refreshing the game
// page still knows; only the last few are kept.
const KEY = 'leetbattle:ladder-games';
const KEPT = 20;

function ladderGames(): string[] {
	try {
		const ids: unknown = JSON.parse(sessionStorage.getItem(KEY) ?? '[]');
		return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : [];
	} catch {
		return [];
	}
}

export function markLadderGame(gameId: string): void {
	const ids = ladderGames().filter((id) => id !== gameId);
	sessionStorage.setItem(KEY, JSON.stringify([...ids, gameId].slice(-KEPT)));
}

export function isLadderGame(gameId: string): boolean {
	return ladderGames().includes(gameId);
}
