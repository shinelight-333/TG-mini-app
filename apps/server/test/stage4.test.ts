import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { applyMenuChange, categories, demoMenu, isMenuChange, isProductOrderable, modifierGroups, productDraft, repeatPreview } from '@coffee-grounds/shared';
import type { Catalog, CreateOrderInput, MenuSnapshot, OrderView, RepeatPreview } from '@coffee-grounds/shared';
import { createDemoApi, DEMO_KEY, demoNow } from '../../web/src/demo-store.ts';
import { createApp } from '../src/app.ts';
import { newSessionToken } from '../src/telegram-auth.ts';

const catalog = (): Catalog => structuredClone({ categories: [...categories], products: [...demoMenu], modifierGroups: [...modifierGroups] });
const command = (): CreateOrderInput => ({ idempotencyKey: randomUUID(), pickupAt: 'ASAP', comment: 'Демо', items: [
  { productId: 'cappuccino', variantId: 'cappuccino-250', optionIds: ['milk-regular', 'shot-none', 'syrup-none'], quantity: 2, expectedUnitPriceKopecks: 24000 },
] });
const memory = () => {
  const values = new Map<string, string>();
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); }, removeItem: (key: string) => { values.delete(key); } };
};
const json = (method: string, body: unknown) => ({ method, body: JSON.stringify(body) });

test('menu validation bounds prices and rejects injected fields and foreign variants', () => {
  const product = productDraft(demoMenu[0]);
  const change = { revision: 'current', kind: 'product' as const, product };
  assert.equal(isMenuChange(change), true);
  for (const price of [-1, 1.5, 1_000_001, NaN]) assert.equal(isMenuChange({ ...change, product: { ...product, variants: [{ ...product.variants[0], priceKopecks: price }] } }), false);
  assert.equal(isMenuChange({ ...change, admin: true }), false);
  assert.throws(() => applyMenuChange(catalog(), { ...change, product: { ...product, variants: [{ ...product.variants[0]!, id: 'latte-300' }] } }, randomUUID));
  assert.throws(() => applyMenuChange(catalog(), { ...change, product: { ...product, variants: [product.variants[0]!] } }, randomUUID));
});

test('menu edits preserve the input and mark products unavailable if all required options are off', () => {
  const source = catalog();
  const original = JSON.stringify(source);
  const product = productDraft(source.products[0]); product.name = 'Новое название';
  const edited = applyMenuChange(source, { kind: 'product', revision: 'one', product }, randomUUID);
  assert.equal(JSON.stringify(source), original);
  assert.equal(edited.products[0]?.name, 'Новое название');
  const milk = edited.modifierGroups.find((group) => group.id === 'milk')!;
  milk.options.forEach((option) => { option.available = false; });
  assert.equal(isProductOrderable(edited.products[0]!, edited), false);
});

test('repeat preview shows changed prices and unavailable selections without altering snapshots', () => {
  const items = command().items;
  const data = catalog(); data.products[0]!.variants[0]!.priceKopecks = 27000;
  assert.equal(repeatPreview(data, items).quote.hasPriceChanges, true);
  assert.equal(items[0]?.expectedUnitPriceKopecks, 24000);
  data.modifierGroups.find((group) => group.id === 'milk')!.options[0]!.available = false;
  assert.equal(repeatPreview(data, items).quote.valid, false);
});

test('browser demo persists one order on concurrent retries, changes status and repeats at current prices', async () => {
  const storage = memory();
  const api = createDemoApi(storage, () => demoNow(new Date('2026-11-13T23:00:00Z')));
  const input = command();
  const orders = await Promise.all(Array.from({ length: 4 }, () => api<OrderView>('/api/orders', json('POST', input))));
  assert.equal(new Set(orders.map((order) => order.id)).size, 1);
  const order = orders[0]!;
  const fresh = createDemoApi(storage);
  assert.equal((await fresh<OrderView>(`/api/orders/${order.id}`)).number, 1);
  await assert.rejects(api('/api/orders', json('POST', { ...input, comment: 'другой' })), { code: 'IDEMPOTENCY_CONFLICT' });
  const changed = await api<OrderView>(`/api/staff/orders/${order.id}/status`, json('PATCH', { status: 'ACCEPTED', version: 0, reason: '' }));
  await assert.rejects(api(`/api/orders/${order.id}/cancel`, json('POST', { version: changed.version })), { code: 'INVALID_TRANSITION' });
  const menu = await api<MenuSnapshot>('/api/staff/menu');
  const product = productDraft(menu.catalog.products[0]); product.variants[0]!.priceKopecks = 27000;
  await api('/api/staff/menu', json('PATCH', { kind: 'product', revision: menu.revision, product }));
  const repeat = await api<RepeatPreview>(`/api/orders/${order.id}/repeat`);
  assert.equal(repeat.quote.lines[0]?.unitPriceKopecks, 27000);
  assert.equal((await api<OrderView>(`/api/orders/${order.id}`)).items[0]?.unitPriceKopecks, 24000);
});

test('demo storage is isolated, never falls back to network and reports failed persistence', async (context) => {
  context.mock.method(globalThis, 'fetch', async () => { throw new Error('Network must never be used'); });
  const storage = memory(); storage.setItem('coffee-grounds:cart:v1:telegram:1001', 'unrelated');
  const api = createDemoApi(storage);
  await api('/api/orders', json('POST', command()));
  await assert.rejects(api('/api/auth/me'), { code: 'NOT_FOUND' });
  assert.equal(storage.getItem('coffee-grounds:cart:v1:telegram:1001'), 'unrelated');
  assert.equal((await createDemoApi(memory())<{ orders: OrderView[] }>('/api/orders')).orders.length, 0);
  storage.setItem(DEMO_KEY, '{invalid');
  await assert.rejects(api('/api/catalog'), { code: 'DEMO_STORAGE' });
  const blocked = createDemoApi({ ...memory(), setItem() { throw new Error('quota'); } });
  await assert.rejects(blocked('/api/orders', json('POST', command())), { code: 'DEMO_STORAGE' });
});

test('staff menu API requires authenticated staff and rejects extra identity fields', async (context) => {
  const customer = newSessionToken(); const staff = newSessionToken(); let mutations = 0;
  const app = await createApp({ logger: false, botToken: '', catalog: async () => catalog(),
    auth: { create: async () => { throw new Error('unused'); }, find: async (token) => token === customer || token === staff ? { id: 'test', telegramId: '1001', firstName: 'Test', isAdmin: token === staff } : null },
    menu: { get: async () => ({ catalog: catalog(), revision: 'test' }), update: async () => { mutations++; return { catalog: catalog(), revision: 'next' }; } } });
  context.after(() => app.close());
  assert.equal((await app.inject('/api/staff/menu')).statusCode, 401);
  assert.equal((await app.inject({ url: '/api/staff/menu', headers: { authorization: `Bearer ${customer}` } })).statusCode, 403);
  const payload = { kind: 'product', revision: 'test', product: productDraft(demoMenu[0]) };
  assert.equal((await app.inject({ method: 'PATCH', url: '/api/staff/menu', headers: { authorization: `Bearer ${staff}` }, payload: { ...payload, userId: 'other' } })).statusCode, 400);
  assert.equal(mutations, 0);
  assert.equal((await app.inject({ method: 'PATCH', url: '/api/staff/menu', headers: { authorization: `Bearer ${staff}` }, payload })).statusCode, 200);
  assert.equal(mutations, 1);
});
