import { useCallback, useEffect, useState } from 'react';
import { cartKey, isCartItems, MAX_CART_LINES, MAX_QUANTITY } from '@coffee-grounds/shared';
import type { CartItem } from '@coffee-grounds/shared';
import { decodeCart, storageKey } from './cart-storage.ts';

interface CartState { scope: string | null; items: CartItem[]; warning: string; completedOrders: string[] }
export function useCart(scope: string | null) {
  const [state, setState] = useState<CartState>({ scope: null, items: [], warning: '', completedOrders: [] });
  useEffect(() => {
    if (!scope) { setState({ scope: null, items: [], warning: '', completedOrders: [] }); return; }
    try {
      const raw = localStorage.getItem(storageKey(scope));
      const items = decodeCart(raw);
      const saved = raw ? JSON.parse(raw) as { completedOrders?: unknown } : {};
      const completedOrders = Array.isArray(saved.completedOrders) ? saved.completedOrders.filter((id): id is string => typeof id === 'string' && id.length <= 128).slice(-30) : [];
      setState({ scope, items, warning: '', completedOrders });
    } catch { setState({ scope, items: [], completedOrders: [], warning: 'Не удалось восстановить корзину. Можно собрать её заново.' }); }
  }, [scope]);
  useEffect(() => {
    if (!scope || state.scope !== scope) return;
    try { localStorage.setItem(storageKey(scope), JSON.stringify({ version: 1, items: state.items, completedOrders: state.completedOrders })); }
    catch { setState((current) => current.warning ? current : { ...current, warning: 'Браузер не сохраняет корзину. После закрытия она может пропасть.' }); }
  }, [scope, state.scope, state.items, state.completedOrders]);
  const ready = Boolean(scope && state.scope === scope);
  const items = ready ? state.items : [];
  const add = (item: CartItem): string | null => {
    if (!ready) return 'Дождитесь завершения входа.';
    const key = cartKey(item);
    const existing = items.find((entry) => cartKey(entry) === key);
    if (existing && existing.quantity + item.quantity > MAX_QUANTITY) return `В одной позиции можно добавить до ${MAX_QUANTITY} штук.`;
    if (!existing && items.length >= MAX_CART_LINES) return `В корзине может быть до ${MAX_CART_LINES} разных позиций.`;
    setState((current) => ({ ...current, items: existing
      ? current.items.map((entry) => cartKey(entry) === key ? { ...entry, quantity: entry.quantity + item.quantity } : entry)
      : [...current.items, item] }));
    return null;
  };
  const update = useCallback((key: string, quantity: number) => {
    setState((current) => ({ ...current, items: quantity <= 0 ? current.items.filter((item) => cartKey(item) !== key)
      : current.items.map((item) => cartKey(item) === key ? { ...item, quantity: Math.min(MAX_QUANTITY, quantity) } : item) }));
  }, []);
  const acceptPrices = (prices: ReadonlyMap<string, number>) => setState((current) => ({ ...current,
    items: current.items.map((item) => ({ ...item, expectedUnitPriceKopecks: prices.get(cartKey(item)) ?? item.expectedUnitPriceKopecks })) }));
  const complete = (orderId: string, submitted: CartItem[]) => {
    if (!scope || !ready) throw new Error('Корзина ещё загружается.');
    // Commit the reduced cart and receipt together before clearing the pending request.
    const raw = localStorage.getItem(storageKey(scope));
    const currentItems = decodeCart(raw);
    const saved = raw ? JSON.parse(raw) as { completedOrders?: unknown } : {};
    const completedOrders = Array.isArray(saved.completedOrders) ? saved.completedOrders.filter((id): id is string => typeof id === 'string').slice(-30) : [];
    if (completedOrders.includes(orderId)) return;
    const remaining = currentItems.flatMap((item) => {
      const ordered = submitted.find((entry) => cartKey(entry) === cartKey(item));
      const quantity = item.quantity - (ordered?.quantity ?? 0);
      return quantity > 0 ? [{ ...item, quantity }] : [];
    });
    localStorage.setItem(storageKey(scope), JSON.stringify({ version: 1, items: remaining, completedOrders: [...completedOrders, orderId] }));
    setState((current) => ({ ...current, items: remaining, completedOrders: [...completedOrders, orderId].slice(-30) }));
  };
  const replace = (items: CartItem[]) => {
    if (!ready || !isCartItems(items)) throw new Error('Не удалось заменить корзину. Обновите список позиций.');
    localStorage.setItem(storageKey(scope!), JSON.stringify({ version: 1, items, completedOrders: state.completedOrders }));
    setState((current) => ({ ...current, items }));
  };
  return { items, ready, warning: state.warning, add, update, acceptPrices, complete, replace };
}
