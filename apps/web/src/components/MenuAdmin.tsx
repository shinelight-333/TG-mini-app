import { useEffect, useState } from 'react';
import { formatPrice, isMenuChange, isProductOrderable, productArts, productDraft } from '@coffee-grounds/shared';
import type { Catalog, MenuChange, MenuSnapshot, ModifierOption, ProductDraft } from '@coffee-grounds/shared';
import { useCommerce } from '../commerce.tsx';
import { Modal } from './Modal.tsx';
import styles from '../styles/App.module.css';

function Money({ label, value, onChange }: { label: string; value: number; onChange(value: number): void }) {
  const [text, setText] = useState(String(value / 100));
  useEffect(() => { if (Number.isFinite(value) && Math.round(Number(text.replace(',', '.')) * 100) !== value) setText(String(value / 100)); }, [value, text]);
  return <label>{label}<input required inputMode="decimal" value={text} maxLength={8} pattern="[0-9]+([.,][0-9]{1,2})?" onChange={(event) => {
    const raw = event.target.value; setText(raw);
    onChange(/^\d{1,5}([.,]\d{0,2})?$/.test(raw) ? Math.round(Number(raw.replace(',', '.')) * 100) : NaN);
  }} /><small>От 0 до 10 000 ₽</small></label>;
}
const artLabels = { cup: 'Чашка кофе', iced: 'Айс-кофе', tonic: 'Тоник', lemonade: 'Лимонад', croissant: 'Круассан', cake: 'Чизкейк', brownie: 'Брауни' };

