import { useCallback, useEffect, useState } from 'react';
import { cartKey, MAX_CART_LINES, MAX_QUANTITY } from '@coffee-grounds/shared';
import type { CartItem } from '@coffee-grounds/shared';
import { decodeCart, storageKey } from './cart-storage.ts';

interface CartState { scope: string | null; items: CartItem[]; warning: string }
export function useCart(scope: string | null) {
  const [state, setState] = useState<CartState>({ scope: null, items: [], warning: '' });
  useEffect(() => {
    if (!scope) { setState({ scope: null, items: [], warning: '' }); return; }
    try { setState({ scope, items: decodeCart(localStorage.getItem(storageKey(scope))), warning: '' }); }
    catch { setState({ scope, items: [], warning: 'Не удалось восстановить корзину. Можно собрать её заново.' }); }
  }, [scope]);
  useEffect(() => {
    if (!scope || state.scope !== scope) return;
    try { localStorage.setItem(storageKey(scope), JSON.stringify({ version: 1, items: state.items })); }
    catch { setState((current) => current.warning ? current : { ...current, warning: 'Браузер не сохраняет корзину. После закрытия она может пропасть.' }); }
  }, [scope, state.scope, state.items]);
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
  return { items, ready, warning: state.warning, add, update, acceptPrices };
}
