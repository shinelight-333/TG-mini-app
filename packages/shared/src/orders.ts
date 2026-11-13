import { cartKey, isCartItems } from './cart.ts';
import type { CartItem } from './cart.ts';
import type { OrderStatus } from './types.ts';

export interface PickupOptions {
  serverNow: string;
  acceptingOrders: boolean;
  slots: { value: string; label: string }[];
  notice: string | null;
  timezone: string;
}

export interface CreateOrderInput {
  idempotencyKey: string;
  items: CartItem[];
  pickupAt: string;
  comment: string;
}

export interface OrderView {
  id: string;
  number: number;
  status: OrderStatus;
  version: number;
  totalKopecks: number;
  pickupAt: string;
  createdAt: string;
  comment: string | null;
  cancellationReason: string | null;
  customerName: string;
  isDemo: boolean;
  items: { name: string; variant: string; quantity: number; unitPriceKopecks: number; totalKopecks: number; modifiers: string[] }[];
  events: { status: OrderStatus; at: string; reason: string | null }[];
}

export interface OrderPage { orders: OrderView[]; nextCursor: string | null }
export interface OrderChange { status: OrderStatus; version: number; reason: string }
export const orderStatuses: readonly OrderStatus[] = ['NEW', 'ACCEPTED', 'PREPARING', 'READY', 'COMPLETED', 'CANCELLED'];
export const nextOrderStatus: Partial<Record<OrderStatus, OrderStatus>> = { NEW: 'ACCEPTED', ACCEPTED: 'PREPARING', PREPARING: 'READY', READY: 'COMPLETED' };
export const isTerminalStatus = (status: OrderStatus) => status === 'COMPLETED' || status === 'CANCELLED';

export function canChangeOrder(status: OrderStatus, next: OrderStatus, isStaff: boolean): boolean {
  if (isTerminalStatus(status)) return false;
  if (!isStaff) return status === 'NEW' && next === 'CANCELLED';
  return next === 'CANCELLED' || nextOrderStatus[status] === next;
}

export function isCreateOrderInput(value: unknown): value is CreateOrderInput {
  if (!value || typeof value !== 'object') return false;
  const row = value as Record<string, unknown>;
  return Object.keys(row).sort().join(',') === 'comment,idempotencyKey,items,pickupAt'
    && typeof row.idempotencyKey === 'string' && /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(row.idempotencyKey)
    && isCartItems(row.items) && row.items.length > 0
    && typeof row.comment === 'string' && row.comment.length <= 500
    && typeof row.pickupAt === 'string' && (row.pickupAt === 'ASAP' || /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.000Z$/.test(row.pickupAt));
}

export function canonicalOrder(input: CreateOrderInput) {
  return { pickupAt: input.pickupAt, comment: input.comment.trim(),
    items: input.items.map((item) => ({ productId: item.productId, variantId: item.variantId,
      optionIds: [...item.optionIds].sort(), quantity: item.quantity, expectedUnitPriceKopecks: item.expectedUnitPriceKopecks }))
      .sort((a, b) => cartKey(a).localeCompare(cartKey(b))) };
}
