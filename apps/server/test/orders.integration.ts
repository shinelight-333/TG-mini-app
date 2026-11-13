import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.ts';
import { categories, demoMenu, modifierGroups, productDraft } from '@coffee-grounds/shared';
import type { CreateOrderInput } from '@coffee-grounds/shared';
import type { SessionUser } from '../src/auth-store.ts';
import { createOrderService } from '../src/orders.ts';
import { deliverNextNotification, DeliveryError } from '../src/notifications.ts';
import '../src/env.ts';
import { createMenuAdminService } from '../src/menu-admin.ts';

const url = process.env.TEST_DATABASE_URL;
if (!url || new URL(url).pathname !== '/coffee_grounds_stage3_test') throw new Error('Integration tests require the isolated coffee_grounds_stage3_test database.');
const database = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
const adminIds = new Set(['1002']);
const customer: SessionUser = { id: 'test-customer', telegramId: '1001', firstName: 'Test customer', isAdmin: false };
const staff: SessionUser = { id: 'test-staff', telegramId: '1002', firstName: 'Test staff', isAdmin: true };
const outsider: SessionUser = { id: 'test-other', telegramId: '1003', firstName: 'Other', isAdmin: false };
let clock = new Date('2026-11-13T07:07:00Z');
const service = createOrderService(database, adminIds, () => clock);
const menuService = createMenuAdminService(database, adminIds);
const input = (): CreateOrderInput => ({ idempotencyKey: randomUUID(), pickupAt: 'ASAP', comment: 'Test only',
  items: [{ productId: demoMenu[0]!.id, variantId: demoMenu[0]!.variants[0]!.id, optionIds: ['milk-regular', 'shot-none', 'syrup-none'], quantity: 2, expectedUnitPriceKopecks: 24000 }] });

before(async () => {
  // The database name guard above is mandatory: this fixture owns only this disposable test database.
  await database.$executeRawUnsafe('TRUNCATE TABLE "Category", "ModifierGroup", "User" RESTART IDENTITY CASCADE');
  for (const [position, category] of categories.entries()) await database.category.create({ data: { id: category.id, name: category.name, position } });
  for (const group of modifierGroups) await database.modifierGroup.create({ data: { id: group.id, name: group.name,
    options: { create: group.options.map((option, position) => ({ id: option.id, name: option.name, priceKopecks: option.priceKopecks, position })) } } });
  const product = demoMenu[0]!;
  await database.product.create({ data: { id: product.id, categoryId: product.categoryId, name: product.name, description: product.description,
    ingredients: product.ingredients, art: product.art, position: 0,
    variants: { create: product.variants.map((variant, position) => ({ id: variant.id, label: variant.label, priceKopecks: variant.priceKopecks, position })) },
    modifiers: { create: product.modifierGroupIds.map((groupId) => ({ groupId })) } } });
});
beforeEach(async () => {
  await database.$executeRawUnsafe('TRUNCATE TABLE "User" RESTART IDENTITY CASCADE');
  await database.user.createMany({ data: [customer, staff, outsider].map((user) => ({ id: user.id, telegramId: BigInt(user.telegramId), firstName: user.firstName, canMessage: true })) });
  await database.product.update({ where: { id: 'cappuccino' }, data: { available: true, name: 'Капучино' } });
  await database.productVariant.update({ where: { id: input().items[0]!.variantId }, data: { priceKopecks: 24000 } });
  await database.productVariant.updateMany({ data: { available: true } });
  for (const group of modifierGroups) for (const option of group.options) await database.modifierOption.update({ where: { id: option.id }, data: { available: true, priceKopecks: option.priceKopecks } });
  clock = new Date('2026-11-13T07:07:00Z');
});
after(() => database.$disconnect());

