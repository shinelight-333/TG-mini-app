import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { categories, demoMenu, modifierGroups, isCartItems, quoteCart, cartKey } from '@coffee-grounds/shared';
import type { Catalog, CartItem } from '@coffee-grounds/shared';
import { createApp } from '../src/app.ts';
import { verifyTelegramInitData, hashSessionToken, bearerToken, newSessionToken } from '../src/telegram-auth.ts';
import { decodeCart, storageKey } from '../../web/src/cart-storage.ts';
import { createAuthStore } from '../src/auth-store.ts';
import type { PrismaClient } from '../src/generated/prisma/client.ts';

const catalog = (): Catalog => ({ categories: categories.map((entry) => ({ ...entry })),
  products: structuredClone([...demoMenu]), modifierGroups: structuredClone([...modifierGroups]) });
const item = (): CartItem => ({ productId: 'cappuccino', variantId: demoMenu[0]!.variants[0]!.id,
  optionIds: ['milk-oat', 'syrup-vanilla', 'shot-extra'], quantity: 2, expectedUnitPriceKopecks: 40000 });
const token = '123456:TEST_ONLY_FAKE_BOT_TOKEN';
const now = 1_800_000_000;
function signedData(entries: Record<string, string> = {}, time = now) {
  const params = new URLSearchParams({ auth_date: String(time), query_id: 'test-query',
    user: JSON.stringify({ id: 123456789, first_name: 'Тест', username: 'test_user' }), ...entries });
  const secret = createHmac('sha256', 'WebAppData').update(token).digest();
  const fields = [...params].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([key, value]) => `${key}=${value}`).join('\n');
  params.set('hash', createHmac('sha256', secret).update(fields).digest('hex'));
  return params.toString();
}

test('price comes from catalog, including every selected option and quantity', () => {
  const input = { ...item(), expectedUnitPriceKopecks: 1 };
  const quote = quoteCart(catalog(), [input]);
  assert.equal(quote.lines[0]?.unitPriceKopecks, 40000);
  assert.equal(quote.totalKopecks, 80000);
  assert.equal(quote.hasPriceChanges, true);
  assert.equal(quote.valid, true);
});

test('unavailable products, variants and options prevent a confirmed total', () => {
  for (const target of ['product', 'variant', 'option']) {
    const data = catalog();
    if (target === 'product') data.products[0]!.available = false;
    if (target === 'variant') data.products[0]!.variants[0]!.available = false;
    if (target === 'option') data.modifierGroups[0]!.options.find((option) => option.id === 'milk-oat')!.available = false;
    const quote = quoteCart(data, [item()]);
    assert.equal(quote.valid, false, target);
    assert.equal(quote.totalKopecks, null, target);
  }
});

test('foreign size, missing group, duplicate and foreign options are rejected', () => {
  const invalid = [
    { ...item(), variantId: 'missing' },
    { ...item(), variantId: demoMenu[1]!.variants[0]!.id },
    { ...item(), optionIds: ['milk-oat', 'shot-extra'] },
    { ...item(), optionIds: ['milk-oat', 'milk-regular', 'shot-extra'] },
    { ...item(), optionIds: ['milk-oat', 'syrup-vanilla', 'unknown'] },
    { ...item(), optionIds: ['milk-oat', 'syrup-vanilla', 'shot-extra', 'shot-extra'] },
  ];
  for (const row of invalid) assert.equal(quoteCart(catalog(), [row]).valid, false);
});

test('request limits and unknown client price fields cannot bypass validation', () => {
  for (const value of [null, {}, [{ ...item(), price: 1 }], [{ ...item(), quantity: '2' }],
    [{ ...item(), quantity: 0 }], [{ ...item(), quantity: 21 }], [{ ...item(), quantity: 1.5 }],
    [{ ...item(), expectedUnitPriceKopecks: -1 }], [item(), item()], Array.from({ length: 51 }, item)]) {
    assert.equal(isCartItems(value), false);
  }
  assert.equal(isCartItems([item()]), true);
});

test('cart key ignores option order and persisted cart rejects corruption', () => {
  assert.equal(cartKey(item()), cartKey({ ...item(), optionIds: [...item().optionIds].reverse() }));
  assert.deepEqual(decodeCart(JSON.stringify({ version: 1, items: [item()] })), [item()]);
  assert.deepEqual(decodeCart(null), []);
  for (const raw of ['{', '{}', '{"version":2,"items":[]}', JSON.stringify({ version: 1, items: [item(), item()] })]) {
    assert.throws(() => decodeCart(raw));
  }
  assert.notEqual(storageKey('demo'), storageKey('telegram:123456789'));
});

test('valid Telegram HMAC supports unicode and signature field', () => {
  assert.deepEqual(verifyTelegramInitData(signedData({ signature: 'signed-by-telegram' }), token, now),
    { id: 123456789, firstName: 'Тест', username: 'test_user' });
});

test('forged, stale, future, duplicate, malformed or wrong-bot Telegram data fails closed', () => {
  const good = signedData();
  const modified = new URLSearchParams(good);
  modified.set('user', JSON.stringify({ id: 999, first_name: 'Attacker' }));
  const invalid = [modified.toString(), `${good}&auth_date=${now}`, signedData({}, now - 301),
    signedData({}, now + 31), signedData({ user: 'null' }), signedData({ user: '{' }),
    signedData({ user: JSON.stringify({ id: '123', first_name: 'Fake' }) }),
    signedData({ hash: 'bad' }), 'hash=00', ''];
  for (const data of invalid) assert.equal(verifyTelegramInitData(data, token, now), null);
  assert.equal(verifyTelegramInitData(good, 'wrong-token', now), null);
  assert.equal(verifyTelegramInitData(signedData({}, now - 300), token, now)?.id, 123456789);
});

