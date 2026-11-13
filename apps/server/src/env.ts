import { fileURLToPath } from 'node:url';
import { config } from 'dotenv';

config({ path: fileURLToPath(new URL('../../../.env', import.meta.url)), quiet: true });

const port = Number(process.env.API_PORT ?? 3001);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('API_PORT must be an integer between 1 and 65535.');
}

const adminIds = (process.env.TELEGRAM_ADMIN_IDS ?? '')
  .split(',')
  .map((value) => value.trim())
  .filter(Boolean);
if (adminIds.some((id) => !/^\d+$/.test(id))) {
  throw new Error('TELEGRAM_ADMIN_IDS must contain comma-separated numeric Telegram IDs.');
}

export const env = {
  host: process.env.API_HOST ?? '127.0.0.1',
  port,
  databaseUrl: process.env.DATABASE_URL,
  botToken: process.env.TELEGRAM_BOT_TOKEN,
  miniAppUrl: process.env.TELEGRAM_MINI_APP_URL,
  adminIds: new Set(adminIds),
};