export default function MenuAdmin({ token, onCatalog }: { token: string; onCatalog(catalog: Catalog): void }) {
  const { request, demo } = useCommerce();
  const [snapshot, setSnapshot] = useState<MenuSnapshot | null>(null);
  const [product, setProduct] = useState<ProductDraft | null>(null);
  const [option, setOption] = useState<ModifierOption | null>(null);
  const [tab, setTab] = useState<'products' | 'options'>('products');
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const [saved, setSaved] = useState('');
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const abort = new AbortController(); setError('');
    void request<MenuSnapshot>('/api/staff/menu', { signal: abort.signal, headers: { Authorization: `Bearer ${token}` } })
      .then((result) => { if (!abort.signal.aborted) setSnapshot(result); })
      .catch((error: unknown) => { if (!abort.signal.aborted) setError(error instanceof Error ? error.message : 'Не удалось загрузить меню.'); });
    return () => abort.abort();
  }, [request, token, attempt]);
  const close = () => { if (!busy) { setProduct(null); setOption(null); setFormError(''); } };
  async function save(change: MenuChange) {
    if (busy) return;
    if (!isMenuChange(change)) { setFormError('Проверьте обязательные поля и цены: от 0 до 10 000 ₽, до двух знаков после запятой.'); return; }
    setBusy(true); setFormError(''); setSaved('');
    try {
      const result = await request<MenuSnapshot>('/api/staff/menu', { method: 'PATCH', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(change) });
      setSnapshot(result); onCatalog(result.catalog); setProduct(null); setOption(null); setSaved('Изменения сохранены.');
    } catch (error) { setFormError(error instanceof Error ? error.message : 'Сохранение не подтверждено. Закройте редактор и обновите меню перед повтором.'); }
    finally { setBusy(false); }
  }
  return <section className={styles.ordersPage} aria-labelledby="manage-title"><span className={styles.eyebrow}>{demo ? 'Локальная демо-админка' : 'Рабочее место сотрудника'}</span>
    <h1 id="manage-title">Управление меню</h1><p className={styles.quoteStatus}>Цены и наличие обновляются для новых заказов. Состав уже созданных заказов сохраняется.</p>
    <div className={styles.ordersToolbar}><div className={styles.appNav}><button type="button" aria-pressed={tab === 'products'} onClick={() => setTab('products')}>Товары</button>
      <button type="button" aria-pressed={tab === 'options'} onClick={() => setTab('options')}>Добавки</button></div>
      <button type="button" className={styles.secondaryButton} onClick={() => { setAttempt(attempt + 1); setSaved(''); }}>Обновить меню</button></div>
    {error && <p className={styles.error} role="alert">{error}</p>}{saved && <p className={styles.notice} role="status">{saved}</p>}
    {!snapshot && !error && <p role="status">Загружаем меню…</p>}
    {snapshot && tab === 'products' && <><div className={styles.menuAdminTools}><label>Поиск товара<input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Например, капучино" /></label>
      <button type="button" className={styles.primaryButton} onClick={() => { setFormError(''); setProduct(productDraft(undefined, snapshot.catalog.categories[0]?.id)); }}>Добавить товар</button></div>
      <div className={styles.orderGrid}>{snapshot.catalog.products.filter((entry) => entry.name.toLocaleLowerCase('ru').includes(search.toLocaleLowerCase('ru'))).map((entry) => <article className={styles.orderCard} key={entry.id}>
        <h2 className={styles.adminProductTitle}>{entry.name}</h2><p>{isProductOrderable(entry, snapshot.catalog) ? 'В продаже' : 'Недоступен для заказа'} · {snapshot.catalog.categories.find((category) => category.id === entry.categoryId)?.name}</p>
        <ul className={styles.orderItems}>{entry.variants.map((variant) => <li key={variant.id}><div><span>{variant.label}{variant.available === false ? ' · нет в наличии' : ''}</span><strong>{formatPrice(variant.priceKopecks)}</strong></div></li>)}</ul>
        <button type="button" className={styles.secondaryButton} onClick={() => { setFormError(''); setProduct(productDraft(entry)); }}>Изменить {entry.name}</button>
      </article>)}</div></>}
    {snapshot && tab === 'options' && <><p className={styles.notice}>Добавки общие для всех напитков, где они используются.</p>
      {snapshot.catalog.modifierGroups.map((group) => <section key={group.id} className={styles.adminGroup}><h2>{group.name}</h2><div className={styles.orderGrid}>{group.options.map((entry) => <article key={entry.id} className={styles.orderCard}>
        <h3 className={styles.adminProductTitle}>{entry.name}</h3><p>{formatPrice(entry.priceKopecks)} · {entry.available === false ? 'Недоступна' : 'Доступна'}</p>
        <button type="button" className={styles.secondaryButton} onClick={() => { setFormError(''); setOption({ ...entry }); }}>Изменить {entry.name}</button>
      </article>)}</div></section>)}</>}
    {snapshot && product && <Modal labelId="product-edit-title" onClose={close}><form className={styles.adminForm} onSubmit={(event) => { event.preventDefault(); void save({ revision: snapshot.revision, kind: 'product', product }); }}>
      <h2 id="product-edit-title">{product.id ? 'Изменить товар' : 'Новый товар'}</h2><fieldset disabled={busy}>
        <label>Название<input required maxLength={80} value={product.name} onChange={(event) => setProduct({ ...product, name: event.target.value })} /></label>
        <label>Категория<select value={product.categoryId} onChange={(event) => setProduct({ ...product, categoryId: event.target.value })}>{snapshot.catalog.categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
        <label>Описание<textarea maxLength={1000} rows={3} value={product.description} onChange={(event) => setProduct({ ...product, description: event.target.value })} /></label>
        <label>Состав<textarea maxLength={500} rows={2} value={product.ingredients} onChange={(event) => setProduct({ ...product, ingredients: event.target.value })} /></label>
        <label>Иллюстрация<select value={product.art} onChange={(event) => setProduct({ ...product, art: event.target.value as ProductDraft['art'] })}>{productArts.map((art) => <option key={art} value={art}>{artLabels[art]}</option>)}</select></label>
        <label>Метка на карточке<input maxLength={30} value={product.tag} onChange={(event) => setProduct({ ...product, tag: event.target.value })} placeholder="Например, новинка" /></label>
        <label className={styles.checkLabel}><input type="checkbox" checked={product.available} onChange={(event) => setProduct({ ...product, available: event.target.checked })} />Товар в продаже</label>
        <h3>Размеры и цены</h3>{product.variants.map((variant, index) => <div className={styles.variantEditor} key={variant.id ?? `new-${index}`}>
          <label>Размер {index + 1}<input required maxLength={60} value={variant.label} onChange={(event) => setProduct({ ...product, variants: product.variants.map((entry, i) => i === index ? { ...entry, label: event.target.value } : entry) })} /></label>
          <Money label={`Цена размера ${index + 1}, ₽`} value={variant.priceKopecks} onChange={(priceKopecks) => setProduct((current) => current && ({ ...current, variants: current.variants.map((entry, i) => i === index ? { ...entry, priceKopecks } : entry) }))} />
          <label className={styles.checkLabel}><input type="checkbox" checked={variant.available} onChange={(event) => setProduct({ ...product, variants: product.variants.map((entry, i) => i === index ? { ...entry, available: event.target.checked } : entry) })} />Размер {index + 1} в наличии</label>
          {variant.id === null && product.variants.length > 1 && <button type="button" className={styles.textButton} onClick={() => setProduct({ ...product, variants: product.variants.filter((_, i) => i !== index) })}>Убрать новый размер</button>}
        </div>)}
        <button type="button" className={styles.secondaryButton} disabled={product.variants.length >= 12} onClick={() => setProduct({ ...product, variants: [...product.variants, { id: null, label: '', priceKopecks: 0, available: true }] })}>Добавить размер</button>
        <h3>Группы добавок</h3>{snapshot.catalog.modifierGroups.map((group) => <label className={styles.checkLabel} key={group.id}><input type="checkbox" checked={product.modifierGroupIds.includes(group.id)} onChange={(event) => setProduct({ ...product, modifierGroupIds: event.target.checked ? [...product.modifierGroupIds, group.id] : product.modifierGroupIds.filter((id) => id !== group.id) })} />{group.name}</label>)}
      </fieldset>{formError && <p className={styles.error} role="alert">{formError}</p>}<button type="submit" className={styles.primaryButton} disabled={busy}>{busy ? 'Сохраняем…' : 'Сохранить товар'}</button>
      <button type="button" className={styles.secondaryButton} disabled={busy} onClick={close}>Закрыть без сохранения</button>
    </form></Modal>}
    {snapshot && option && <Modal labelId="option-edit-title" onClose={close}><form className={styles.adminForm} onSubmit={(event) => { event.preventDefault(); void save({ revision: snapshot.revision, kind: 'option', option: { ...option, available: option.available !== false } }); }}>
      <h2 id="option-edit-title">Изменить добавку</h2><fieldset disabled={busy}>
        <label>Название добавки<input required maxLength={80} value={option.name} onChange={(event) => setOption({ ...option, name: event.target.value })} /></label>
        <Money label="Доплата, ₽" value={option.priceKopecks} onChange={(priceKopecks) => setOption((current) => current && ({ ...current, priceKopecks }))} />
        <label className={styles.checkLabel}><input type="checkbox" checked={option.available !== false} onChange={(event) => setOption({ ...option, available: event.target.checked })} />Добавка доступна</label>
      </fieldset>{formError && <p className={styles.error} role="alert">{formError}</p>}<button type="submit" className={styles.primaryButton} disabled={busy}>{busy ? 'Сохраняем…' : 'Сохранить добавку'}</button>
      <button type="button" className={styles.secondaryButton} disabled={busy} onClick={close}>Закрыть без сохранения</button>
    </form></Modal>}
  </section>;
}
