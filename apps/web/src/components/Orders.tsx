import { useEffect, useRef, useState } from 'react';
import { formatPrice, isTerminalStatus, nextOrderStatus, orderStatusLabels } from '@coffee-grounds/shared';
import type { OrderPage, OrderStatus, OrderView } from '@coffee-grounds/shared';
import { useCommerce } from '../commerce.tsx';
import { Modal } from './Modal.tsx';
import styles from '../styles/App.module.css';

const time = (value: string) => new Intl.DateTimeFormat('ru-RU', { timeZone: 'Europe/Moscow', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(value));
export function Status({ value }: { value: OrderStatus }) { return <span className={styles.orderStatus} data-status={value}>{orderStatusLabels[value]}</span>; }

export function Orders({ token, staff, refresh, onSelect, onRepeat, repeatBlocked }: {
  token: string; staff: boolean; refresh: number; onSelect(order: OrderView): void; onRepeat(order: OrderView): void; repeatBlocked: boolean;
}) {
  const { request: requestJson } = useCommerce();
  const [orders, setOrders] = useState<OrderView[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [filter, setFilter] = useState(staff ? 'active' : 'all');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const extended = useRef(false);
  const generation = useRef(0);
  const prefix = staff ? '/api/staff/orders' : '/api/orders';
  const suffix = filter === 'all' ? '' : `?status=${filter}`;
  useEffect(() => {
    const controller = new AbortController();
    generation.current++;
    extended.current = false; setLoading(true); setError('');
    const load = () => { void requestJson<OrderPage>(prefix + suffix, { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal })
      .then((result) => { if (!controller.signal.aborted && !extended.current) { setOrders(result.orders); setCursor(result.nextCursor); setError(''); } })
      .catch((caught: unknown) => { if (!controller.signal.aborted) setError(caught instanceof Error ? caught.message : 'Не удалось загрузить заказы.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); }); };
    load();
    const timer = window.setInterval(() => { if (!document.hidden && !extended.current) load(); }, 15_000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [prefix, suffix, token, attempt, refresh]);
  async function more() {
    if (!cursor || loading) return;
    const currentGeneration = generation.current;
    extended.current = true; setLoading(true);
    try {
      const result = await requestJson<OrderPage>(`${prefix}${suffix}${suffix ? '&' : '?'}cursor=${cursor}`, { headers: { Authorization: `Bearer ${token}` } });
      if (currentGeneration !== generation.current) return;
      setOrders((current) => [...current, ...result.orders.filter((order) => !current.some((entry) => entry.id === order.id))]); setCursor(result.nextCursor);
    } catch (caught) { if (currentGeneration === generation.current) setError(caught instanceof Error ? caught.message : 'Не удалось загрузить заказы.'); }
    finally { if (currentGeneration === generation.current) setLoading(false); }
  }
  return <section className={styles.ordersPage} aria-labelledby="orders-title"><span className={styles.eyebrow}>{staff ? 'Рабочее место сотрудника' : 'Coffee Grounds'}</span>
    <h1 id="orders-title">{staff ? 'Заказы кофейни' : 'Мои заказы'}</h1><p className={styles.quoteStatus}>Демонстрационные заказы · самовывоз по времени Москвы.</p>
    <div className={styles.ordersToolbar}><label>Показать<select value={filter} onChange={(event) => setFilter(event.target.value)}>
      <option value="all">Все</option><option value="active">В работе</option>{staff && <option value="NEW">Новые</option>}
      <option value="READY">Готовые</option><option value="COMPLETED">Выданные</option><option value="CANCELLED">Отменённые</option>
    </select></label><button type="button" className={styles.aboutButton} disabled={loading} onClick={() => setAttempt(attempt + 1)}>Обновить</button></div>
    {error && <p className={styles.error} role="alert">{error}</p>}
    {!orders.length && <p className={styles.loadState} role="status">{loading ? 'Загружаем заказы…' : error ? 'Список временно недоступен.' : 'Здесь пока нет заказов.'}</p>}
    <div className={styles.orderGrid}>{orders.map((order) => <article key={order.id} className={styles.orderCard}>
      <div className={styles.cartLineHeading}><strong>Заказ №{order.number}</strong><Status value={order.status} /></div>
      <p>{time(order.pickupAt)} · самовывоз</p>{staff && <p>{order.customerName}</p>}
      <ul className={styles.orderItems} aria-label="Состав заказа">{order.items.map((item, index) => <li key={index}>
        <div><strong>{item.name} × {item.quantity}</strong><span>{formatPrice(item.totalKopecks)}</span></div>
        <p>{[item.variant, ...item.modifiers].join(' · ')}</p>
      </li>)}</ul>
      <div className={styles.orderCardTotal}><span>Итого</span><strong>{formatPrice(order.totalKopecks)}</strong></div>
      <button type="button" className={styles.secondaryButton} aria-label={`Подробнее о заказе №${order.number}`} onClick={() => onSelect(order)}>Подробнее</button>
      {!staff && <><button type="button" className={styles.primaryButton} aria-label={`Повторить заказ №${order.number}`} disabled={repeatBlocked} onClick={() => onRepeat(order)}>Повторить заказ</button>
        {repeatBlocked && <p className={styles.notice}>Сначала проверьте незавершённое оформление.</p>}</>}
    </article>)}</div>
    {cursor && <button type="button" className={styles.secondaryButton} disabled={loading} onClick={() => { void more(); }}>Показать ещё</button>}
  </section>;
}

export function OrderDetails({ initial, token, staff, onClose, onChanged, onRepeat, repeatBlocked }: {
  initial: OrderView; token: string; staff: boolean; onClose(): void; onChanged(): void; onRepeat(order: OrderView): void; repeatBlocked: boolean;
}) {
  const { request: requestJson } = useCommerce();
  const [order, setOrder] = useState(initial);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState('');
  const prefix = staff ? '/api/staff/orders' : '/api/orders';
  const version = useRef(initial.version);
  const inFlight = useRef(false);
  const apply = (value: OrderView) => { if (value.version >= version.current) { version.current = value.version; setOrder(value); } };
  useEffect(() => {
    const controller = new AbortController();
    const load = () => { void requestJson<OrderView>(`${prefix}/${initial.id}`, { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal })
      .then((value) => { if (!controller.signal.aborted) { apply(value); setError(''); } })
      .catch((caught: unknown) => { if (!controller.signal.aborted) setError(caught instanceof Error ? caught.message : 'Нет связи с сервером.'); }); };
    load();
    const timer = window.setInterval(() => { if (!document.hidden && !inFlight.current) load(); }, 8000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [initial.id, prefix, token]);
  async function change(status: OrderStatus) {
    if (inFlight.current) return;
    inFlight.current = true; setBusy(true); setError('');
    try {
      const updated = await requestJson<OrderView>(`${prefix}/${order.id}/${staff ? 'status' : 'cancel'}`, {
        method: staff ? 'PATCH' : 'POST', headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify(staff ? { status, version: order.version, reason } : { version: order.version }),
      });
      apply(updated); setCancelling(false); onChanged();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Не удалось изменить заказ.');
      try { apply(await requestJson<OrderView>(`${prefix}/${order.id}`, { headers: { Authorization: `Bearer ${token}` } })); } catch { /* Keep the last known state visibly marked with the error. */ }
    } finally { inFlight.current = false; setBusy(false); }
  }
  const next = staff ? nextOrderStatus[order.status] : undefined;
  const canCancel = staff ? !isTerminalStatus(order.status) : order.status === 'NEW';
  return <Modal labelId="order-title" onClose={onClose}><div className={styles.cartBody}><span className={styles.eyebrow}>Демонстрационный заказ</span>
    <h2 id="order-title">Заказ №{order.number}</h2><Status value={order.status} />
    <p className={styles.pickupTime}>К {time(order.pickupAt)} <small>· Москва</small></p>
    <p className={styles.quoteStatus}>{order.status === 'NEW' ? 'Ждём подтверждения сотрудника.' : order.status === 'READY' ? 'Ваш демо-заказ готов к выдаче.'
      : order.status === 'COMPLETED' ? 'Демо-заказ выдан. Спасибо за кофейную паузу!' : order.status === 'CANCELLED' ? 'Заказ отменён.' : 'Статус обновляется автоматически.'}</p>
    {staff && <p className={styles.quoteStatus}>Клиент: {order.customerName}</p>}
    <h3 className={styles.orderContentsTitle}>Состав заказа</h3>
    <ul className={styles.cartList}>{order.items.map((item, index) => <li key={index}><div className={styles.cartLineHeading}><h3>{item.name} × {item.quantity}</h3><strong>{formatPrice(item.totalKopecks)}</strong></div>
      <p>{[item.variant, ...item.modifiers].join(' · ')}</p></li>)}</ul>
    <div className={styles.cartTotal}><span>Итого</span><strong>{formatPrice(order.totalKopecks)}</strong></div>
    {order.comment && <p className={styles.orderComment}>Комментарий: {order.comment}</p>}
    {order.cancellationReason && <p className={styles.notice}>Причина отмены: {order.cancellationReason}</p>}
    {error && <p className={styles.error} role="alert">{error}</p>}
    {!staff && <><button type="button" className={styles.secondaryButton} disabled={busy || repeatBlocked} onClick={() => onRepeat(order)}>Повторить заказ</button>
      {repeatBlocked && <p className={styles.notice}>Сначала проверьте незавершённое оформление.</p>}</>}
    {next && !cancelling && <button type="button" className={styles.primaryButton} disabled={busy} onClick={() => { void change(next); }}>{next === 'ACCEPTED' ? 'Принять заказ' : next === 'PREPARING' ? 'Начать готовить' : next === 'READY' ? 'Заказ готов' : 'Выдать заказ'}</button>}
    {canCancel && !cancelling && <button type="button" className={styles.secondaryButton} disabled={busy} onClick={() => setCancelling(true)}>Отменить заказ</button>}
    {canCancel && cancelling && <div className={styles.cancelForm}><p>Подтвердить отмену заказа?</p>{staff && <label>Причина отмены<textarea value={reason} onChange={(event) => setReason(event.target.value)} maxLength={500} rows={2} /></label>}
      <button type="button" className={styles.primaryButton} disabled={busy || (staff && !reason.trim())} onClick={() => { void change('CANCELLED'); }}>Подтвердить отмену</button>
      <button type="button" className={styles.textButton} disabled={busy} onClick={() => setCancelling(false)}>Оставить заказ</button></div>}
    <ol className={styles.timeline}>{order.events.map((event, index) => <li key={index}><span>{orderStatusLabels[event.status]}</span><small>{time(event.at)}</small>{event.reason && <p>{event.reason}</p>}</li>)}</ol>
    <p className={styles.modalDemo}>Оплата при получении. В этом проекте реальные деньги не списываются.</p>
  </div></Modal>;
}
