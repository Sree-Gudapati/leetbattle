import app from './app';
import { shutdown } from './db';
import { createGameServer } from './server';
import { warnIfNoInternalKey } from './config';

const PORT = Number(process.env.PORT) || 4004;
const SERVICE_NAME = 'game-service';

warnIfNoInternalKey();
const gameServer = createGameServer(app);

gameServer.httpServer.listen(PORT, () => {
	console.log(`[${SERVICE_NAME}] listening on port ${PORT}`);
});

const gracefulShutdown = async () => {
	await gameServer.close();
	await shutdown();
	process.exit(0);
};

process.on('SIGTERM', gracefulShutdown);
process.on('SIGINT', gracefulShutdown);
