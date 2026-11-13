import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canChangeOrder, canonicalOrder, isCreateOrderInput, orderStatuses } from '@coffee-grounds/shared';
import type { CreateOrderInput } from '@coffee-grounds/shared';
import { getPickupOptions } from '../src/pickup.ts';
import { DeliveryError, notificationRetry } from '../src/notifications.ts';
import { createApp } from '../src/app.ts';
import type { OrderService } from '../src/orders.ts';
import { newSessionToken } from '../src/telegram-auth.ts';
import { orderContentsMessage } from '../src/order-message.ts';

const input = (): CreateOrderInput => ({ idempotencyKey: '00000000-0000-4000-8000-000000000001', pickupAt: 'ASAP', comment: '',
  items: [{ productId: 'cappuccino', variantId: 'cappuccino-250', optionIds: ['milk-regular', 'shot-none', 'syrup-none'], quantity: 1, expectedUnitPriceKopecks: 24000 }] });

test('Moscow shop hours have exact boundaries independent of host timezone', () => {
  assert.equal(getPickupOptions(new Date('2026-11-13T04:59:59.999Z')).acceptingOrders, false);
  assert.equal(getPickupOptions(new Date('2026-11-13T05:00:00.000Z')).slots[0]?.label, '08:15');
  assert.deepEqual(getPickupOptions(new Date('2026-11-13T17:30:00.000Z')).slots.map((slot) => slot.label), ['20:45', '21:00']);
  assert.equal(getPickupOptions(new Date('2026-11-13T17:30:01.000Z')).acceptingOrders, false);
  assert.equal(getPickupOptions(new Date('2026-11-13T21:30:00.000Z')).acceptingOrders, false);
});

test('pickup slots respect preparation time, quarter hours and local date', () => {
  assert.equal(getPickupOptions(new Date('2026-11-13T07:07:00Z')).slots[0]?.label, '10:30');
  assert.equal(getPickupOptions(new Date('2026-11-13T07:15:00.001Z')).slots[0]?.label, '10:45');
  for (const hour of [5, 8, 12, 17]) {
    const now = new Date(`2026-11-13T${String(hour).padStart(2, '0')}:22:12.123Z`);
    const options = getPickupOptions(now);
    for (const slot of options.slots) {
      assert.ok(Date.parse(slot.value) - now.getTime() >= 15 * 60_000);
      assert.equal(new Date(slot.value).getUTCMinutes() % 15, 0);
      assert.ok(slot.value <= '2026-11-13T18:00:00.000Z');
      assert.ok(slot.value.startsWith('2026-11-13'));
    }
  }
});

test('all customer and staff transitions are explicitly bounded', () => {
  const allowed = new Set(['NEW:ACCEPTED', 'ACCEPTED:PREPARING', 'PREPARING:READY', 'READY:COMPLETED',
    'NEW:CANCELLED', 'ACCEPTED:CANCELLED', 'PREPARING:CANCELLED', 'READY:CANCELLED']);
  for (const from of orderStatuses) for (const to of orderStatuses) {
    assert.equal(canChangeOrder(from, to, true), allowed.has(`${from}:${to}`));
    assert.equal(canChangeOrder(from, to, false), from === 'NEW' && to === 'CANCELLED');
  }
});

test('order validation refuses injected user, payment, status and malformed data', () => {
  assert.equal(isCreateOrderInput(input()), true);
  for (const value of [{ ...input(), userId: 'other' }, { ...input(), status: 'READY' }, { ...input(), paid: true },
    { ...input(), items: [] }, { ...input(), comment: 'x'.repeat(501) }, { ...input(), pickupAt: 'tomorrow' },
    { ...input(), idempotencyKey: 'same-key' }, { ...input(), items: [{ ...input().items[0], quantity: '1' }] }]) {
    assert.equal(isCreateOrderInput(value), false);
  }
});

