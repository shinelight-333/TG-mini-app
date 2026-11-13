import { cartKey, isCartItems } from '@coffee-grounds/shared';
import type { CartItem } from '@coffee-grounds/shared';

export function decodeCart(raw: string | null): CartItem[] {
  if (!raw) return [];
  if (raw.length > 100_000) throw new Error('Saved cart is too large');
  const data: unknown = JSON.parse(raw);
  if (!data || typeof data !== 'object' || !('version' in data) || data.version !== 1
    || !('items' in data) || !isCartItems(data.items)) throw new Error('Invalid saved cart');
  if (new Set(data.items.map(cartKey)).size !== data.items.length) throw new Error('Duplicate cart lines');
  return data.items;
}

export function storageKey(scope: string) { return `coffee-grounds:cart:v1:${scope}`; }
