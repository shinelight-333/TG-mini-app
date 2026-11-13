import Fastify, { LogController } from 'fastify';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import { fileURLToPath } from 'node:url';
import { isCartItems, quoteCart, shop } from '@coffee-grounds/shared';
import type { Catalog } from '@coffee-grounds/shared';
import type { AuthStore } from './auth-store.ts';
import { bearerToken, verifyTelegramInitData } from './telegram-auth.ts';
import { DomainError } from './domain-error.ts';
import type { OrderService } from './orders.ts';
import { registerOrderRoutes } from './order-routes.ts';
import type { MenuAdminService } from './menu-admin.ts';
import { registerMenuRoutes } from './menu-routes.ts';

export interface AppServices {
  catalog(): Promise<Catalog>;
  auth: AuthStore;
  botToken: string;
  close?(): Promise<void>;
  serveWeb?: boolean;
  logger?: boolean;
  orders?: OrderService;
  menu?: MenuAdminService;
}

export async function createApp(services: AppServices) {
  const app = Fastify({
    bodyLimit: 32 * 1024,
    logger: services.logger === false ? false : { redact: ['req.headers.authorization', 'req.headers.cookie'] },
    ajv: { customOptions: { removeAdditional: false, coerceTypes: false } },
    // Avoid logging query strings that may contain Telegram launch data.
    logController: new LogController({ disableRequestLogging: true }),
  });

  await app.register(rateLimit, { global: false, max: 120, timeWindow: '1 minute' });
  app.addHook('onSend', async (_request, reply) => {
    reply.header('X-Content-Type-Options', 'nosniff').header('Referrer-Policy', 'no-referrer');
    reply.header('Cache-Control', 'no-store');
  });
  app.setErrorHandler((error, request, reply) => {
    if (error instanceof DomainError) return reply.code(error.statusCode).send({ message: error.message, code: error.code, details: error.details });
    const status = error && typeof error === 'object' && 'statusCode' in error && typeof error.statusCode === 'number' ? error.statusCode : 500;
    if (status >= 500) request.log.error('API operation failed. No request data logged.');
    const message = status === 429 ? 'Слишком много запросов. Подождите минуту.'
      : status < 500 ? 'Некорректный запрос.' : 'Сервис временно недоступен. Попробуйте ещё раз.';
    reply.code(status >= 400 && status <= 599 ? status : 500).send({ message });
  });
  if (services.close) app.addHook('onClose', async () => { await services.close?.(); });
  app.get('/api/health', async () => ({ status: 'ok', scope: 'process', stage: 4 }));
  app.get('/api/shop', async () => shop);
  app.get('/api/catalog', { config: { rateLimit: { max: 120 } } }, services.catalog);
  app.post<{ Body: unknown }>('/api/cart/quote', { config: { rateLimit: { max: 120 } } }, async (request, reply) => {
    const body = request.body;
    if (!body || typeof body !== 'object' || Object.keys(body).join(',') !== 'items'
      || !isCartItems((body as { items?: unknown }).items)) {
      return reply.code(400).send({ message: 'Некорректный состав корзины.' });
    }
    return quoteCart(await services.catalog(), (body as { items: Parameters<typeof quoteCart>[1] }).items);
  });
  app.post<{ Body: { initData: string } }>('/api/auth/telegram', {
    config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
    schema: { body: { type: 'object', additionalProperties: false, required: ['initData'],
      properties: { initData: { type: 'string', minLength: 1, maxLength: 16384 } } } },
  }, async (request, reply) => {
    if (!services.botToken) return reply.code(503).send({ message: 'Вход через Telegram пока не настроен.' });
    const identity = verifyTelegramInitData(request.body.initData, services.botToken);
    if (!identity) return reply.code(401).send({ message: 'Не удалось подтвердить вход. Закройте Mini App и откройте его из бота заново.' });
    return services.auth.create(identity);
  });
  app.get('/api/auth/me', { config: { rateLimit: { max: 60 } } }, async (request, reply) => {
    const token = bearerToken(request.headers.authorization);
    const user = token ? await services.auth.find(token) : null;
    return user ?? reply.code(401).send({ message: 'Откройте приложение из Telegram заново.' });
  });
  if (services.orders) registerOrderRoutes(app, services.auth, services.orders);
  if (services.menu) registerMenuRoutes(app, services.auth, services.menu);
  if (services.serveWeb) app.register(fastifyStatic, {
    root: fileURLToPath(new URL('../../web/dist', import.meta.url)), dotfiles: 'deny', index: 'index.html',
  });

  return app;
}
