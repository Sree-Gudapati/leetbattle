import { authenticateToken } from './auth';
import type { AuthenticatedUser } from './auth';
import type { NextFunction, Request, Response } from 'express';

export function getHealth(_req: Request, res: Response): void {
	res.json({ service: 'lobby-service', status: 'ok' });
}

export interface HostLobbyDeps {
	roomOf: (_userId: string) => unknown;
	createRoom: () => { code: string; lobby: { addHost: (_userId: string, _displayName: string) => Promise<void> } } | undefined;
}

export function createHostLobby(deps: HostLobbyDeps) {
	return async function hostLobby(req: Request, res: Response, next: NextFunction): Promise<void> {
		try {
			let user: AuthenticatedUser;
			try {
				user = await authenticateToken(req.headers.authorization?.replace(/^Bearer /, ''));
			} catch {
				res.status(401).json({ error: 'unauthorized' });
				return;
			}
			if (deps.roomOf(user.id)) {
				res.status(409).json({ error: 'already-in-lobby' });
				return;
			}
			const room = deps.createRoom();
			if (!room) {
				res.status(503).json({ error: 'no-free-code' });
				return;
			}
			await room.lobby.addHost(user.id, user.email.split('@')[0].slice(0, 24));
			res.status(201).json({ code: room.code });
		} catch (err) {
			next(err);
		}
	};
}

// US-9-T-2: a lobby code is always four alphanumeric characters; anything
// else can never belong to a lobby, so it is refused before any lookup.
const JOIN_CODE_SHAPE = /^[A-Za-z0-9]{4}$/;

export interface GetJoinLobbyDeps {
	lobbyExists: (_code: string) => boolean;
}

export function createGetJoinLobby(deps: GetJoinLobbyDeps) {
	return function getJoinLobby(req: Request, res: Response, next: NextFunction): void {
		try {
			const { code } = req.params;
			if (!JOIN_CODE_SHAPE.test(code)) {
				res.status(400).json({ error: 'malformed-code' });
				return;
			}
			if (!deps.lobbyExists(code)) {
				res.status(404).json({ error: 'unknown-lobby' });
				return;
			}
			res.status(200).json({ code });
		} catch (err) {
			next(err);
		}
	};
}
