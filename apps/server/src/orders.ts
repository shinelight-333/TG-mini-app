import { createHash } from 'node:crypto';
import { canChangeOrder, canonicalOrder, formatPrice, isCreateOrderInput, quoteCart, repeatPreview, shop } from '@coffee-grounds/shared';
import type { RepeatPreview } from '@coffee-grounds/shared';
import type { CreateOrderInput, OrderChange, OrderPage, OrderView, OrderStatus } from '@coffee-grounds/shared';
import type { PrismaClient, Prisma } from './generated/prisma/client.ts';
import type { SessionUser } from './auth-store.ts';
import { readCatalogInTransaction } from './catalog.ts';
import { getPickupOptions } from './pickup.ts';
import { DomainError } from './domain-error.ts';
import { orderContentsMessage } from './order-message.ts';

const includeOrder = { user: { select: { firstName: true } }, items: { orderBy: { id: 'asc' }, include: { modifiers: { orderBy: { id: 'asc' } } } },
  events: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] } } satisfies Prisma.OrderInclude;
type StoredOrder = Prisma.OrderGetPayload<{ include: typeof includeOrder }>;
function view(order: StoredOrder): OrderView {
  return { id: order.id, number: order.number, status: order.status, version: order.version, totalKopecks: order.totalKopecks,
    pickupAt: order.pickupAt.toISOString(), createdAt: order.createdAt.toISOString(), comment: order.comment,
    cancellationReason: order.cancellationReason, customerName: order.user.firstName, isDemo: order.isDemo,
    items: order.items.map((item) => ({ name: item.productNameSnapshot, variant: item.variantSnapshot, quantity: item.quantity,
      unitPriceKopecks: item.unitPriceKopecks, totalKopecks: item.totalKopecks, modifiers: item.modifiers.map((modifier) => modifier.optionNameSnapshot) })),
    events: order.events.map((event) => ({ status: event.toStatus, at: event.createdAt.toISOString(), reason: event.reason })) };
}
const errorCode = (error: unknown) => error && typeof error === 'object' && 'code' in error ? error.code : null;
export interface OrderService {
  repeat(user: SessionUser, id: string): Promise<RepeatPreview>;
  create(user: SessionUser, input: CreateOrderInput): Promise<OrderView>;
  get(user: SessionUser, id: string, staff: boolean): Promise<OrderView>;
  list(user: SessionUser, staff: boolean, cursor?: number, status?: OrderStatus | 'active'): Promise<OrderPage>;
  change(user: SessionUser, id: string, input: OrderChange, staff: boolean): Promise<OrderView>;
}

