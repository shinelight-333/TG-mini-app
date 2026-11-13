import type { FastifyInstance, FastifyRequest } from 'fastify';
import { isMenuChange } from '@coffee-grounds/shared';
import type { AuthStore } from './auth-store.ts';
import type { MenuAdminService } from './menu-admin.ts';
import { bearerToken } from './telegram-auth.ts';
import { DomainError } from './domain-error.ts';

export function registerMenuRoutes(app: FastifyInstance, auth: AuthStore, menu: MenuAdminService) {
  async function staff(request: FastifyRequest) {
    const token = bearerToken(request.headers.authorization);
    const user = token ? await auth.find(token) : null;
    if (!user) throw new DomainError(401, 'AUTH_REQUIRED', 'Откройте приложение из Telegram заново.');
    if (!user.isAdmin) throw new DomainError(403, 'FORBIDDEN', 'Доступ только для сотрудника.');
    return user;
  }
  app.get('/api/staff/menu', { config: { rateLimit: { max: 60 } } }, async (request) => menu.get(await staff(request)));
  app.patch<{ Body: unknown }>('/api/staff/menu', { config: { rateLimit: { max: 30 } } }, async (request) => {
    const user = await staff(request);
    if (!isMenuChange(request.body)) throw new DomainError(400, 'INVALID_MENU', 'Проверьте поля меню и допустимые цены.');
    return menu.update(user, request.body);
  });
}
