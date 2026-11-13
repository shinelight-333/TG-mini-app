import type { PrismaClient } from './generated/prisma/client.ts';
import type { TelegramIdentity } from './telegram-auth.ts';
import { hashSessionToken, newSessionToken } from './telegram-auth.ts';

export interface SessionUser { id: string; telegramId: string; firstName: string; isAdmin: boolean; canMessage?: boolean }
export interface AuthStore {
  create(identity: TelegramIdentity): Promise<{ token: string; expiresAt: string; user: SessionUser }>;
  find(token: string): Promise<SessionUser | null>;
}

export function createAuthStore(database: PrismaClient, adminIds: Set<string>): AuthStore {
  const publicUser = (user: { id: string; telegramId: bigint; firstName: string; canMessage?: boolean }): SessionUser => ({
    id: user.id, telegramId: String(user.telegramId), firstName: user.firstName, isAdmin: adminIds.has(String(user.telegramId)),
    canMessage: user.canMessage ?? false,
  });
  return {
    async create(identity) {
      const token = newSessionToken();
      const now = new Date();
      const expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000);
      const user = await database.$transaction(async (tx) => {
        const user = await tx.user.upsert({ where: { telegramId: BigInt(identity.id) },
          create: { telegramId: BigInt(identity.id), firstName: identity.firstName, username: identity.username, canMessage: identity.canMessage ?? false },
          update: { firstName: identity.firstName, username: identity.username, ...(identity.canMessage === undefined ? {} : { canMessage: identity.canMessage }) } });
        await tx.authSession.deleteMany({ where: { expiresAt: { lte: now } } });
        await tx.authSession.create({ data: { tokenHash: hashSessionToken(token), userId: user.id, expiresAt } });
        return user;
      });
      return { token, expiresAt: expiresAt.toISOString(), user: publicUser(user) };
    },
    async find(token) {
      const session = await database.authSession.findUnique({ where: { tokenHash: hashSessionToken(token) }, include: { user: true } });
      return session && session.expiresAt.getTime() > Date.now() ? publicUser(session.user) : null;
    },
  };
}
