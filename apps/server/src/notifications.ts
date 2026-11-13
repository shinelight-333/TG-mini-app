import { randomUUID } from 'node:crypto';
import type { Notification, PrismaClient } from './generated/prisma/client.ts';

export const MAX_NOTIFICATION_ATTEMPTS = 5;
export class DeliveryError extends Error {
  constructor(public code: string, public permanent = false, public retryAfterSeconds = 0) { super(code); }
}
export type NotificationSender = (chatId: string, text: string) => Promise<number>;

export function notificationRetry(attempt: number, error: DeliveryError, now: Date) {
  const failed = error.permanent || attempt >= MAX_NOTIFICATION_ATTEMPTS;
  const seconds = Math.max(5 * 2 ** Math.max(0, attempt - 1), error.retryAfterSeconds);
  return { failed, nextAttemptAt: new Date(now.getTime() + Math.min(seconds, 86_400) * 1000) };
}

export async function deliverNextNotification(database: PrismaClient, send: NotificationSender, adminIds: Set<string>, now = () => new Date()): Promise<boolean> {
  const current = now();
  await database.notification.updateMany({ where: { status: 'PENDING', attempts: { gte: MAX_NOTIFICATION_ATTEMPTS },
    OR: [{ lockedUntil: null }, { lockedUntil: { lte: current } }] },
    data: { status: 'FAILED', lastErrorCode: 'ATTEMPTS_EXHAUSTED', lockedBy: null, lockedUntil: null } });
  const claimId = randomUUID();
  const lockedUntil = new Date(current.getTime() + 60_000);
  // Claim one row atomically. The network request happens after the lock transaction has ended.
  const rows = await database.$queryRaw<Notification[]>`
    UPDATE "Notification" SET "lockedUntil" = ${lockedUntil}, "lockedBy" = ${claimId}, "attempts" = "attempts" + 1
    WHERE id = (SELECT id FROM "Notification" WHERE status = 'PENDING'
      AND "nextAttemptAt" <= ${current} AND ("lockedUntil" IS NULL OR "lockedUntil" <= ${current})
      AND attempts < ${MAX_NOTIFICATION_ATTEMPTS} ORDER BY "createdAt", id LIMIT 1 FOR UPDATE SKIP LOCKED)
    RETURNING *`;
  const notification = rows[0];
  if (!notification) return false;
  const claim = { id: notification.id, lockedBy: claimId };
  try {
    const payload = notification.payload;
    if (!payload || typeof payload !== 'object' || Array.isArray(payload) || typeof payload.text !== 'string'
      || !payload.text.length || payload.text.length > 4096 || !['customer', 'staff'].includes(String(payload.audience))) {
      throw new DeliveryError('INVALID_PAYLOAD', true);
    }
    const recipient = await database.user.findUnique({ where: { telegramId: notification.chatId }, select: { canMessage: true } });
    if (!recipient?.canMessage || (payload.audience === 'staff' && !adminIds.has(String(notification.chatId)))) {
      throw new DeliveryError('PERMISSION_REVOKED', true);
    }
    const order = await database.order.findUniqueOrThrow({ where: { id: notification.orderId }, select: { status: true } });
    if ((notification.kind === 'CUSTOMER_READY' && order.status !== 'READY') || (notification.kind === 'STAFF_NEW' && order.status !== 'NEW')) {
      throw new DeliveryError('SUPERSEDED', true);
    }
    const messageId = await send(String(notification.chatId), payload.text);
    await database.notification.updateMany({ where: claim, data: { status: 'SENT', telegramMessageId: messageId,
      sentAt: now(), lastErrorCode: null, lockedUntil: null, lockedBy: null } });
  } catch (caught) {
    const error = caught instanceof DeliveryError ? caught : new DeliveryError('DELIVERY_UNAVAILABLE');
    const retry = notificationRetry(notification.attempts, error, now());
    await database.notification.updateMany({ where: claim, data: { status: retry.failed ? 'FAILED' : 'PENDING',
      nextAttemptAt: retry.nextAttemptAt, lastErrorCode: error.code, lockedBy: null, lockedUntil: null } });
    if (error.code === 'TELEGRAM_403') await database.user.updateMany({ where: { telegramId: notification.chatId }, data: { canMessage: false } });
  }
  return true;
}
