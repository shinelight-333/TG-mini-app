import { setTimeout as delay } from 'node:timers/promises';
import { Api, GrammyError, InlineKeyboard } from 'grammy';
import { createDatabase } from './database.ts';
import { env } from './env.ts';
import { DeliveryError, deliverNextNotification } from './notifications.ts';

if (!env.botToken || !env.miniAppUrl || new URL(env.miniAppUrl).protocol !== 'https:') {
  throw new Error('Configure the bot token and HTTPS Mini App URL in local .env before starting the worker.');
}
const database = createDatabase();
const api = new Api(env.botToken, { timeoutSeconds: 15 });
const keyboard = new InlineKeyboard().webApp('Открыть Coffee Grounds', env.miniAppUrl);
const controller = new AbortController();
process.once('SIGINT', () => controller.abort());
process.once('SIGTERM', () => controller.abort());
console.info('Coffee Grounds notification worker started.');
try {
  while (!controller.signal.aborted) {
    try {
      const processed = await deliverNextNotification(database, async (chatId, text) => {
        try { return (await api.sendMessage(chatId, text, { reply_markup: keyboard })).message_id; }
        catch (error) {
          if (error instanceof GrammyError) throw new DeliveryError(`TELEGRAM_${error.error_code}`,
            error.error_code >= 400 && error.error_code < 500 && error.error_code !== 429,
            error.parameters.retry_after ?? 0);
          throw new DeliveryError('NETWORK');
        }
      }, env.adminIds);
      await delay(processed ? 200 : 2500, undefined, { signal: controller.signal });
    } catch {
      if (controller.signal.aborted) break;
      console.error('Notification worker temporarily unavailable. No credentials or message content logged.');
      await delay(5000, undefined, { signal: controller.signal }).catch(() => {});
    }
  }
} finally { await database.$disconnect(); }
