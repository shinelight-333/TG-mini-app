import { useState } from 'react';
import { ArrowDown, ArrowUpRight, Clock3, Coffee, Info, Leaf, MapPin } from 'lucide-react';
import { categories, demoMenu, formatPrice, shop } from '@coffee-grounds/shared';
import type { CategoryId, MenuProduct } from '@coffee-grounds/shared';
import { ProductArt } from './components/ProductArt.tsx';
import { Modal } from './components/Modal.tsx';
import styles from './styles/App.module.css';

export function App() {
  const [categoryId, setCategoryId] = useState<CategoryId>('coffee');
  const [selectedProduct, setSelectedProduct] = useState<MenuProduct | null>(null);
  const [showAbout, setShowAbout] = useState(false);
  const currentCategory = categories.find((category) => category.id === categoryId) ?? categories[0];
  const products = demoMenu.filter((product) => product.categoryId === categoryId);

  return (
    <div className={styles.shell}>
      <a className={styles.skipLink} href="#menu">Перейти к меню</a>
      <header className={styles.header}>
        <div className={styles.brand} aria-label={shop.name}>
          <span className={styles.brandMark}><Coffee size={24} strokeWidth={1.6} aria-hidden="true" /></span>
          <span className={styles.wordmark}>Coffee <span>Grounds</span></span>
        </div>
        <button type="button" className={styles.aboutButton} aria-label="О кофейне" onClick={() => setShowAbout(true)}><Info size={18} aria-hidden="true" /><span>О кофейне</span></button>
      </header>

      <main>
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

        <section id="menu" className={styles.menu} aria-labelledby="menu-title">
          <div className={styles.menuHeading}><div><span className={styles.eyebrow}>Наше меню</span><h2 id="menu-title">{currentCategory.subtitle}</h2></div><span className={styles.menuCount} aria-live="polite">В меню: {products.length}</span></div>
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
            {products.map((product) => (
              <button type="button" className={styles.product} key={product.id} onClick={() => setSelectedProduct(product)}
                aria-label={`${product.name}, от ${formatPrice(product.variants[0].priceKopecks)}. Посмотреть состав и размеры`}>
                <div className={`${styles.productArt} ${styles[product.categoryId]}`}>
                  {product.tag && <span className={styles.productTag}>{product.tag}</span>}
                  <ProductArt kind={product.art} />
                </div>
                <div className={styles.productCopy}><h3>{product.name}</h3><p>{product.variants.map((variant) => variant.label).join(' / ')}</p>
                  <div className={styles.productBottom}><span>{product.variants.length > 1 && <small>от </small>}{formatPrice(product.variants[0].priceKopecks)}</span><span className={styles.productArrow}><ArrowUpRight size={18} aria-hidden="true" /></span></div>
                </div>
              </button>
            ))}
          </div>
        </section>

        <section className={styles.pickupNote} aria-label="Самовывоз"><span className={styles.pickupIcon}><MapPin size={22} aria-hidden="true" /></span><div><h2>По пути за хорошим настроением</h2><p>Самовывоз · ежедневно {shop.opensAt}–{shop.closesAt}<br />Приём заказов до {shop.ordersCloseAt}, по московскому времени.</p></div></section>
      </main>

      <footer className={styles.footer}><span>Coffee Grounds</span><span>Демонстрационный проект для портфолио</span></footer>

      {selectedProduct && (
        <Modal labelId="product-title" onClose={() => setSelectedProduct(null)}>
          <div className={`${styles.modalArt} ${styles[selectedProduct.categoryId]}`}><ProductArt kind={selectedProduct.art} /></div>
          <div className={styles.modalBody}><span className={styles.eyebrow}>Coffee Grounds</span><h2 id="product-title">{selectedProduct.name}</h2><p>{selectedProduct.description}</p>
            <div className={styles.variantList}>{selectedProduct.variants.map((variant) => <div key={variant.id}><span>{variant.label}</span><strong>{formatPrice(variant.priceKopecks)}</strong></div>)}</div>
            <h3>Состав</h3><p>{selectedProduct.ingredients}</p><p className={styles.modalDemo}>Демонстрационное меню. Оформление заказов недоступно.</p>
          </div>
        </Modal>
      )}
      {showAbout && (
        <Modal labelId="about-title" onClose={() => setShowAbout(false)}>
          <div className={styles.aboutContent}><span className={styles.brandMark}><Coffee size={28} aria-hidden="true" /></span><span className={styles.eyebrow}>Твоя кофейная пауза</span><h2 id="about-title">Coffee Grounds</h2>
            <p>Место для любимого кофе, тёплых разговоров и небольших пауз в большом дне.</p>
            <dl className={styles.shopDetails}><div><dt>Часы работы</dt><dd>Ежедневно {shop.opensAt}–{shop.closesAt}</dd></div><div><dt>Приём заказов</dt><dd>До {shop.ordersCloseAt} · Москва</dd></div><div><dt>Получение</dt><dd>Самовывоз, оплата при получении</dd></div></dl>
            <p className={styles.modalDemo}>Это вымышленная кофейня для портфолио. Товары, цены и режим работы демонстрационные; реального адреса и приёма заказов нет.</p>
          </div>
        </Modal>
      )}
    </div>
  );
}