test('request fingerprint is stable across JSON key, item and modifier order', () => {
  const a = input();
  a.comment = '  без крышки  ';
  a.items.push({ productId: 'espresso', variantId: 'espresso-40', quantity: 1, expectedUnitPriceKopecks: 16000, optionIds: [] });
  const b = { comment: 'без крышки', pickupAt: a.pickupAt, idempotencyKey: a.idempotencyKey,
    items: a.items.map((item) => ({ quantity: item.quantity, optionIds: [...item.optionIds].reverse(), variantId: item.variantId,
      expectedUnitPriceKopecks: item.expectedUnitPriceKopecks, productId: item.productId })).reverse() };
  assert.equal(JSON.stringify(canonicalOrder(a)), JSON.stringify(canonicalOrder(b)));
  b.items[0]!.quantity++;
  assert.notEqual(JSON.stringify(canonicalOrder(a)), JSON.stringify(canonicalOrder(b)));
});

test('notification retries honor Telegram retry_after and stop on permanent errors or attempt five', () => {
  const now = new Date('2026-11-13T07:00:00Z');
  assert.equal(notificationRetry(1, new DeliveryError('NETWORK'), now).failed, false);
  assert.equal(notificationRetry(2, new DeliveryError('TELEGRAM_429', false, 90), now).nextAttemptAt.getTime() - now.getTime(), 90_000);
  assert.equal(notificationRetry(1, new DeliveryError('TELEGRAM_403', true), now).failed, true);
  assert.equal(notificationRetry(5, new DeliveryError('NETWORK'), now).failed, true);
});

test('notification contents include the purchased options and leave room within Telegram message limits', () => {
  const item = { name: 'Капучино', variant: '250 мл', modifiers: ['Овсяное молоко', 'Ваниль'], quantity: 2, unitPriceKopecks: 30000, totalKopecks: 60000 };
  const message = orderContentsMessage([item]);
  for (const text of ['Капучино × 2', '250 мл', 'Овсяное молоко', 'Ваниль', '600']) assert.ok(message.includes(text));
  const large = orderContentsMessage(Array.from({ length: 50 }, () => ({ ...item, name: '☕'.repeat(1000) })));
  assert.ok(large.length < 3000);
  assert.ok(large.includes('Полный состав — в приложении.'));
});

test('order routes require a real session and staff privileges, reject client identity fields', async (context) => {
  let called = 0;
  const session = newSessionToken();
  const service: OrderService = { repeat: async () => { called++; throw new Error('should not reach'); }, create: async () => { called++; throw new Error('should not reach'); },
    get: async () => { called++; throw new Error('should not reach'); }, list: async () => { called++; return { orders: [], nextCursor: null }; },
    change: async () => { called++; throw new Error('should not reach'); } };
  const app = await createApp({ logger: false, botToken: '', catalog: async () => ({ categories: [], products: [], modifierGroups: [] }), orders: service,
    auth: { create: async () => { throw new Error('unused'); }, find: async (token) => token === session
      ? { id: 'customer', telegramId: '1001', firstName: 'Test', isAdmin: false } : null } });
  context.after(() => app.close());
  assert.equal((await app.inject({ method: 'POST', url: '/api/orders', payload: input() })).statusCode, 401);
  assert.equal((await app.inject('/api/staff/orders')).statusCode, 401);
  const headers = { authorization: `Bearer ${session}` };
  assert.equal((await app.inject({ url: '/api/staff/orders', headers })).statusCode, 403);
  assert.equal((await app.inject({ method: 'PATCH', url: '/api/staff/orders/other/status', headers, payload: { version: 0, status: 'READY', reason: '' } })).statusCode, 403);
  assert.equal((await app.inject({ method: 'POST', url: '/api/orders', headers, payload: { ...input(), userId: 'other' } })).statusCode, 400);
  assert.equal((await app.inject({ method: 'POST', url: '/api/orders/other/cancel', headers, payload: { version: 0, status: 'READY' } })).statusCode, 400);
  assert.equal(called, 0);
  assert.equal((await app.inject({ url: '/api/orders', headers })).statusCode, 200);
  assert.equal(called, 1);
});