export function createOrderService(database: PrismaClient, adminIds: Set<string>, now = () => new Date()): OrderService {
  const assertStaff = (user: SessionUser, staff: boolean) => {
    if (staff && !adminIds.has(user.telegramId)) throw new DomainError(403, 'FORBIDDEN', 'Доступ только для сотрудника.');
  };
  async function transaction<T>(operation: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      try { return await database.$transaction(operation, { isolationLevel: 'Serializable', timeout: 10_000 }); }
      catch (error) {
        if (errorCode(error) !== 'P2034') throw error;
        if (attempt >= 2) throw new DomainError(409, 'RETRY_OPERATION', 'Данные изменились одновременно. Обновите заказ и повторите действие.');
      }
    }
  }
  const sameRequest = (order: StoredOrder, hash: string) => {
    if (order.requestHash !== hash) throw new DomainError(409, 'IDEMPOTENCY_CONFLICT', 'С этим ключом уже создан другой заказ. Откройте список заказов.', { orderId: order.id });
    return view(order);
  };
  async function enqueue(tx: Prisma.TransactionClient, order: StoredOrder, kind: 'CREATED' | 'READY') {
    const customer = await tx.user.findUniqueOrThrow({ where: { id: order.userId } });
    const time = new Intl.DateTimeFormat('ru-RU', { timeZone: shop.timezone, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(order.pickupAt);
    const summary = `Coffee Grounds ☕ · Демо-заказ №${order.number}\nСамовывоз: ${time} (Москва)\n\n${orderContentsMessage(view(order).items)}\n\nСумма: ${formatPrice(order.totalKopecks)}\nРеальная оплата не требуется.`;
    const notifications: Prisma.NotificationCreateManyInput[] = [];
    if (customer.canMessage) notifications.push({ orderId: order.id, chatId: customer.telegramId,
      kind: `CUSTOMER_${kind}`, deduplicationKey: `${order.id}:customer:${kind}`,
      payload: { text: `${kind === 'CREATED' ? 'Заказ создан. Актуальный статус доступен в приложении.' : 'Ваш демо-заказ готов к выдаче!'}\n\n${summary}`, audience: 'customer' } });
    if (kind === 'CREATED' && adminIds.size) {
      const staff = await tx.user.findMany({ where: { telegramId: { in: [...adminIds].map(BigInt) }, canMessage: true }, select: { telegramId: true } });
      for (const member of staff) notifications.push({ orderId: order.id, chatId: member.telegramId,
        kind: 'STAFF_NEW', deduplicationKey: `${order.id}:staff:${member.telegramId}:NEW`,
        payload: { text: `Новый заказ для сотрудника.\n\n${summary}`, audience: 'staff' } });
    }
    if (notifications.length) await tx.notification.createMany({ data: notifications });
  }
  return {
    async repeat(user, id) {
      return database.$transaction(async (tx) => {
        const order = await tx.order.findFirst({ where: { id, userId: user.id }, include: includeOrder });
        if (!order) throw new DomainError(404, 'ORDER_NOT_FOUND', 'Заказ не найден.');
        const items = order.items.map((item) => ({ productId: item.productIdSnapshot, variantId: item.variantIdSnapshot,
          optionIds: item.modifiers.map((option) => option.optionIdSnapshot), quantity: item.quantity, expectedUnitPriceKopecks: item.unitPriceKopecks }));
        const preview = repeatPreview(await readCatalogInTransaction(tx), items);
        preview.quote.lines.forEach((line, index) => { if (!line.unitPriceKopecks && line.error) line.name = order.items[index]!.productNameSnapshot; });
        return preview;
      }, { isolationLevel: 'RepeatableRead' });
    },
    async create(user, input) {
      if (!isCreateOrderInput(input)) throw new DomainError(400, 'INVALID_ORDER', 'Некорректные данные заказа.');
      const normalized = canonicalOrder(input);
      const hash = createHash('sha256').update(JSON.stringify(normalized)).digest('hex');
      const where = { userId_idempotencyKey: { userId: user.id, idempotencyKey: input.idempotencyKey } };
      try {
        return await transaction(async (tx) => {
          const existing = await tx.order.findUnique({ where, include: includeOrder });
          if (existing) return sameRequest(existing, hash);
          const pickup = getPickupOptions(now());
          if (!pickup.acceptingOrders) throw new DomainError(409, 'SHOP_CLOSED', pickup.notice!);
          const pickupAt = input.pickupAt === 'ASAP' ? pickup.slots[0]!.value : input.pickupAt;
          if (!pickup.slots.some((slot) => slot.value === pickupAt)) throw new DomainError(409, 'PICKUP_UNAVAILABLE', 'Это время уже недоступно. Выберите новый интервал.');
          const catalog = await readCatalogInTransaction(tx);
          const quote = quoteCart(catalog, normalized.items);
          if (!quote.valid || quote.hasPriceChanges) throw new DomainError(409, 'CART_CHANGED', 'Меню изменилось. Проверьте состав и подтвердите актуальные цены в корзине.', { quote });
          if (quote.totalKopecks === null || quote.totalKopecks > 2_147_483_647) throw new DomainError(400, 'INVALID_ORDER', 'Сумма заказа слишком велика.');
          const order = await tx.order.create({ data: { userId: user.id, idempotencyKey: input.idempotencyKey, requestHash: hash,
            pickupAt: new Date(pickupAt), totalKopecks: quote.totalKopecks, comment: normalized.comment || null, isDemo: true,
            items: { create: normalized.items.map((item, index) => {
              const product = catalog.products.find((entry) => entry.id === item.productId)!;
              const variant = product.variants.find((entry) => entry.id === item.variantId)!;
              const line = quote.lines[index]!;
              return { productIdSnapshot: product.id, variantIdSnapshot: variant.id, productNameSnapshot: product.name,
                variantSnapshot: variant.label, basePriceKopecks: variant.priceKopecks, unitPriceKopecks: line.unitPriceKopecks!,
                quantity: item.quantity, totalKopecks: line.totalKopecks!, modifiers: { create: product.modifierGroupIds.map((groupId) => {
                  const group = catalog.modifierGroups.find((entry) => entry.id === groupId)!;
                  const option = group.options.find((entry) => item.optionIds.includes(entry.id))!;
                  return { groupIdSnapshot: group.id, groupNameSnapshot: group.name, optionIdSnapshot: option.id,
                    optionNameSnapshot: option.name, priceKopecks: option.priceKopecks };
                }) } };
            }) }, events: { create: { actorId: user.id, toStatus: 'NEW' } },
          }, include: includeOrder });
          await enqueue(tx, order, 'CREATED');
          return view(order);
        });
      } catch (error) {
        if (errorCode(error) === 'P2002') {
          const existing = await database.order.findUnique({ where, include: includeOrder });
          if (existing) return sameRequest(existing, hash);
        }
        throw error;
      }
    },
    async get(user, id, staff) {
      assertStaff(user, staff);
      const order = await database.order.findFirst({ where: { id, ...(staff ? {} : { userId: user.id }) }, include: includeOrder });
      if (!order) throw new DomainError(404, 'ORDER_NOT_FOUND', 'Заказ не найден.');
      return view(order);
    },
    async list(user, staff, cursor, status) {
      assertStaff(user, staff);
      const rows = await database.order.findMany({ where: { ...(staff ? {} : { userId: user.id }),
        ...(cursor === undefined ? {} : { number: { lt: cursor } }),
        ...(status === 'active' ? { status: { notIn: ['COMPLETED', 'CANCELLED'] } } : status ? { status } : {}),
      }, include: includeOrder, orderBy: { number: 'desc' }, take: 21 });
      const orders = rows.slice(0, 20).map(view);
      return { orders, nextCursor: rows.length > 20 ? String(orders.at(-1)!.number) : null };
    },
    async change(user, id, input, staff) {
      assertStaff(user, staff);
      return transaction(async (tx) => {
        const order = await tx.order.findFirst({ where: { id, ...(staff ? {} : { userId: user.id }) }, include: includeOrder });
        if (!order) throw new DomainError(404, 'ORDER_NOT_FOUND', 'Заказ не найден.');
        if (order.version !== input.version) throw new DomainError(409, 'ORDER_CHANGED', 'Заказ уже изменён. Обновите его перед следующим действием.');
        if (!canChangeOrder(order.status, input.status, staff)) throw new DomainError(409, 'INVALID_TRANSITION', 'Этот переход статуса больше недоступен.');
        const reason = input.reason.trim();
        if (reason.length > 500 || (staff && input.status === 'CANCELLED' && !reason)) throw new DomainError(400, 'REASON_REQUIRED', 'Укажите причину отмены, до 500 символов.');
        const updated = await tx.order.updateMany({ where: { id, version: input.version, status: order.status },
          data: { status: input.status, version: { increment: 1 }, cancellationReason: input.status === 'CANCELLED' ? reason || 'Отменён клиентом' : null } });
        if (updated.count !== 1) throw new DomainError(409, 'ORDER_CHANGED', 'Заказ уже изменён. Обновите его.');
        await tx.orderEvent.create({ data: { orderId: id, actorId: user.id, fromStatus: order.status, toStatus: input.status, reason: reason || null } });
        const result = await tx.order.findUniqueOrThrow({ where: { id }, include: includeOrder });
        if (input.status === 'READY') await enqueue(tx, result, 'READY');
        return view(result);
      });
    },
  };
}
