import type { OrderStatus } from './types.ts';

export const shop = {
  name: 'Coffee Grounds',
  tagline: 'Твоя кофейная пауза',
  timezone: 'Europe/Moscow',
  currency: 'RUB',
  opensAt: '08:00',
  closesAt: '21:00',
  ordersCloseAt: '20:30',
  minimumPreparationMinutes: 15,
  pickupIntervalMinutes: 15,
  demo: true,
} as const;

export const orderStatusLabels: Record<OrderStatus, string> = {
  NEW: 'Новый',
  ACCEPTED: 'Принят',
  PREPARING: 'Готовится',
  READY: 'Готов',
  COMPLETED: 'Выдан',
  CANCELLED: 'Отменён',
};

export function formatPrice(kopecks: number): string {
  return new Intl.NumberFormat('ru-RU', {
    style: 'currency',
    currency: shop.currency,
    minimumFractionDigits: kopecks % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(kopecks / 100);
}
