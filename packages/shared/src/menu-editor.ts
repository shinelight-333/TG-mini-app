import type { Catalog } from './cart.ts';
import type { MenuProduct, ProductArt } from './types.ts';

export const productArts: readonly ProductArt[] = ['cup', 'iced', 'tonic', 'lemonade', 'croissant', 'cake', 'brownie'];
export interface ProductDraft {
  id: string | null; categoryId: string; name: string; description: string; ingredients: string;
  art: ProductArt; tag: string; available: boolean; modifierGroupIds: string[];
  variants: { id: string | null; label: string; priceKopecks: number; available: boolean }[];
}
export interface MenuSnapshot { catalog: Catalog; revision: string }
export type MenuChange = { revision: string; kind: 'product'; product: ProductDraft }
  | { revision: string; kind: 'option'; option: { id: string; name: string; priceKopecks: number; available: boolean } };
const object = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === 'object' && !Array.isArray(value));
const keys = (value: Record<string, unknown>, names: string) => Object.keys(value).sort().join(',') === names.split(',').sort().join(',');
const text = (value: unknown, max: number, required = true): value is string => typeof value === 'string' && value.length <= max && (!required || value.trim().length > 0);
const id = (value: unknown): value is string => text(value, 128);
const price = (value: unknown) => Number.isInteger(value) && Number(value) >= 0 && Number(value) <= 1_000_000;

export function isMenuChange(value: unknown): value is MenuChange {
  if (!object(value) || !text(value.revision, 128)) return false;
  if (value.kind === 'option' && keys(value, 'revision,kind,option') && object(value.option)) {
    const option = value.option;
    return keys(option, 'id,name,priceKopecks,available') && id(option.id) && text(option.name, 80) && price(option.priceKopecks) && typeof option.available === 'boolean';
  }
  if (value.kind !== 'product' || !keys(value, 'revision,kind,product') || !object(value.product)) return false;
  const p = value.product;
  return keys(p, 'id,categoryId,name,description,ingredients,art,tag,available,modifierGroupIds,variants')
    && (p.id === null || id(p.id)) && id(p.categoryId) && text(p.name, 80) && text(p.description, 1000, false)
    && text(p.ingredients, 500, false) && text(p.tag, 30, false) && productArts.includes(p.art as ProductArt)
    && typeof p.available === 'boolean' && Array.isArray(p.modifierGroupIds) && p.modifierGroupIds.length <= 10
    && p.modifierGroupIds.every(id) && new Set(p.modifierGroupIds).size === p.modifierGroupIds.length
    && Array.isArray(p.variants) && p.variants.length >= 1 && p.variants.length <= 12 && p.variants.every((variant) => object(variant)
      && keys(variant, 'id,label,priceKopecks,available') && (variant.id === null || id(variant.id))
      && text(variant.label, 60) && price(variant.priceKopecks) && typeof variant.available === 'boolean');
}

export function productDraft(product?: MenuProduct, categoryId = 'coffee'): ProductDraft {
  return product ? { id: product.id, categoryId: product.categoryId, name: product.name, description: product.description,
    ingredients: product.ingredients, art: product.art, tag: product.tag ?? '', available: product.available,
    modifierGroupIds: [...product.modifierGroupIds], variants: product.variants.map((variant) => ({ id: variant.id, label: variant.label, priceKopecks: variant.priceKopecks, available: variant.available !== false })) }
    : { id: null, categoryId, name: '', description: '', ingredients: '', art: 'cup', tag: '', available: true, modifierGroupIds: [],
      variants: [{ id: null, label: '250 мл', priceKopecks: 24000, available: true }] };
}

// Shared validation prevents the local preview from accepting a different menu shape than the API.
export function applyMenuChange(catalog: Catalog, change: MenuChange, newId: () => string): Catalog {
  const result: Catalog = {
    categories: catalog.categories.map((category) => ({ ...category })),
    products: catalog.products.map((product) => ({ ...product, modifierGroupIds: [...product.modifierGroupIds], variants: product.variants.map((variant) => ({ ...variant })) })),
    modifierGroups: catalog.modifierGroups.map((group) => ({ ...group, options: group.options.map((option) => ({ ...option })) })),
  };
  if (change.kind === 'option') {
    const group = result.modifierGroups.find((entry) => entry.options.some((option) => option.id === change.option.id));
    if (!group) throw new Error('Добавка больше не существует. Обновите меню.');
    group.options = group.options.map((option) => option.id === change.option.id ? { ...change.option, name: change.option.name.trim() } : option);
    return result;
  }
  const draft = change.product;
  const old = draft.id === null ? undefined : result.products.find((product) => product.id === draft.id);
  if (draft.id !== null && !old) throw new Error('Товар больше не существует. Обновите меню.');
  if (!result.categories.some((category) => category.id === draft.categoryId)) throw new Error('Выберите существующую категорию.');
  if (draft.modifierGroupIds.some((id) => !result.modifierGroups.some((group) => group.id === id))) throw new Error('Группа добавок больше не существует.');
  const existingIds = draft.variants.flatMap((variant) => variant.id === null ? [] : [variant.id]);
  if (new Set(existingIds).size !== existingIds.length || existingIds.some((id) => !old?.variants.some((variant) => variant.id === id))
    || old?.variants.some((variant) => !existingIds.includes(variant.id))) throw new Error('Существующие размеры нельзя удалять или заменять чужими. Отключите их наличие.');
  const product: MenuProduct = { id: old?.id ?? newId(), categoryId: draft.categoryId, name: draft.name.trim(),
    description: draft.description.trim(), ingredients: draft.ingredients.trim(), art: draft.art,
    ...(draft.tag.trim() ? { tag: draft.tag.trim() } : {}), available: draft.available, modifierGroupIds: [...draft.modifierGroupIds],
    variants: draft.variants.map((variant) => {
      const previous = old?.variants.find((entry) => entry.id === variant.id);
      return { ...variant, id: variant.id ?? newId(), label: variant.label.trim(), ...(previous?.volumeMl === undefined ? {} : { volumeMl: previous.volumeMl }) };
    }) };
  if (old) result.products = result.products.map((entry) => entry.id === old.id ? product : entry);
  else result.products.push(product);
  return result;
}

export function isProductOrderable(product: MenuProduct, catalog: Catalog): boolean {
  return product.available && product.variants.some((variant) => variant.available !== false)
    && product.modifierGroupIds.every((id) => catalog.modifierGroups.find((group) => group.id === id)?.options.some((option) => option.available !== false));
}
