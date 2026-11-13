export type CategoryId = 'coffee' | 'cold' | 'desserts';
export type ProductArt = 'cup' | 'iced' | 'tonic' | 'lemonade' | 'croissant' | 'cake' | 'brownie';

export interface ProductVariant {
  id: string;
  label: string;
  priceKopecks: number;
  volumeMl?: number;
}

export interface ModifierOption {
  id: string;
  name: string;
  priceKopecks: number;
}

export interface ModifierGroup {
  id: string;
  name: string;
  options: readonly ModifierOption[];
}

export interface MenuProduct {
  id: string;
  categoryId: CategoryId;
  name: string;
  description: string;
  ingredients: string;
  art: ProductArt;
  tag?: string;
  available: boolean;
  variants: readonly [ProductVariant, ...ProductVariant[]];
  modifierGroupIds: readonly string[];
}

export type OrderStatus = 'NEW' | 'ACCEPTED' | 'PREPARING' | 'READY' | 'COMPLETED' | 'CANCELLED';
