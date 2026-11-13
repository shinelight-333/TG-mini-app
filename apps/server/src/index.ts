import { createApp } from './app.ts';
import { env } from './env.ts';
import { createDatabase } from './database.ts';
import { readCatalog } from './catalog.ts';
import { createAuthStore } from './auth-store.ts';
import { createOrderService } from './orders.ts';
import { createMenuAdminService } from './menu-admin.ts';

const database = createDatabase();
const app = await createApp({ catalog: () => readCatalog(database), auth: createAuthStore(database, env.adminIds),
  orders: createOrderService(database, env.adminIds),
  menu: createMenuAdminService(database, env.adminIds),
  botToken: env.botToken ?? '', serveWeb: process.argv.includes('--serve-web'), close: () => database.$disconnect() });

async function shutdown() {
  await app.close();
}

process.once('SIGINT', () => { void shutdown(); });
process.once('SIGTERM', () => { void shutdown(); });

try {
  await app.listen({ host: env.host, port: env.port });
} catch {
  app.log.error('API could not start. Check API_HOST and API_PORT.');
  await app.close();
  process.exitCode = 1;
}
