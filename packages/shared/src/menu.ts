import type { MenuProduct, ModifierGroup } from './types.ts';

export const categories = [
  { id: 'coffee', name: 'Кофе', subtitle: 'Любимая классика' },
  { id: 'cold', name: 'Холодное', subtitle: 'Пауза со льдом' },
  { id: 'desserts', name: 'Десерты', subtitle: 'Что-нибудь к кофе' },
] as const;

export const modifierGroups: readonly ModifierGroup[] = [
  { id: 'milk', name: 'Молоко', options: [
    { id: 'milk-regular', name: 'Обычное', priceKopecks: 0 },
    { id: 'milk-oat', name: 'Овсяное', priceKopecks: 6000 },
    { id: 'milk-almond', name: 'Миндальное', priceKopecks: 7000 },
  ] },
  { id: 'syrup', name: 'Сироп', options: [
    { id: 'syrup-none', name: 'Без сиропа', priceKopecks: 0 },
    { id: 'syrup-vanilla', name: 'Ваниль', priceKopecks: 4000 },
    { id: 'syrup-caramel', name: 'Карамель', priceKopecks: 4000 },
    { id: 'syrup-hazelnut', name: 'Лесной орех', priceKopecks: 4000 },
  ] },
  { id: 'shot', name: 'Дополнительный эспрессо', options: [
    { id: 'shot-none', name: 'Без дополнительного шота', priceKopecks: 0 },
    { id: 'shot-extra', name: 'Дополнительный шот', priceKopecks: 6000 },
  ] },
];

