import { categories } from '@coffee-grounds/shared';
import type { Catalog, ProductArt } from '@coffee-grounds/shared';
import type { PrismaClient } from './generated/prisma/client.ts';
import type { Prisma } from './generated/prisma/client.ts';

const artwork = new Set<string>(['cup', 'iced', 'tonic', 'lemonade', 'croissant', 'cake', 'brownie']);

export async function readCatalog(database: PrismaClient): Promise<Catalog> {
  return database.$transaction((tx) => readCatalogInTransaction(tx), { isolationLevel: 'RepeatableRead' });
}

export async function readCatalogInTransaction(database: Prisma.TransactionClient): Promise<Catalog> {
  const categoryRows = await database.category.findMany({ orderBy: [{ position: 'asc' }, { id: 'asc' }] });
  const productRows = await database.product.findMany({ orderBy: [{ position: 'asc' }, { id: 'asc' }], include: {
      variants: { orderBy: [{ position: 'asc' }, { id: 'asc' }] }, modifiers: { orderBy: { groupId: 'asc' } },
  } });
  const groupRows = await database.modifierGroup.findMany({ orderBy: { id: 'asc' }, include: { options: { orderBy: [{ position: 'asc' }, { id: 'asc' }] } } });
  return {
    categories: categoryRows.map((row) => ({ id: row.id, name: row.name, subtitle: categories.find((entry) => entry.id === row.id)?.subtitle ?? row.name })),
    products: productRows.map((row) => ({ id: row.id, categoryId: row.categoryId, name: row.name,
      description: row.description, ingredients: row.ingredients, art: artwork.has(row.art) ? row.art as ProductArt : 'cup',
      ...(row.tag ? { tag: row.tag } : {}), available: row.available,
      variants: row.variants.map((variant) => ({ id: variant.id, label: variant.label,
        priceKopecks: variant.priceKopecks, available: variant.available,
        ...(variant.volumeMl === null ? {} : { volumeMl: variant.volumeMl }) })),
      modifierGroupIds: row.modifiers.map((relation) => relation.groupId),
    })),
    modifierGroups: groupRows.map((group) => ({ id: group.id, name: group.name,
      options: group.options.map((option) => ({ id: option.id, name: option.name, priceKopecks: option.priceKopecks, available: option.available })) })),
  };
}
