import type { CategoryId, MenuProduct, ModifierGroup } from './types.ts';

export interface Catalog {
  categories: { id: CategoryId; name: string; subtitle: string }[];
  products: MenuProduct[];
  modifierGroups: ModifierGroup[];
}

export interface CartItem {
  productId: string;
  variantId: string;
  optionIds: string[];
  quantity: number;
  expectedUnitPriceKopecks: number;
}

export interface QuoteLine {
  key: string;
  name: string;
  details: string;
  quantity: number;
  unitPriceKopecks: number | null;
  totalKopecks: number | null;
  priceChanged: boolean;
  error: string | null;
}

export interface CartQuote {
  lines: QuoteLine[];
  totalKopecks: number | null;
  valid: boolean;
  hasPriceChanges: boolean;
}

export const MAX_CART_LINES = 50;
export const MAX_QUANTITY = 20;
const id = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 128;
export function isCartItems(value: unknown): value is CartItem[] {
  return Array.isArray(value) && value.length <= MAX_CART_LINES && value.every((item: unknown) => {
    if (!item || typeof item !== 'object') return false;
    const row = item as Record<string, unknown>;
    return Object.keys(row).sort().join(',') === 'expectedUnitPriceKopecks,optionIds,productId,quantity,variantId'
      && id(row.productId) && id(row.variantId) && Array.isArray(row.optionIds)
      && row.optionIds.length <= 10 && row.optionIds.every(id)
      && new Set(row.optionIds).size === row.optionIds.length
      && Number.isInteger(row.quantity) && Number(row.quantity) >= 1 && Number(row.quantity) <= MAX_QUANTITY
      && Number.isSafeInteger(row.expectedUnitPriceKopecks) && Number(row.expectedUnitPriceKopecks) >= 0;
  }) && new Set(value.map(cartKey)).size === value.length;
}

export function cartKey(item: Pick<CartItem, 'productId' | 'variantId' | 'optionIds'>): string {
  return JSON.stringify([item.productId, item.variantId, [...item.optionIds].sort()]);
}

// Only catalog prices participate in the calculation. The saved price is a change indicator.
export function quoteCart(catalog: Catalog, items: readonly CartItem[]): CartQuote {
  const lines = items.map((item): QuoteLine => {
    const product = catalog.products.find((entry) => entry.id === item.productId);
    const variant = product?.variants.find((entry) => entry.id === item.variantId);
    const line: QuoteLine = {
      key: cartKey(item), name: product?.name ?? 'Товар больше не в меню', details: variant?.label ?? '',
      quantity: item.quantity, unitPriceKopecks: null, totalKopecks: null, priceChanged: false, error: null,
    };
    if (!product?.available || !variant || variant.available === false) {
      return { ...line, error: 'Товар или размер сейчас недоступен. Удалите позицию или выберите другую.' };
    }
    if (!Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > MAX_QUANTITY) {
      return { ...line, error: 'Недопустимое количество.' };
    }
    const options = product.modifierGroupIds.map((groupId) => {
      const group = catalog.modifierGroups.find((entry) => entry.id === groupId);
      const selected = group?.options.filter((option) => item.optionIds.includes(option.id));
      return selected?.length === 1 ? selected[0] : undefined;
    });
    if (item.optionIds.length !== options.length || new Set(item.optionIds).size !== item.optionIds.length
      || options.some((option) => !option || option.available === false)) {
      return { ...line, error: 'Состав изменился или добавка недоступна. Соберите напиток заново.' };
    }
    const unitPriceKopecks = variant.priceKopecks + options.reduce((sum, option) => sum + (option?.priceKopecks ?? 0), 0);
    if (!Number.isSafeInteger(unitPriceKopecks) || unitPriceKopecks < 0 || !Number.isSafeInteger(unitPriceKopecks * item.quantity)) {
      return { ...line, error: 'Не удалось рассчитать цену.' };
    }
    return { ...line, details: [variant.label, ...options.map((option) => option?.name)].filter(Boolean).join(' · '),
      unitPriceKopecks, totalKopecks: unitPriceKopecks * item.quantity,
      priceChanged: item.expectedUnitPriceKopecks !== unitPriceKopecks };
  });
  const valid = items.length <= MAX_CART_LINES && lines.every((line) => !line.error);
  const sum = lines.reduce((total, line) => total + (line.totalKopecks ?? 0), 0);
  return { lines, valid: valid && Number.isSafeInteger(sum), totalKopecks: valid && Number.isSafeInteger(sum) ? sum : null,
    hasPriceChanges: lines.some((line) => line.priceChanged) };
}