test('concurrent duplicate submission creates one order, one snapshot and one pair of outbox tasks', async () => {
  const command = input();
  const results = await Promise.all(Array.from({ length: 5 }, () => service.create(customer, command)));
  assert.equal(new Set(results.map((order) => order.id)).size, 1);
  assert.equal(await database.order.count(), 1);
  assert.equal(await database.orderItem.count(), 1);
  assert.equal(await database.orderEvent.count(), 1);
  assert.equal(await database.notification.count(), 2);
  assert.equal(results[0]?.totalKopecks, 48000);
  assert.equal(results[0]?.pickupAt, '2026-11-13T07:30:00.000Z');
  await assert.rejects(service.create(customer, { ...command, comment: 'Different' }), { code: 'IDEMPOTENCY_CONFLICT' });
  clock = new Date('2026-11-13T22:00:00Z');
  assert.equal((await service.create(customer, command)).id, results[0]!.id, 'retry must succeed even after the shop closes');
});

test('changed prices and availability reject new orders, while saved snapshots remain intact', async () => {
  const command = input();
  const order = await service.create(customer, command);
  await database.productVariant.update({ where: { id: command.items[0]!.variantId }, data: { priceKopecks: 27000 } });
  await database.product.update({ where: { id: 'cappuccino' }, data: { name: 'Changed name' } });
  await assert.rejects(service.create(customer, input()), { code: 'CART_CHANGED' });
  const saved = await service.get(customer, order.id, false);
  assert.equal(saved.items[0]?.name, 'Капучино'); assert.equal(saved.totalKopecks, 48000);
  await database.product.update({ where: { id: 'cappuccino' }, data: { available: false } });
  await assert.rejects(service.create(customer, input()), { code: 'CART_CHANGED' });
  assert.equal(await database.order.count(), 1);
  assert.equal(await database.notification.count(), 2);
});

test('ownership, staff roles, cancellation reasons and version races are enforced in PostgreSQL', async () => {
  const order = await service.create(customer, input());
  await assert.rejects(service.get(outsider, order.id, false), { code: 'ORDER_NOT_FOUND' });
  await assert.rejects(service.get({ ...outsider, isAdmin: true }, order.id, true), { code: 'FORBIDDEN' });
  await assert.rejects(service.change(staff, order.id, { version: 0, status: 'CANCELLED', reason: '' }, true), { code: 'REASON_REQUIRED' });
  const outcomes = await Promise.allSettled([
    service.change(staff, order.id, { version: 0, status: 'ACCEPTED', reason: '' }, true),
    service.change(customer, order.id, { version: 0, status: 'CANCELLED', reason: '' }, false),
  ]);
  assert.equal(outcomes.filter((result) => result.status === 'fulfilled').length, 1);
  assert.equal((await service.get(customer, order.id, false)).version, 1);
  assert.equal(await database.orderEvent.count(), 2);
});

test('full lifecycle emits readiness once and terminal states cannot be reopened', async () => {
  let order = await service.create(customer, input());
  for (const status of ['ACCEPTED', 'PREPARING', 'READY', 'COMPLETED'] as const) {
    order = await service.change(staff, order.id, { version: order.version, status, reason: '' }, true);
    if (status === 'ACCEPTED') await assert.rejects(service.change(customer, order.id, { version: order.version, status: 'CANCELLED', reason: '' }, false), { code: 'INVALID_TRANSITION' });
  }
  assert.equal(order.status, 'COMPLETED');
  assert.equal(await database.notification.count({ where: { kind: 'CUSTOMER_READY' } }), 1);
  assert.equal(await database.orderEvent.count(), 5);
  await assert.rejects(service.change(staff, order.id, { version: order.version, status: 'CANCELLED', reason: 'Too late' }, true), { code: 'INVALID_TRANSITION' });
});

test('lease claims are exclusive, delivery retries persist and permission revocation prevents sends', async () => {
  await service.create(customer, input());
  let sent = 0;
  const send = async () => { sent++; return sent; };
  await Promise.all([deliverNextNotification(database, send, adminIds), deliverNextNotification(database, send, adminIds)]);
  assert.equal(sent, 2); assert.equal(await database.notification.count({ where: { status: 'SENT' } }), 2);
  await service.create(customer, input());
  await database.user.updateMany({ data: { canMessage: false } });
  await deliverNextNotification(database, send, adminIds);
  await deliverNextNotification(database, send, adminIds);
  assert.equal(sent, 2);
  assert.equal(await database.notification.count({ where: { lastErrorCode: 'PERMISSION_REVOKED' } }), 2);
});

