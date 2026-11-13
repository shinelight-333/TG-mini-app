import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUpRight, Clock3, Coffee, Info, Leaf, MapPin, ShoppingBag } from 'lucide-react';
import { formatPrice, isProductOrderable, quoteCart, shop } from '@coffee-grounds/shared';
import type { Catalog, CategoryId, MenuProduct, OrderView } from '@coffee-grounds/shared';
import { ProductArt } from './components/ProductArt.tsx';
import { Modal } from './components/Modal.tsx';
import { ProductPicker } from './components/ProductPicker.tsx';
import { Cart } from './components/Cart.tsx';
import { requestJson } from './api.ts';
import { useCart } from './use-cart.ts';
import { useTelegram, useTelegramNavigation } from './telegram.ts';
import { Checkout } from './components/Checkout.tsx';
import { clearPendingOrder, hasPendingOrder } from './pending-order.ts';
import { CommerceContext } from './commerce.tsx';
import { DEMO_KEY, DEMO_USER } from './demo-store.ts';
import { demoRequest } from './demo-client.ts';
import { storageKey } from './cart-storage.ts';
import type { Login } from './telegram.ts';
import styles from './styles/App.module.css';

const Orders = lazy(() => import('./components/Orders.tsx').then((module) => ({ default: module.Orders })));
const OrderDetails = lazy(() => import('./components/Orders.tsx').then((module) => ({ default: module.OrderDetails })));
const MenuAdmin = lazy(() => import('./components/MenuAdmin.tsx'));
const RepeatOrder = lazy(() => import('./components/RepeatOrder.tsx'));
const demoLogin: Login = { token: '', expiresAt: '', user: { id: DEMO_USER, telegramId: DEMO_USER, firstName: 'Демо-гость', isAdmin: true } };

