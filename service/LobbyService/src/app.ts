import cors from 'cors';
import express from 'express';
import { createGetJoinLobby, createHostLobby, getHealth } from './service';
import type { GetJoinLobbyDeps, HostLobbyDeps } from './service';
import type { NextFunction, ErrorRequestHandler } from 'express';

// origins and deps are read at service-creation time (see
// createLobbyService), not from the environment or a module-level registry,
// so a test can run several independently-configured instances at once.
export function createApp(origins: string[], deps: HostLobbyDeps & GetJoinLobbyDeps) {
	const app = express();

	app.use(cors({ origin: origins, methods: ['GET', 'POST'], allowedHeaders: ['Authorization'] }));
	app.use(express.json());

	app.get('/health', getHealth);
	app.post('/lobby', createHostLobby(deps));
	app.get('/lobby/join/:code', createGetJoinLobby(deps));

	const errorHandler: ErrorRequestHandler = (err, _req, res, _next: NextFunction) => {
		res.status(err.status || 500).json( {
			message: err.message,
			errors: err.errors,
			status: err.status,
		});
		_next();
	};
	app.use(errorHandler);

	return app;
}
