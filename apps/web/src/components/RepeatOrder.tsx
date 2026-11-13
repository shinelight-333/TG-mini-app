import { useEffect, useState } from 'react';
import { formatPrice } from '@coffee-grounds/shared';
import type { CartItem, RepeatPreview } from '@coffee-grounds/shared';
import { useCommerce } from '../commerce.tsx';
import { Modal } from './Modal.tsx';
import styles from '../styles/App.module.css';

export default function RepeatOrder({ id, token, hasCart, onClose, onApply }: {
  id: string; token: string; hasCart: boolean; onClose(): void; onApply(items: CartItem[]): void;
}) {
  const { request } = useCommerce();
  const [preview, setPreview] = useState<RepeatPreview | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const abort = new AbortController(); setPreview(null); setError('');
    void request<RepeatPreview>(`/api/orders/${id}/repeat`, { headers: { Authorization: `Bearer ${token}` }, signal: abort.signal })
      .then((result) => { if (!abort.signal.aborted) setPreview(result); })
      .catch((error: unknown) => { if (!abort.signal.aborted) setError(error instanceof Error ? error.message : 'Не удалось проверить меню.'); });
    return () => abort.abort();
  }, [id, token, request, attempt]);
  const available = preview?.items.flatMap((item, index) => {
    const line = preview.quote.lines[index];
    return !line?.error && line?.unitPriceKopecks != null ? [{ ...item, expectedUnitPriceKopecks: line.unitPriceKopecks }] : [];
  }) ?? [];
  return <Modal labelId="repeat-title" onClose={onClose}><div className={styles.cartBody}>
    <span className={styles.eyebrow}>Ещё одну кофейную паузу?</span><h2 id="repeat-title">Повторить заказ</h2>
    <p className={styles.quoteStatus}>Проверим актуальное меню. Новое оформление — после подтверждения корзины.</p>
    {error && <p className={styles.error} role="alert">{error}</p>}
    {!preview && !error && <p role="status">Проверяем цены и наличие…</p>}
    {preview && <ul className={styles.cartList}>{preview.quote.lines.map((line, index) => <li key={line.key}>
      <div className={styles.cartLineHeading}><h3>{line.name} × {line.quantity}</h3><strong>{line.totalKopecks === null ? '—' : formatPrice(line.totalKopecks)}</strong></div>
      <p>{line.details}</p>{line.error ? <p className={styles.error}>{line.error} Эта позиция не попадёт в новую корзину.</p>
        : line.priceChanged && <p className={styles.priceNotice}>Цена за штуку: {formatPrice(preview.items[index]!.expectedUnitPriceKopecks)} → {formatPrice(line.unitPriceKopecks!)}.</p>}
    </li>)}</ul>}
    {hasCart && <p className={styles.notice}>Текущая корзина будет заменена выбранными позициями.</p>}
    {preview && !available.length && <p className={styles.notice}>Все позиции сейчас недоступны. Можно выбрать другие в меню.</p>}
    <button type="button" className={styles.primaryButton} disabled={!available.length} onClick={() => {
      try { onApply(available); } catch { setError('Не удалось сохранить корзину. Разрешите локальное хранилище и повторите.'); }
    }}>{hasCart ? 'Заменить корзину' : 'Добавить в корзину'}{available.length > 0 && ` · позиций: ${available.length}`}</button>
    <button type="button" className={styles.secondaryButton} onClick={() => setAttempt(attempt + 1)}>Обновить цены и наличие</button>
  </div></Modal>;
}
