import { createHash, randomUUID } from 'node:crypto';
import { applyMenuChange, isMenuChange } from '@coffee-grounds/shared';
import type { Catalog, MenuChange, MenuSnapshot } from '@coffee-grounds/shared';
import type { PrismaClient } from './generated/prisma/client.ts';
import type { SessionUser } from './auth-store.ts';
import { readCatalogInTransaction } from './catalog.ts';
import { DomainError } from './domain-error.ts';

export interface MenuAdminService { get(user: SessionUser): Promise<MenuSnapshot>; update(user: SessionUser, input: MenuChange): Promise<MenuSnapshot> }
const revision = (catalog: Catalog) => createHash('sha256').update(JSON.stringify(catalog)).digest('hex');
export function createMenuAdminService(database: PrismaClient, adminIds: Set<string>): MenuAdminService {
  const staff = (user: SessionUser) => { if (!adminIds.has(user.telegramId)) throw new DomainError(403, 'FORBIDDEN', 'Доступ только для сотрудника.'); };
  return {
    async get(user) {
      staff(user);
      return database.$transaction(async (tx) => { const catalog = await readCatalogInTransaction(tx); return { catalog, revision: revision(catalog) }; }, { isolationLevel: 'RepeatableRead' });
    },
    async update(user, input) {
      staff(user);
      if (!isMenuChange(input)) throw new DomainError(400, 'INVALID_MENU', 'Проверьте поля меню: цена от 0 до 10 000 ₽, название и размеры обязательны.');
      try {
        return await database.$transaction(async (tx) => {
          const before = await readCatalogInTransaction(tx);
          if (input.revision !== revision(before)) throw new DomainError(409, 'MENU_CHANGED', 'Меню уже изменилось. Обновите его перед сохранением.');
          let after: Catalog;
          try { after = applyMenuChange(before, input, randomUUID); }
          catch (error) { throw new DomainError(400, 'INVALID_MENU', error instanceof Error ? error.message : 'Некорректное меню.'); }
          if (input.kind === 'option') {
            const { id, ...data } = input.option;
            await tx.modifierOption.update({ where: { id }, data: { ...data, name: data.name.trim() } });
          } else {
            const product = input.product.id === null ? after.products.at(-1)! : after.products.find((entry) => entry.id === input.product.id)!;
            const data = { categoryId: product.categoryId, name: product.name, description: product.description, ingredients: product.ingredients,
              art: product.art, tag: product.tag ?? null, available: product.available };
            if (input.product.id === null) {
              const last = await tx.product.aggregate({ _max: { position: true } });
              await tx.product.create({ data: { id: product.id, ...data, position: (last._max.position ?? -1) + 1 } });
            } else await tx.product.update({ where: { id: product.id }, data });
            for (const [position, variant] of product.variants.entries()) {
              const data = { label: variant.label, priceKopecks: variant.priceKopecks, available: variant.available !== false, position };
              await tx.productVariant.upsert({ where: { id: variant.id }, create: { id: variant.id, productId: product.id, ...data }, update: data });
            }
            await tx.productModifierGroup.deleteMany({ where: { productId: product.id } });
            if (product.modifierGroupIds.length) await tx.productModifierGroup.createMany({ data: product.modifierGroupIds.map((groupId) => ({ productId: product.id, groupId })) });
          }
          const catalog = await readCatalogInTransaction(tx);
          return { catalog, revision: revision(catalog) };
        }, { isolationLevel: 'Serializable', timeout: 10_000 });
      } catch (error) {
        if (error && typeof error === 'object' && 'code' in error && error.code === 'P2034') throw new DomainError(409, 'MENU_CHANGED', 'Меню изменилось одновременно. Обновите его перед сохранением.');
        throw error;
      }
    },
  };
}
