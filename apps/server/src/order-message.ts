import { formatPrice } from '@coffee-grounds/shared';
import type { OrderView } from '@coffee-grounds/shared';

// Keep room for the heading and pickup details within Telegram's message limit.
export function orderContentsMessage(items: OrderView['items']): string {
  const lines = ['Состав заказа:'];
  let length = lines[0]!.length;
  for (const [index, item] of items.entries()) {
    const details = [item.variant, ...item.modifiers].filter(Boolean).join(' · ');
    const full = `${item.name} × ${item.quantity} — ${formatPrice(item.totalKopecks)}\n${details}`;
    const line = full.length <= 900 ? full : `${Array.from(full).slice(0, 400).join('')}…`;
    if (length + line.length > 2800) {
      lines.push(`Ещё позиций: ${items.length - index}. Полный состав — в приложении.`);
      break;
    }
    lines.push(line);
    length += line.length + 1;
  }
  return lines.join('\n');
}
