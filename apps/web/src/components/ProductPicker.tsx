import { useState } from 'react';
import { formatPrice, MAX_QUANTITY, quoteCart } from '@coffee-grounds/shared';
import type { CartItem, Catalog, MenuProduct } from '@coffee-grounds/shared';
import { Modal } from './Modal.tsx';
import { ProductArt } from './ProductArt.tsx';
import styles from '../styles/App.module.css';

export function ProductPicker({ product, catalog, onClose, onAdd, enabled }: {
  product: MenuProduct; catalog: Catalog; onClose(): void; onAdd(item: CartItem): string | null; enabled: boolean;
}) {
  const [variantId, setVariantId] = useState(product.variants.find((variant) => variant.available !== false)?.id ?? '');
  const groups = product.modifierGroupIds.map((id) => catalog.modifierGroups.find((group) => group.id === id));
  const [choices, setChoices] = useState(() => Object.fromEntries(groups.map((group) => [group?.id ?? '', group?.options.find((option) => option.available !== false)?.id ?? ''])));
  const [quantity, setQuantity] = useState(1);
  const [error, setError] = useState('');
  const item: CartItem = { productId: product.id, variantId, optionIds: Object.values(choices).filter(Boolean), quantity, expectedUnitPriceKopecks: 0 };
  const line = quoteCart(catalog, [item]).lines[0]!;
  return <Modal labelId="product-title" onClose={onClose}>
    <div className={`${styles.modalArt} ${styles[product.categoryId] ?? ''}`}><ProductArt kind={product.art} /></div>
    <div className={styles.modalBody}><span className={styles.eyebrow}>На твой вкус</span><h2 id="product-title">{product.name}</h2><p>{product.description}</p>
      <fieldset className={styles.choices}><legend>Размер</legend><div>{product.variants.map((variant) =>
        <label key={variant.id} className={styles.choice}><input type="radio" name="size" value={variant.id} checked={variantId === variant.id}
          disabled={variant.available === false} onChange={() => setVariantId(variant.id)} /><span>{variant.label}<small>{variant.available === false ? 'Нет в наличии' : formatPrice(variant.priceKopecks)}</small></span></label>)}</div></fieldset>
      {groups.map((group) => group && <fieldset className={styles.choices} key={group.id}><legend>{group.name}</legend><div>{group.options.map((option) =>
        <label key={option.id} className={styles.choice}><input type="radio" name={group.id} value={option.id} checked={choices[group.id] === option.id}
          disabled={option.available === false} onChange={() => setChoices((current) => ({ ...current, [group.id]: option.id }))} />
          <span>{option.name}<small>{option.available === false ? 'Нет в наличии' : option.priceKopecks ? `+${formatPrice(option.priceKopecks)}` : 'Без доплаты'}</small></span></label>)}</div></fieldset>)}
      <div className={styles.quantityRow}><span>Количество</span><div className={styles.stepper}>
        <button type="button" aria-label="Уменьшить количество" disabled={quantity === 1} onClick={() => setQuantity(quantity - 1)}>−</button><output aria-label="Количество">{quantity}</output>
        <button type="button" aria-label="Увеличить количество" disabled={quantity === MAX_QUANTITY} onClick={() => setQuantity(quantity + 1)}>+</button></div></div>
      {(error || line.error) && <p className={styles.error} role="alert">{error || line.error}</p>}
      <button type="button" className={styles.primaryButton} disabled={!enabled || line.unitPriceKopecks === null}
        onClick={() => { const problem = onAdd({ ...item, expectedUnitPriceKopecks: line.unitPriceKopecks! }); if (problem) setError(problem); else onClose(); }}>
        Добавить{line.totalKopecks !== null && ` · ${formatPrice(line.totalKopecks)}`}</button>
      <h3>Состав основы</h3><p>{product.ingredients}</p><p className={styles.modalDemo}>Выбранные молоко, сироп и шот меняют состав. Демонстрационное меню, реальные заказы не принимаются.</p>
    </div>
  </Modal>;
}
