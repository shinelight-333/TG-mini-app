import { categories, demoMenu, modifierGroups } from '@coffee-grounds/shared';
import { createDatabase } from './database.ts';

const database = createDatabase();

try {
  await database.$transaction(async (transaction) => {
    for (const [position, category] of categories.entries()) {
      await transaction.category.upsert({
        where: { id: category.id },
        create: { id: category.id, name: category.name, position },
        update: {},
      });
    }

    for (const group of modifierGroups) {
      await transaction.modifierGroup.upsert({
        where: { id: group.id }, create: { id: group.id, name: group.name }, update: {},
      });
      for (const [position, option] of group.options.entries()) {
        await transaction.modifierOption.upsert({
          where: { id: option.id }, create: { ...option, groupId: group.id, position }, update: {},
        });
      }
    }

    for (const [position, product] of demoMenu.entries()) {
      await transaction.product.upsert({
        where: { id: product.id },
        create: {
          id: product.id, categoryId: product.categoryId, name: product.name,
          description: product.description, ingredients: product.ingredients,
          art: product.art, tag: product.tag ?? null, available: product.available, position,
        },
        // Re-running the seed must not overwrite future edits in the admin area.
        update: {},
      });
      for (const [variantPosition, variant] of product.variants.entries()) {
        await transaction.productVariant.upsert({
          where: { id: variant.id },
          create: { ...variant, volumeMl: variant.volumeMl ?? null, productId: product.id, position: variantPosition },
          update: {},
        });
      }
      for (const groupId of product.modifierGroupIds) {
        await transaction.productModifierGroup.upsert({
          where: { productId_groupId: { productId: product.id, groupId } },
          create: { productId: product.id, groupId }, update: {},
        });
      }
    }
  }, { timeout: 30_000 });
  console.info('Demo menu seeded. Existing products and orders were preserved.');
} catch {
  console.error('Seeding failed. Check database availability and apply migrations first.');
  process.exitCode = 1;
} finally {
  await database.$disconnect();
}
