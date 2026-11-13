import { useEffect, useRef, useState } from 'react';
import { formatPrice } from '@coffee-grounds/shared';
import type { CartItem, CreateOrderInput, PickupOptions, OrderView } from '@coffee-grounds/shared';
import type { Login } from '../telegram.ts';
import { ApiError } from '../api.ts';
import { useCommerce } from '../commerce.tsx';
import { clearPendingOrder, readPendingOrder, savePendingOrder } from '../pending-order.ts';
import { Modal } from './Modal.tsx';
import styles from '../styles/App.module.css';

export function Checkout({ items, login, onClose, onBack, onSuccess }: {
  items: CartItem[]; login: Login; onClose(): void; onBack(): void; onSuccess(order: OrderView, submitted: CartItem[]): void;
}) {
  const { request: requestJson, demo } = useCommerce();
  const scope = login.user.telegramId;
  const [pending, setPending] = useState<CreateOrderInput | null>(null);
  const [storageError, setStorageError] = useState('');
  const [slots, setSlots] = useState<PickupOptions | null>(null);
  const [pickupAt, setPickupAt] = useState('ASAP');
  const [comment, setComment] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const inFlight = useRef(false);
  useEffect(() => {
    try { const saved = readPendingOrder(scope); setPending(saved); if (saved) { setPickupAt(saved.pickupAt); setComment(saved.comment); } }
    catch { setStorageError('Не удалось прочитать сохранённое оформление. Проверьте доступ к хранилищу браузера и список заказов.'); }
  }, [scope]);
  useEffect(() => {
    const controller = new AbortController();
    const load = () => { void requestJson<PickupOptions>('/api/pickup-slots', { signal: controller.signal })
      .then((result) => { if (!controller.signal.aborted) setSlots(result); })
      .catch(() => { if (!controller.signal.aborted) { setSlots(null); setError('Не удалось загрузить время самовывоза. Обновите интервалы.'); } }); };
    load();
    const timer = window.setInterval(() => { if (!document.hidden) load(); }, 30_000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [attempt, requestJson]);
  const submittedItems = pending?.items ?? items;
  const total = submittedItems.reduce((sum, item) => sum + item.expectedUnitPriceKopecks * item.quantity, 0);
  const selectedTimeExists = pickupAt === 'ASAP' || slots?.slots.some((slot) => slot.value === pickupAt);
  async function submit() {
    if (inFlight.current || storageError) return;
    inFlight.current = true; setBusy(true); setError('');
    const command = pending ?? { idempotencyKey: crypto.randomUUID(), items: structuredClone(items), pickupAt, comment: comment.trim() };
    try {
      try { savePendingOrder(scope, command); } catch { throw new Error('Для надёжного оформления нужен доступ к хранилищу браузера. Запрос не отправлен.'); }
      setPending(command);
      const order = await requestJson<OrderView>('/api/orders', { method: 'POST', headers: { Authorization: `Bearer ${login.token}` }, body: JSON.stringify(command) });
      onSuccess(order, command.items);
      clearPendingOrder(scope);
    } catch (caught) {
      if (caught instanceof ApiError && ['INVALID_ORDER', 'CART_CHANGED', 'PICKUP_UNAVAILABLE', 'SHOP_CLOSED'].includes(caught.code ?? '')) {
        try { clearPendingOrder(scope); setPending(null); } catch { /* Keep the original command if cleanup is unavailable. */ }
      }
      setError(caught instanceof Error ? caught.message : 'Нет ответа сервера. Повторите проверку оформления.');
    } finally { inFlight.current = false; setBusy(false); }
  }
  return <Modal labelId="checkout-title" onClose={onClose}><div className={styles.cartBody}>
    <span className={styles.eyebrow}>Самовывоз сегодня</span><h2 id="checkout-title">Почти готово</h2>
    <p className={styles.quoteStatus}>Демонстрационный заказ. Оплата при получении — без настоящего списания денег.</p>
    {pending && <p className={styles.notice} role="status">Сохранили запрос оформления. Повторная проверка вернёт тот же заказ и не создаст дубликат.</p>}
    <fieldset className={styles.checkoutFields} disabled={busy || pending !== null}>
      <label>Когда забрать <span className={styles.quoteStatus}>· время Москвы</span>
        <select value={pickupAt} onChange={(event) => setPickupAt(event.target.value)}>
          <option value="ASAP">Как можно скорее{slots?.slots[0] ? ` · ${slots.slots[0].label}` : ''}</option>
          {slots?.slots.map((slot) => <option key={slot.value} value={slot.value}>{slot.label}</option>)}
          {pickupAt !== 'ASAP' && !selectedTimeExists && <option value={pickupAt}>Выбранный интервал устарел</option>}
        </select></label>
      <label>Комментарий <span className={styles.quoteStatus}>· необязательно</span><textarea rows={3} maxLength={500} value={comment}
        placeholder="Например, без крышки" onChange={(event) => setComment(event.target.value)} /></label>
    </fieldset>
    {!pending && (!slots?.acceptingOrders || !selectedTimeExists) && <p className={styles.notice}>{slots?.notice ?? (!selectedTimeExists ? 'Выберите актуальное время.' : 'Загружаем доступное время…')}</p>}
    {!pending && <button type="button" className={styles.textButton} disabled={busy} onClick={() => { setError(''); setAttempt(attempt + 1); }}>Обновить интервалы</button>}
    <div className={styles.cartTotal}><span>К оплате в демо</span><strong>{formatPrice(total)}</strong></div>
    {demo ? <p className={styles.notice}>Локальное демо: время 11:00 по Москве. Заказ сохранится только в этом браузере; сообщения не отправляются.</p>
      : !login.user.canMessage && <p className={styles.notice}>Чтобы получать уведомления, отправьте боту /start. Статус заказа всегда доступен в приложении.</p>}
    {(error || storageError) && <p className={styles.error} role="alert">{storageError || error}</p>}
    <button type="button" className={styles.primaryButton} disabled={busy || Boolean(storageError) || (!pending && (!items.length || !slots?.acceptingOrders || !selectedTimeExists))}
      onClick={() => { void submit(); }}>{busy ? 'Проверяем оформление…' : pending ? 'Проверить оформление' : 'Создать демо-заказ'}</button>
    {!pending && <button type="button" className={styles.secondaryButton} disabled={busy} onClick={onBack}>Вернуться в корзину</button>}
  </div></Modal>;
}
