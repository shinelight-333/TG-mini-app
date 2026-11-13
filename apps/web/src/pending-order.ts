import { isCreateOrderInput } from '@coffee-grounds/shared';
import type { CreateOrderInput } from '@coffee-grounds/shared';

const key = (scope: string) => `coffee-grounds:pending-order:v1:${scope}`;
export function readPendingOrder(scope: string): CreateOrderInput | null {
  const raw = localStorage.getItem(key(scope));
  if (!raw) return null;
  if (raw.length > 100_000) throw new Error('Не удалось прочитать незавершённое оформление. Откройте список заказов.');
  const value: unknown = JSON.parse(raw);
  if (!isCreateOrderInput(value)) throw new Error('Сохранённый запрос повреждён. Проверьте список заказов перед новым оформлением.');
  return value;
}
export function savePendingOrder(scope: string, order: CreateOrderInput) { localStorage.setItem(key(scope), JSON.stringify(order)); }
export function clearPendingOrder(scope: string) { localStorage.removeItem(key(scope)); }
export function hasPendingOrder(scope: string) {
  try { return localStorage.getItem(key(scope)) !== null; } catch { return false; }
}