export function App() {
  const [categoryId, setCategoryId] = useState<CategoryId>('coffee');
  const [selectedProduct, setSelectedProduct] = useState<MenuProduct | null>(null);
  const [showAbout, setShowAbout] = useState(false);
  const [showCart, setShowCart] = useState(false);
  const [showCheckout, setShowCheckout] = useState(false);
  const [page, setPage] = useState<'menu' | 'orders' | 'staff' | 'manage'>('menu');
  const [repeatOrder, setRepeatOrder] = useState<OrderView | null>(null);
  const [showReset, setShowReset] = useState(false);
  const [resetError, setResetError] = useState('');
  const [selectedOrder, setSelectedOrder] = useState<{ order: OrderView; staff: boolean } | null>(null);
  const [ordersRefresh, setOrdersRefresh] = useState(0);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [catalogError, setCatalogError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [announcement, setAnnouncement] = useState('');
  const auth = useTelegram();
  const demo = auth.status === 'demo';
  const login = auth.status === 'verified' ? auth.login : demo ? demoLogin : null;
  const api = demo ? demoRequest : requestJson;
  const commerce = useMemo(() => ({ request: api, demo }), [api, demo]);
  const cart = useCart(auth.status === 'demo' ? 'demo' : auth.status === 'verified' ? `telegram:${auth.login.user.telegramId}` : null);
  const closeModal = useCallback(() => { setSelectedProduct(null); setShowAbout(false); setShowCart(false); setShowCheckout(false); setSelectedOrder(null); setRepeatOrder(null); setShowReset(false); }, []);
  const modalOpen = Boolean(selectedProduct || showAbout || showCart || showCheckout || selectedOrder || repeatOrder || showReset);
  const goBack = useCallback(() => { if (modalOpen) closeModal(); else setPage('menu'); }, [modalOpen, closeModal]);
  useTelegramNavigation(modalOpen || page !== 'menu', goBack, cart.items.length > 0);
  useEffect(() => { if (auth.status === 'error') { setPage('menu'); closeModal(); } }, [auth.status, closeModal]);
  const pendingOrder = Boolean(login && hasPendingOrder(login.user.telegramId));
  useEffect(() => {
    if (auth.status === 'loading' || auth.status === 'error') return;
    const controller = new AbortController();
    setCatalogError('');
    void api<Catalog>('/api/catalog', { signal: controller.signal }).then((data) => {
      if (controller.signal.aborted) return;
      setCatalog(data);
      setCategoryId((current) => data.categories.some((category) => category.id === current) ? current : data.categories[0]?.id ?? 'coffee');
    }).catch((error: unknown) => { if (!controller.signal.aborted) setCatalogError(error instanceof Error ? error.message : 'Меню временно недоступно.'); });
    return () => controller.abort();
  }, [attempt, api, auth.status]);
  const categories = catalog?.categories ?? [];
  const currentCategory = categories.find((category) => category.id === categoryId);
  const products = catalog?.products.filter((product) => product.categoryId === categoryId) ?? [];
  const total = catalog ? quoteCart(catalog, cart.items).totalKopecks : null;
  const count = cart.items.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <CommerceContext.Provider value={commerce}><Suspense fallback={<p className={styles.loadState} role="status">Открываем раздел…</p>}><div className={styles.shell}>
      <a className={styles.skipLink} href="#menu">Перейти к меню</a>
      <header className={styles.header}>
        <div className={styles.brand} aria-label={shop.name}>
          <span className={styles.brandMark}><Coffee size={24} strokeWidth={1.6} aria-hidden="true" /></span>
          <span className={styles.wordmark}>Coffee <span>Grounds</span></span>
        </div>
        <button type="button" className={styles.aboutButton} aria-label="О кофейне" onClick={() => setShowAbout(true)}><Info size={18} aria-hidden="true" /><span>О кофейне</span></button>
      </header>
      {login && <nav className={styles.appNav} aria-label="Раздел приложения">
        <button type="button" aria-current={page === 'menu' ? 'page' : undefined} onClick={() => { setPage('menu'); setAttempt((value) => value + 1); }}>Меню</button>
        <button type="button" aria-current={page === 'orders' ? 'page' : undefined} onClick={() => setPage('orders')}>Мои заказы</button>
        {login.user.isAdmin && <button type="button" aria-current={page === 'staff' || page === 'manage' ? 'page' : undefined} onClick={() => setPage('staff')}>{demo ? 'Демо-админка' : 'Сотрудник'}</button>}
      </nav>}
      {demo && <aside className={styles.demoBanner}><strong>Попробуй как гость и сотрудник</strong><p>Меню и заказы сохраняются только в этом браузере. Время в демо — 11:00 по Москве. Сообщения не отправляются, деньги не списываются.</p>
        <button type="button" className={styles.textButton} onClick={() => { setResetError(''); setShowReset(true); }}>Сбросить демо</button></aside>}
      {(page === 'staff' || page === 'manage') && login?.user.isAdmin && <nav className={styles.appNav} aria-label="Рабочее место сотрудника">
        <button type="button" aria-current={page === 'staff' ? 'page' : undefined} onClick={() => setPage('staff')}>Заказы</button>
        <button type="button" aria-current={page === 'manage' ? 'page' : undefined} onClick={() => setPage('manage')}>Управление меню</button>
      </nav>}
      {pendingOrder && <button type="button" className={styles.secondaryButton} onClick={() => setShowCheckout(true)}>Проверить незавершённое оформление</button>}

      {page === 'menu' && <main>
        <div className={styles.intro}><p>{shop.tagline}</p><span><Clock3 size={14} aria-hidden="true" />{shop.opensAt}–{shop.closesAt}</span></div>
        <section className={styles.hero} aria-labelledby="hero-title">
          <div className={styles.heroCopy}>
            <span className={styles.eyebrow}>Немного тепла в твоём дне</span>
            <h1 id="hero-title">Хороший день<br />начинается<br className={styles.mobileBreak} /> с кофе<span>.</span></h1>
            <p>Любимый напиток и маленькая пауза.<br />Всё, что нужно прямо сейчас.</p>
            <a href="#menu" className={styles.heroLink}>Выбрать напиток <ArrowDown size={17} aria-hidden="true" /></a>
          </div>
          <div className={styles.heroArt}>
            <div className={styles.heroHalo} />
            <ProductArt kind="cup" hero className={styles.heroCup} />
            <span className={styles.heroStamp}><Leaf size={16} aria-hidden="true" />С заботой<br />в каждой чашке</span>
          </div>
        </section>

        <div className={styles.demoNotice}><span className={styles.demoDot} /><p>Демо-кофейня <span>· Реальные заказы не принимаются</span></p></div>
        <p className={styles.sessionStatus} role="status">{auth.status === 'loading' ? 'Подключаемся…'
          : auth.status === 'verified' ? `${auth.login.user.firstName}, добро пожаловать! Вход через Telegram подтверждён.`
          : auth.status === 'error' ? auth.message : 'Демо в браузере · можно оформить заказ и попробовать роль сотрудника.'}</p>
        {cart.warning && <p className={styles.error} role="status">{cart.warning}</p>}

        <section id="menu" className={styles.menu} aria-labelledby="menu-title">
          <div className={styles.menuHeading}><div><span className={styles.eyebrow}>Наше меню</span><h2 id="menu-title">{currentCategory?.subtitle ?? 'Кофе и маленькие радости'}</h2></div>{catalog && <span className={styles.menuCount} aria-live="polite">В меню: {products.length}</span>}</div>
          {catalogError ? <div className={styles.loadState} role="alert"><p>{catalogError}</p><button type="button" className={styles.secondaryButton} onClick={() => setAttempt(attempt + 1)}>Загрузить меню снова</button></div>
            : !catalog ? <p className={styles.loadState} role="status">Готовим меню…</p> : !products.length && <p className={styles.loadState}>В этой категории пока нет товаров.</p>}
          <div className={styles.categories} role="group" aria-label="Категория меню">
            {categories.map((category) => (
              <button type="button" key={category.id} aria-pressed={categoryId === category.id}
                className={`${styles.category} ${categoryId === category.id ? styles.categoryActive : ''}`}
                onClick={() => setCategoryId(category.id)}>
                {category.id === 'coffee' && <Coffee size={17} aria-hidden="true" />}{category.name}
              </button>
            ))}
          </div>
          <div className={styles.productGrid}>
            {products.map((product) => {
              const variants = product.variants.filter((variant) => variant.available !== false);
              const available = isProductOrderable(product, catalog!);
              const minimumPrice = Math.min(...variants.map((variant) => variant.priceKopecks));
              return <button type="button" className={styles.product} key={product.id} onClick={() => setSelectedProduct(product)}
                aria-label={`${product.name}, ${available ? `от ${formatPrice(minimumPrice)}. Выбрать размер и добавки` : 'нет в наличии'}`}>
                <div className={`${styles.productArt} ${styles[product.categoryId]}`}>
                  {product.tag && <span className={styles.productTag}>{product.tag}</span>}
                  <ProductArt kind={product.art} />
                </div>
                <div className={styles.productCopy}><h3>{product.name}</h3><p>{product.variants.map((variant) => variant.label).join(' / ')}</p>
                  <div className={styles.productBottom}><span>{available ? <>{variants.length > 1 && <small>от </small>}{formatPrice(minimumPrice)}</> : <small>Нет в наличии</small>}</span><span className={styles.productArrow}><ArrowUpRight size={18} aria-hidden="true" /></span></div>
                </div>
              </button>;
            })}
          </div>
        </section>

        <section className={styles.pickupNote} aria-label="Самовывоз"><span className={styles.pickupIcon}><MapPin size={22} aria-hidden="true" /></span><div><h2>По пути за хорошим настроением</h2><p>Самовывоз · ежедневно {shop.opensAt}–{shop.closesAt}<br />Приём заказов до {shop.ordersCloseAt}, по московскому времени.</p></div></section>
      </main>}
      {(page === 'orders' || page === 'staff') && login && <main><Orders key={page} token={login.token} staff={page === 'staff'} refresh={ordersRefresh}
        onSelect={(order) => setSelectedOrder({ order, staff: page === 'staff' })} onRepeat={setRepeatOrder} repeatBlocked={pendingOrder} /></main>}
      {page === 'manage' && login?.user.isAdmin && <main><MenuAdmin token={login.token} onCatalog={setCatalog} /></main>}

      <footer className={styles.footer}><span>Coffee Grounds</span><span>Демонстрационный проект для портфолио</span></footer>
      <p className={styles.srOnly} role="status">{announcement}</p>
      {page === 'menu' && catalog && cart.ready && <div className={styles.cartDock}><button type="button" onClick={() => setShowCart(true)} className={styles.cartButton}>
        <ShoppingBag size={20} aria-hidden="true" /><span>Корзина{count > 0 && ` · ${count}`}</span><strong>{count ? total !== null ? `≈ ${formatPrice(total)}` : 'Проверить' : 'Выбрать кофе'}</strong>
      </button></div>}

      {selectedProduct && catalog && <ProductPicker key={selectedProduct.id} product={selectedProduct} catalog={catalog} enabled={cart.ready} onClose={closeModal}
        onAdd={(item) => { const error = cart.add(item); if (!error) setAnnouncement(`${selectedProduct.name} добавлен в корзину. Всего: ${count + item.quantity}.`); return error; }} />}
      {showCart && catalog && cart.ready && <Cart items={cart.items} catalog={catalog} storageWarning={cart.warning} onClose={closeModal} onUpdate={cart.update} onAcceptPrices={cart.acceptPrices}
        canCheckout={Boolean(login)} onCheckout={() => { setShowCart(false); setShowCheckout(true); }} />}
      {showCheckout && login && <Checkout items={cart.items} login={login} onClose={closeModal}
        onBack={() => { setShowCheckout(false); setShowCart(true); setAttempt(attempt + 1); }}
        onSuccess={(order, submitted) => {
          try { cart.complete(order.id, submitted); }
          catch { throw new Error('Заказ создан, но корзина не обновилась. Включите сохранение данных и повторите проверку оформления.'); }
          setShowCheckout(false); setPage('orders'); setSelectedOrder({ order, staff: false }); setOrdersRefresh((value) => value + 1);
        }} />}
      {selectedOrder && login && <OrderDetails key={selectedOrder.order.id} initial={selectedOrder.order} token={login.token}
        staff={selectedOrder.staff} onClose={closeModal} onChanged={() => setOrdersRefresh((value) => value + 1)} repeatBlocked={pendingOrder}
        onRepeat={(order) => { setSelectedOrder(null); setRepeatOrder(order); }} />}
      {repeatOrder && login && <RepeatOrder id={repeatOrder.id} token={login.token} hasCart={cart.items.length > 0} onClose={closeModal}
        onApply={(items) => { cart.replace(items); setRepeatOrder(null); setPage('menu'); setShowCart(true); setAttempt((value) => value + 1); }} />}
      {demo && showReset && <Modal labelId="reset-title" onClose={closeModal}><div className={styles.cartBody}><h2 id="reset-title">Начать демо заново?</h2>
        <p className={styles.quoteStatus}>Очистятся локальные заказы и корзина, восстановится исходное демо-меню.</p>{resetError && <p className={styles.error}>{resetError}</p>}
        <button type="button" className={styles.primaryButton} onClick={() => {
          try { localStorage.removeItem(DEMO_KEY); localStorage.removeItem(storageKey('demo')); clearPendingOrder(DEMO_USER); location.reload(); }
          catch { setResetError('Браузер не разрешил сброс. Проверьте доступ к локальному хранилищу.'); }
        }}>Подтвердить сброс</button><button type="button" className={styles.secondaryButton} onClick={closeModal}>Оставить данные</button></div></Modal>}
      {showAbout && (
        <Modal labelId="about-title" onClose={() => setShowAbout(false)}>
          <div className={styles.aboutContent}><span className={styles.brandMark}><Coffee size={28} aria-hidden="true" /></span><span className={styles.eyebrow}>Твоя кофейная пауза</span><h2 id="about-title">Coffee Grounds</h2>
            <p>Место для любимого кофе, тёплых разговоров и небольших пауз в большом дне.</p>
            <dl className={styles.shopDetails}><div><dt>Часы работы</dt><dd>Ежедневно {shop.opensAt}–{shop.closesAt}</dd></div><div><dt>Приём заказов</dt><dd>До {shop.ordersCloseAt} · Москва</dd></div><div><dt>Получение</dt><dd>Самовывоз, оплата при получении</dd></div></dl>
            <p className={styles.modalDemo}>Это вымышленная кофейня для портфолио. Товары, цены и режим работы демонстрационные; реального адреса и приёма заказов нет.</p>
          </div>
        </Modal>
      )}
    </div></Suspense></CommerceContext.Provider>
  );
}
