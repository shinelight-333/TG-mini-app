import { createApp } from './app.ts';
import { env } from './env.ts';

const app = createApp();

async function shutdown() {
  await app.close();
}

process.once('SIGINT', () => { void shutdown(); });
process.once('SIGTERM', () => { void shutdown(); });

try {
  await app.listen({ host: env.host, port: env.port });
} catch {
  app.log.error('API could not start. Check API_HOST and API_PORT.');
  process.exitCode = 1;
}
