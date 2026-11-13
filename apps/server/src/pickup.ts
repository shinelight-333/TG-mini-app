import { shop } from '@coffee-grounds/shared';
import type { PickupOptions } from '@coffee-grounds/shared';

const formatter = new Intl.DateTimeFormat('en-GB', { timeZone: shop.timezone, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
const minutes = (value: string) => { const [h, m] = value.split(':').map(Number); return h! * 60 + m!; };

export function getPickupOptions(now = new Date()): PickupOptions {
  const parts = Object.fromEntries(formatter.formatToParts(now).map((part) => [part.type, part.value]));
  const localSeconds = Number(parts.hour) * 3600 + Number(parts.minute) * 60 + Number(parts.second);
  const acceptingOrders = localSeconds >= minutes(shop.opensAt) * 60 && localSeconds <= minutes(shop.ordersCloseAt) * 60;
  // Moscow has no clock change within the shop day; derive its offset through Intl, not the host timezone.
  const localAsUtc = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second));
  const offset = localAsUtc - Math.floor(now.getTime() / 1000) * 1000;
  const midnight = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day)) - offset;
  const interval = shop.pickupIntervalMinutes * 60_000;
  const first = midnight + Math.ceil((now.getTime() - midnight + shop.minimumPreparationMinutes * 60_000) / interval) * interval;
  const last = midnight + minutes(shop.closesAt) * 60_000;
  const slots: PickupOptions['slots'] = [];
  if (acceptingOrders) for (let time = first; time <= last; time += interval) {
    const minute = Math.round((time - midnight) / 60_000);
    slots.push({ value: new Date(time).toISOString(), label: `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}` });
  }
  return { serverNow: now.toISOString(), acceptingOrders: acceptingOrders && slots.length > 0, slots, timezone: shop.timezone,
    notice: acceptingOrders && slots.length ? null : `Заказы принимаются ежедневно с ${shop.opensAt} до ${shop.ordersCloseAt} по Москве.` };
}
