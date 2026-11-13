export type CategoryId = string;
export type ProductArt = 'cup' | 'iced' | 'tonic' | 'lemonade' | 'croissant' | 'cake' | 'brownie';

export interface ProductVariant {
  id: string;
  label: string;
  priceKopecks: number;
  volumeMl?: number;
  available?: boolean;
}

export interface ModifierOption {
  id: string;
  name: string;
  priceKopecks: number;
  available?: boolean;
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
  variants: readonly ProductVariant[];
  modifierGroupIds: readonly string[];
}

export type OrderStatus = 'NEW' | 'ACCEPTED' | 'PREPARING' | 'READY' | 'COMPLETED' | 'CANCELLED';
