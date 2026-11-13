import { Bot, InlineKeyboard } from 'grammy';
import { shop } from '@coffee-grounds/shared';
import { env } from './env.ts';
import { createDatabase } from './database.ts';

if (!env.botToken || !env.miniAppUrl) {
  throw new Error('Set TELEGRAM_BOT_TOKEN and TELEGRAM_MINI_APP_URL in the root .env before starting the bot.');
}

const miniAppUrl = new URL(env.miniAppUrl);
if (miniAppUrl.protocol !== 'https:') {
  throw new Error('TELEGRAM_MINI_APP_URL must be an HTTPS URL.');
}

const bot = new Bot(env.botToken);
const database = createDatabase();

bot.on('my_chat_member', async (context) => {
  if (context.chat.type !== 'private') return;
  const status = context.myChatMember.new_chat_member.status;
  await database.user.updateMany({ where: { telegramId: BigInt(context.chat.id) }, data: { canMessage: status === 'member' } });
});

bot.on('message:write_access_allowed', async (context) => {
  if (context.chat.type !== 'private') return;
  await database.user.upsert({ where: { telegramId: BigInt(context.from.id) },
    create: { telegramId: BigInt(context.from.id), firstName: context.from.first_name, username: context.from.username ?? null, canMessage: true },
    update: { canMessage: true } });
});

bot.command('start', async (context) => {
  if (context.chat.type !== 'private') return;
  await database.user.upsert({ where: { telegramId: BigInt(context.from!.id) },
    create: { telegramId: BigInt(context.from!.id), firstName: context.from!.first_name, username: context.from!.username ?? null, canMessage: true },
    update: { firstName: context.from!.first_name, username: context.from!.username ?? null, canMessage: true } });
  await context.reply(
    `${shop.name} ☕\n${shop.tagline}.\n\nЭто демонстрационная кофейня для портфолио. Реальные заказы и оплата не принимаются.`,
    { reply_markup: new InlineKeyboard().webApp('Открыть меню', miniAppUrl.toString()) },
  );
});

bot.command('help', async (context) => {
  await context.reply('Откройте меню командой /start. Coffee Grounds — демонстрационный проект.');
});

bot.catch(() => { console.error('A bot request failed. Credentials and message data were not logged.'); });
process.once('SIGINT', () => { void bot.stop(); });
process.once('SIGTERM', () => { void bot.stop(); });

try {
  await bot.start({ onStart: () => { console.info('Coffee Grounds bot started.'); } });
} catch {
  console.error('Bot could not start. Check local configuration and network access.');
  process.exitCode = 1;
} finally { await database.$disconnect(); }