test('session tokens have strict bearer format and are hashed before storage', () => {
  const session = newSessionToken();
  assert.equal(bearerToken(`Bearer ${session}`), session);
  assert.equal(bearerToken(`Bearer ${session} trailing`), null);
  assert.equal(bearerToken('Bearer user-id'), null);
  assert.equal(hashSessionToken(session).length, 64);
  assert.notEqual(hashSessionToken(session), session);
  assert.notEqual(newSessionToken(), session);
});

test('session store persists only token hash and refuses expired sessions', async () => {
  const user = { id: 'user-1', telegramId: 123456789n, firstName: 'Тест' };
  let saved: { tokenHash: string; userId: string; expiresAt: Date } | undefined;
  const fakeDatabase = {
    user: { upsert: async () => user },
    authSession: {
      deleteMany: async () => ({ count: 0 }),
      create: async ({ data }: { data: NonNullable<typeof saved> }) => { saved = data; return data; },
      findUnique: async ({ where }: { where: { tokenHash: string } }) =>
        saved?.tokenHash === where.tokenHash ? { ...saved, user } : null,
    },
    async $transaction<T>(operation: (tx: unknown) => Promise<T>) { return operation(fakeDatabase); },
  };
  const store = createAuthStore(fakeDatabase as unknown as PrismaClient, new Set(['123456789']));
  const login = await store.create({ id: 123456789, firstName: 'Тест', username: null });
  assert.equal(saved?.tokenHash, hashSessionToken(login.token));
  assert.equal(JSON.stringify(saved).includes(login.token), false);
  assert.equal((await store.find(login.token))?.isAdmin, true);
  assert.equal((await store.find(login.token))?.telegramId, '123456789');
  assert.equal(await store.find(newSessionToken()), null);
  saved!.expiresAt = new Date(Date.now() - 1);
  assert.equal(await store.find(login.token), null);
});

test('API enforces auth, catalog prices, unknown fields and demo isolation', async (context) => {
  let created = 0;
  let searched = 0;
  const app = await createApp({ logger: false, botToken: token, catalog: async () => catalog(),
    auth: { async create(identity) { created++; return { token: newSessionToken(), expiresAt: new Date().toISOString(),
      user: { id: 'test', telegramId: String(identity.id), firstName: identity.firstName, isAdmin: false } }; },
    async find() { searched++; return null; } } });
  context.after(() => app.close());
  assert.equal((await app.inject('/api/catalog')).statusCode, 200);
  const quote = await app.inject({ method: 'POST', url: '/api/cart/quote', payload: { items: [{ ...item(), expectedUnitPriceKopecks: 1 }] } });
  assert.equal(quote.statusCode, 200);
  assert.equal(quote.json().totalKopecks, 80000);
  assert.equal(created, 0, 'public catalog and quotes must not create users');
  assert.equal((await app.inject('/api/auth/me')).statusCode, 401);
  assert.equal(searched, 0, 'missing credentials must not query sessions');
  for (const payload of [{ items: [item()], total: 1 }, { items: [{ ...item(), unitPriceKopecks: 1 }] }, { items: [item(), item()] }]) {
    assert.equal((await app.inject({ method: 'POST', url: '/api/cart/quote', payload })).statusCode, 400);
  }
  assert.equal((await app.inject({ method: 'POST', url: '/api/auth/telegram', payload: { initData: signedData(), admin: true } })).statusCode, 400);
  assert.equal((await app.inject({ method: 'POST', url: '/api/auth/telegram', payload: { initData: 'forged' } })).statusCode, 401);
  assert.equal(created, 0);
  const login = await app.inject({ method: 'POST', url: '/api/auth/telegram', payload: { initData: signedData({}, Math.floor(Date.now() / 1000)) } });
  assert.equal(login.statusCode, 200);
  assert.equal(login.json().user.isAdmin, false);
  assert.equal(login.headers['cache-control'], 'no-store');
  assert.equal(created, 1);
  assert.equal((await app.inject({ url: '/api/auth/me', headers: { authorization: `Bearer ${newSessionToken()}` } })).statusCode, 401);
});

test('unconfigured Telegram auth, unavailable catalog and rate limits are explicit', async (context) => {
  const app = await createApp({ logger: false, botToken: '', catalog: async () => { throw new Error('DO_NOT_EXPOSE_DATABASE_SECRET'); },
    auth: { create: async () => { throw new Error('unused'); }, find: async () => null } });
  context.after(() => app.close());
  const catalogResponse = await app.inject('/api/catalog');
  assert.equal(catalogResponse.statusCode, 500);
  assert.equal(catalogResponse.body.includes('DO_NOT_EXPOSE'), false);
  const login = () => app.inject({ method: 'POST', url: '/api/auth/telegram', payload: { initData: 'demo' } });
  assert.equal((await login()).statusCode, 503);
  let limited = false;
  for (let i = 0; i < 11; i++) if ((await login()).statusCode === 429) limited = true;
  assert.equal(limited, true);
});