test('temporary delivery failures retry, permanent failures stop, expired leases recover', async () => {
  await service.create(customer, input());
  await database.notification.deleteMany({ where: { kind: 'STAFF_NEW' } });
  await deliverNextNotification(database, async () => { throw new DeliveryError('TELEGRAM_429', false, 30); }, adminIds);
  let notification = await database.notification.findFirstOrThrow();
  assert.equal(notification.status, 'PENDING'); assert.equal(notification.attempts, 1);
  assert.ok(notification.nextAttemptAt.getTime() >= Date.now() + 28_000);
  await database.notification.update({ where: { id: notification.id }, data: { nextAttemptAt: new Date(0), lockedUntil: new Date(0), lockedBy: 'crashed-worker' } });
  await deliverNextNotification(database, async () => { throw new DeliveryError('TELEGRAM_403', true); }, adminIds);
  notification = await database.notification.findFirstOrThrow();
  assert.equal(notification.status, 'FAILED'); assert.equal(notification.attempts, 2);
  assert.equal((await database.user.findUniqueOrThrow({ where: { id: customer.id } })).canMessage, false);
});

test('menu service refuses forged staff access, creates products and preserves existing variants', async () => {
  await assert.rejects(menuService.get({ ...outsider, isAdmin: true }), { code: 'FORBIDDEN' });
  const before = await menuService.get(staff);
  const product = productDraft(undefined, 'desserts'); product.name = 'Тестовый десерт'; product.variants[0]!.label = '1 шт.';
  const after = await menuService.update(staff, { kind: 'product', revision: before.revision, product });
  assert.equal(after.catalog.products.length, before.catalog.products.length + 1);
  const created = after.catalog.products.find((entry) => entry.name === product.name)!;
  assert.equal(created.variants.length, 1);
  await assert.rejects(menuService.update(customer, { kind: 'product', revision: after.revision, product }), { code: 'FORBIDDEN' });
  const foreign = productDraft(after.catalog.products.find((entry) => entry.id === 'cappuccino')!);
  foreign.variants[0]!.id = created.variants[0]!.id;
  await assert.rejects(menuService.update(staff, { kind: 'product', revision: after.revision, product: foreign }), { code: 'INVALID_MENU' });
  assert.equal((await menuService.get(staff)).revision, after.revision);
});

test('concurrent menu edits produce one success and reject the stale editor', async () => {
  const before = await menuService.get(staff);
  const option = before.catalog.modifierGroups.find((group) => group.id === 'milk')!.options[0]!;
  const outcomes = await Promise.allSettled([1000, 2000].map((priceKopecks) => menuService.update(staff,
    { kind: 'option', revision: before.revision, option: { id: option.id, name: option.name, priceKopecks, available: true } })));
  assert.equal(outcomes.filter((outcome) => outcome.status === 'fulfilled').length, 1);
  assert.equal(outcomes.filter((outcome) => outcome.status === 'rejected').length, 1);
});

test('repeat is scoped to the owner and reports edited prices and disabled options without changing history', async () => {
  const order = await service.create(customer, input());
  await assert.rejects(service.repeat(outsider, order.id), { code: 'ORDER_NOT_FOUND' });
  const before = await menuService.get(staff);
  const product = productDraft(before.catalog.products.find((entry) => entry.id === 'cappuccino')!);
  product.name = 'Новое имя'; product.variants[0]!.priceKopecks = 28000;
  const after = await menuService.update(staff, { kind: 'product', revision: before.revision, product });
  const repeat = await service.repeat(customer, order.id);
  assert.equal(repeat.quote.hasPriceChanges, true); assert.equal(repeat.quote.lines[0]?.unitPriceKopecks, 28000);
  await menuService.update(staff, { kind: 'option', revision: after.revision, option: { id: 'milk-regular', name: 'Обычное', priceKopecks: 0, available: false } });
  assert.equal((await service.repeat(customer, order.id)).quote.valid, false);
  const saved = await service.get(customer, order.id, false);
  assert.equal(saved.items[0]?.name, 'Капучино'); assert.equal(saved.totalKopecks, 48000);
});