// Fictional portfolio menu; shared with the database seed, never real inventory.
export const demoMenu: readonly MenuProduct[] = [
  {
    id: 'cappuccino', categoryId: 'coffee', name: 'Капучино',
    description: 'Тот самый баланс эспрессо и молока. Нежная пенка, мягкий вкус и повод немного замедлиться.',
    ingredients: 'Эспрессо, молоко.', art: 'cup', tag: 'Любимый', available: true,
    variants: [
      { id: 'cappuccino-250', label: '250 мл', volumeMl: 250, priceKopecks: 24000 },
      { id: 'cappuccino-350', label: '350 мл', volumeMl: 350, priceKopecks: 29000 },
    ], modifierGroupIds: ['milk', 'syrup', 'shot'],
  },
  {
    id: 'latte', categoryId: 'coffee', name: 'Латте',
    description: 'Больше молока, больше нежности. Лёгкая кофейная нота и бархатная текстура.',
    ingredients: 'Эспрессо, молоко.', art: 'cup', available: true,
    variants: [
      { id: 'latte-300', label: '300 мл', volumeMl: 300, priceKopecks: 27000 },
      { id: 'latte-400', label: '400 мл', volumeMl: 400, priceKopecks: 32000 },
    ], modifierGroupIds: ['milk', 'syrup', 'shot'],
  },
  {
    id: 'flat-white', categoryId: 'coffee', name: 'Флэт уайт',
    description: 'Двойной эспрессо под тонким слоем молочной пенки. Для тех, кто любит кофе поярче.',
    ingredients: 'Двойной эспрессо, молоко.', art: 'cup', available: true,
    variants: [{ id: 'flat-white-200', label: '200 мл', volumeMl: 200, priceKopecks: 26000 }],
    modifierGroupIds: ['milk', 'shot'],
  },
  {
    id: 'raf', categoryId: 'coffee', name: 'Ванильный раф',
    description: 'Сливочный кофе с натуральной ванилью. Почти десерт — только в любимой чашке.',
    ingredients: 'Эспрессо, сливки, ванильный сахар.', art: 'cup', tag: 'Нежный', available: true,
    variants: [
      { id: 'raf-300', label: '300 мл', volumeMl: 300, priceKopecks: 31000 },
      { id: 'raf-400', label: '400 мл', volumeMl: 400, priceKopecks: 36000 },
    ], modifierGroupIds: ['shot'],
  },
  {
    id: 'americano', categoryId: 'coffee', name: 'Американо',
    description: 'Чистый кофейный вкус с шоколадными нотами. Ничего лишнего.',
    ingredients: 'Эспрессо, вода.', art: 'cup', available: true,
    variants: [
      { id: 'americano-250', label: '250 мл', volumeMl: 250, priceKopecks: 19000 },
      { id: 'americano-350', label: '350 мл', volumeMl: 350, priceKopecks: 22000 },
    ], modifierGroupIds: ['shot'],
  },
  {
    id: 'espresso', categoryId: 'coffee', name: 'Эспрессо',
    description: 'Маленькая чашка с большим характером. Насыщенный вкус и плотная крема.',
    ingredients: 'Кофе, вода.', art: 'cup', available: true,
    variants: [{ id: 'espresso-40', label: '40 мл', volumeMl: 40, priceKopecks: 16000 }],
    modifierGroupIds: [],
  },
  {
    id: 'iced-latte', categoryId: 'cold', name: 'Айс-латте',
    description: 'Любимый латте в прохладном исполнении: эспрессо, молоко и много льда.',
    ingredients: 'Эспрессо, молоко, лёд.', art: 'iced', available: true,
    variants: [{ id: 'iced-latte-400', label: '400 мл', volumeMl: 400, priceKopecks: 29000 }],
    modifierGroupIds: ['milk', 'syrup'],
  },
  {
    id: 'espresso-tonic', categoryId: 'cold', name: 'Эспрессо-тоник',
    description: 'Искристый тоник, эспрессо и долька апельсина. Освежающий кофейный контраст.',
    ingredients: 'Эспрессо, тоник, апельсин, лёд.', art: 'tonic', available: true,
    variants: [{ id: 'espresso-tonic-350', label: '350 мл', volumeMl: 350, priceKopecks: 32000 }],
    modifierGroupIds: ['shot'],
  },
  {
    id: 'berry-lemonade', categoryId: 'cold', name: 'Ягодный лимонад',
    description: 'Ягодная свежесть с лёгкой кислинкой. Для большой паузы в жаркий день.',
    ingredients: 'Ягодное пюре, лимон, газированная вода, лёд.', art: 'lemonade', available: true,
    variants: [{ id: 'berry-lemonade-400', label: '400 мл', volumeMl: 400, priceKopecks: 25000 }],
    modifierGroupIds: [],
  },
  {
    id: 'croissant', categoryId: 'desserts', name: 'Круассан',
    description: 'Хрустящая корочка, воздушные слои и вкус сливочного масла. Идеальная пара к кофе.',
    ingredients: 'Пшеничная мука, сливочное масло, молоко, сахар, дрожжи, яйцо, соль.',
    art: 'croissant', available: true,
    variants: [{ id: 'croissant-1', label: '1 шт. · 80 г', priceKopecks: 19000 }], modifierGroupIds: [],
  },
  {
    id: 'cheesecake', categoryId: 'desserts', name: 'Чизкейк',
    description: 'Сливочная классика на тонкой песочной основе. Нежный, без лишней сладости.',
    ingredients: 'Сливочный сыр, сливки, яйцо, сахар, пшеничное печенье, сливочное масло.',
    art: 'cake', available: true,
    variants: [{ id: 'cheesecake-1', label: '1 шт. · 130 г', priceKopecks: 31000 }], modifierGroupIds: [],
  },
  {
    id: 'brownie', categoryId: 'desserts', name: 'Брауни',
    description: 'Насыщенный шоколад, тонкая корочка и мягкая середина.',
    ingredients: 'Тёмный шоколад, сливочное масло, яйцо, сахар, пшеничная мука.',
    art: 'brownie', available: true,
    variants: [{ id: 'brownie-1', label: '1 шт. · 90 г', priceKopecks: 26000 }], modifierGroupIds: [],
  },
];
