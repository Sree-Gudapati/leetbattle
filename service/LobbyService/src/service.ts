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
