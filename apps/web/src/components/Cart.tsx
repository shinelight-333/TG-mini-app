import { useEffect, useState } from 'react';
import { cartKey, formatPrice, MAX_QUANTITY, quoteCart } from '@coffee-grounds/shared';
import type { CartItem, CartQuote, Catalog } from '@coffee-grounds/shared';
import { useCommerce } from '../commerce.tsx';
import { Modal } from './Modal.tsx';
import styles from '../styles/App.module.css';

export function Cart({ items, catalog, storageWarning, canCheckout, onCheckout, onClose, onUpdate, onAcceptPrices }: {
  items: CartItem[]; catalog: Catalog; onClose(): void; onUpdate(key: string, quantity: number): void;
  onAcceptPrices(prices: ReadonlyMap<string, number>): void;
  storageWarning: string;
  canCheckout: boolean;
  onCheckout(): void;
}) {
  const { request: requestJson } = useCommerce();
  const [result, setResult] = useState<{ fingerprint: string; quote?: CartQuote; error?: string } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const fingerprint = JSON.stringify(items);
  useEffect(() => {
    if (!items.length) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void requestJson<CartQuote>('/api/cart/quote', { method: 'POST', body: JSON.stringify({ items }), signal: controller.signal })
        .then((quote) => { if (!controller.signal.aborted) setResult({ fingerprint, quote }); })
        .catch((error: unknown) => { if (!controller.signal.aborted) setResult({ fingerprint, error: error instanceof Error ? error.message : 'Не удалось проверить цены.' }); });
    }, 300);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [fingerprint, attempt, items, requestJson]);
  const current = result?.fingerprint === fingerprint ? result : null;
  const quote = current?.quote ?? quoteCart(catalog, items);
  const pending = !current && items.length > 0;
  return <Modal labelId="cart-title" onClose={onClose}><div className={styles.cartBody}>
    <span className={styles.eyebrow}>Твоя кофейная пауза</span><h2 id="cart-title">Корзина</h2>
    {!items.length ? <div className={styles.emptyCart}><p>Здесь пока тихо.</p><p>Выбери кофе и что-нибудь к нему.</p><button type="button" className={styles.primaryButton} onClick={onClose}>К меню</button></div>
      : <><ul className={styles.cartList}>{items.map((item, index) => {
        const line = quote.lines[index];
        return <li key={cartKey(item)}><div className={styles.cartLineHeading}><h3>{line?.name ?? 'Товар'}</h3>
          <strong>{line?.totalKopecks != null ? formatPrice(line.totalKopecks) : '—'}</strong></div>
          <p>{line?.details}</p>{line?.error && <p className={styles.error}>{line.error}</p>}
          {line?.priceChanged && <p className={styles.priceNotice}>Цена изменилась: было {formatPrice(item.expectedUnitPriceKopecks)} за штуку.</p>}
          <div className={styles.quantityRow}><button type="button" className={styles.textButton} aria-label={`Удалить ${line?.name ?? 'позицию'}`} onClick={() => onUpdate(cartKey(item), 0)}>Удалить</button>
            <div className={styles.stepper}><button type="button" aria-label={`Уменьшить ${line?.name ?? 'количество'}`} onClick={() => onUpdate(cartKey(item), item.quantity - 1)}>−</button>
              <output aria-label={`Количество: ${line?.name ?? 'позиция'}`}>{item.quantity}</output>
              <button type="button" aria-label={`Увеличить ${line?.name ?? 'количество'}`} disabled={item.quantity === MAX_QUANTITY} onClick={() => onUpdate(cartKey(item), item.quantity + 1)}>+</button></div></div>
        </li>;
      })}</ul>
      <div className={styles.cartTotal}><span>{current?.quote ? 'Итого' : 'Предварительно'}</span><strong>{quote.totalKopecks !== null ? formatPrice(quote.totalKopecks) : '—'}</strong></div>
      <div aria-live="polite"><p className={current?.error ? styles.error : styles.quoteStatus}>
        {pending ? 'Проверяем цены и наличие…' : current?.error ?? (quote.valid ? 'Стоимость проверена по меню кофейни.' : 'Исправьте недоступные позиции в корзине.')}</p></div>
      {current?.quote?.hasPriceChanges && <button type="button" className={styles.primaryButton} onClick={() => {
        onAcceptPrices(new Map(current.quote!.lines.flatMap((line) => line.unitPriceKopecks === null ? [] : [[line.key, line.unitPriceKopecks] as const])));
      }}>Принять актуальные цены</button>}
      <button type="button" className={styles.secondaryButton} disabled={pending} onClick={() => { setResult(null); setAttempt(attempt + 1); }}>Обновить цены и наличие</button>
      {canCheckout ? <button type="button" className={styles.primaryButton} disabled={!current?.quote?.valid || current.quote.hasPriceChanges || pending} onClick={onCheckout}>Перейти к оформлению</button>
        : <p className={styles.notice}>Для оформления демо-заказа откройте приложение через Telegram-бота.</p>}
      <p className={styles.modalDemo}>{storageWarning || 'Корзина сохранена на этом устройстве.'} Самовывоз, оплата при получении. Реальные деньги не списываются.</p></>}
  </div></Modal>;
}
