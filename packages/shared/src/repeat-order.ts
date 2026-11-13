import { quoteCart } from './cart.ts';
import type { CartItem, CartQuote, Catalog } from './cart.ts';

export interface RepeatPreview { items: CartItem[]; quote: CartQuote }
export function repeatPreview(catalog: Catalog, items: CartItem[]): RepeatPreview {
  return { items, quote: quoteCart(catalog, items) };
}
