import app from './app';
import { start } from './start';

const PORT = process.env.PORT ?? 4002;
const SERVICE_NAME = 'auth-service';

// The draw cleanup (src/no-draws.ts) runs before AuthService takes requests.
void start(() => {
	app.listen(PORT, () => {
		console.log(`[${SERVICE_NAME}] listening on port ${PORT}`);
	});
});
