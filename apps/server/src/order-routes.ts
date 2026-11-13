import type { FastifyInstance, FastifyRequest } from 'fastify';
import { isCreateOrderInput, orderStatuses } from '@coffee-grounds/shared';
import type { OrderChange, OrderStatus } from '@coffee-grounds/shared';
import type { AuthStore, SessionUser } from './auth-store.ts';
import type { OrderService } from './orders.ts';
import { bearerToken } from './telegram-auth.ts';
import { DomainError } from './domain-error.ts';
import { getPickupOptions } from './pickup.ts';

export function registerOrderRoutes(app: FastifyInstance, auth: AuthStore, orders: OrderService) {
  async function actor(request: FastifyRequest, staff = false): Promise<SessionUser> {
    const token = bearerToken(request.headers.authorization);
    const user = token ? await auth.find(token) : null;
    if (!user) throw new DomainError(401, 'AUTH_REQUIRED', 'Откройте приложение из Telegram заново.');
    if (staff && !user.isAdmin) throw new DomainError(403, 'FORBIDDEN', 'Доступ только для сотрудника.');
    return user;
  }
  app.get('/api/pickup-slots', { config: { rateLimit: { max: 120 } } }, async () => getPickupOptions());
  app.post<{ Body: unknown }>('/api/orders', { config: { rateLimit: { max: 20 } } }, async (request) => {
    const user = await actor(request);
    if (!isCreateOrderInput(request.body)) throw new DomainError(400, 'INVALID_ORDER', 'Некорректные данные заказа.');
    return orders.create(user, request.body);
  });
  app.get<{ Params: { id: string } }>('/api/orders/:id/repeat', { config: { rateLimit: { max: 60 } } }, async (request) => orders.repeat(await actor(request), request.params.id));
  for (const staff of [false, true]) {
    const prefix = staff ? '/api/staff/orders' : '/api/orders';
    app.get<{ Querystring: { cursor?: string; status?: string } }>(prefix, { config: { rateLimit: { max: 120 } },
      schema: { querystring: { type: 'object', additionalProperties: false, properties: { cursor: { type: 'string', pattern: '^[1-9][0-9]{0,9}$' },
        status: { type: 'string', enum: [...orderStatuses, 'active'] } } } },
    }, async (request) => {
      const user = await actor(request, staff);
      if (request.query.cursor !== undefined && Number(request.query.cursor) > 2147483647) throw new DomainError(400, 'INVALID_CURSOR', 'Некорректная страница списка заказов.');
      return orders.list(user, staff, request.query.cursor === undefined ? undefined : Number(request.query.cursor), request.query.status as OrderStatus | 'active' | undefined);
    });
    app.get<{ Params: { id: string } }>(`${prefix}/:id`, { config: { rateLimit: { max: 120 } } }, async (request) =>
      orders.get(await actor(request, staff), request.params.id, staff));
  }
  app.post<{ Params: { id: string }; Body: { version: number } }>('/api/orders/:id/cancel', {
    config: { rateLimit: { max: 20 } }, schema: { body: { type: 'object', additionalProperties: false, required: ['version'],
      properties: { version: { type: 'integer', minimum: 0, maximum: 2147483647 } } } },
  }, async (request) => orders.change(await actor(request), request.params.id, { version: request.body.version, status: 'CANCELLED', reason: '' }, false));
  app.patch<{ Params: { id: string }; Body: OrderChange }>('/api/staff/orders/:id/status', {
    config: { rateLimit: { max: 30 } }, schema: { body: { type: 'object', additionalProperties: false, required: ['version', 'status', 'reason'],
      properties: { version: { type: 'integer', minimum: 0, maximum: 2147483647 }, status: { type: 'string', enum: orderStatuses }, reason: { type: 'string', maxLength: 500 } } } },
  }, async (request) => orders.change(await actor(request, true), request.params.id, request.body, true));
}
