import { applyMenuChange, canChangeOrder, canonicalOrder, categories, demoMenu, getPickupOptions, isCartItems, isCreateOrderInput,
  isMenuChange, modifierGroups, quoteCart, repeatPreview } from '@coffee-grounds/shared';
import type { Catalog, CreateOrderInput, OrderView, OrderStatus } from '@coffee-grounds/shared';
import { ApiError } from './api.ts';
import type { ApiClient } from './api.ts';

export const DEMO_KEY = 'coffee-grounds:local-demo:v1';
export const DEMO_USER = 'browser-demo-v1';
interface SavedOrder { command: CreateOrderInput; view: OrderView }
interface DemoState { version: 1; revision: number; catalog: Catalog; orders: SavedOrder[] }
export interface DemoStorage { getItem(key: string): string | null; setItem(key: string, value: string): void; removeItem(key: string): void }
const initial = (): DemoState => ({ version: 1, revision: 0,
  catalog: structuredClone({ categories: [...categories], products: [...demoMenu], modifierGroups: [...modifierGroups] }), orders: [] });
// A visible simulation clock keeps the portfolio scenario usable outside shop hours.
export function demoNow(now = new Date()) {
  const date = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Moscow', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  return new Date(`${date}T08:00:00.000Z`);
}

export function createDemoApi(storage: DemoStorage, now = demoNow, newId = () => crypto.randomUUID()): ApiClient {
  function read(): DemoState {
    try {
      const raw = storage.getItem(DEMO_KEY);
      if (!raw) return initial();
      if (raw.length > 5_000_000) throw new Error();
      const state = JSON.parse(raw) as DemoState;
      if (state.version !== 1 || !Number.isSafeInteger(state.revision) || !Array.isArray(state.orders) || state.orders.length > 100
        || !Array.isArray(state.catalog?.products) || !Array.isArray(state.catalog.modifierGroups) || !Array.isArray(state.catalog.categories)
        || state.orders.some((order) => !isCreateOrderInput(order.command) || !order.view?.id || !Array.isArray(order.view.items))) throw new Error();
      return state;
    } catch { throw new ApiError('Не удалось прочитать демо. Разрешите локальное хранилище или сбросьте демо-данные.', 503, 'DEMO_STORAGE'); }
  }
  function save(state: DemoState) {
    try { storage.setItem(DEMO_KEY, JSON.stringify(state)); }
    catch { throw new ApiError('Не удалось сохранить демо на устройстве. Освободите место или разрешите локальное хранилище.', 503, 'DEMO_STORAGE'); }
  }
  return async <T>(path: string, init: RequestInit = {}): Promise<T> => {
    if (init.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    const url = new URL(path, 'https://local-demo.invalid');
    const method = init.method ?? 'GET';
    let body: any;
    try { body = typeof init.body === 'string' ? JSON.parse(init.body) : undefined; }
    catch { throw new ApiError('Некорректные данные.', 400); }
    const state = read();
    const fail = (message: string, code = 'INVALID_ORDER', status = 400): never => { throw new ApiError(message, status, code); };
    let result: unknown;
    if (method === 'GET' && url.pathname === '/api/catalog') result = state.catalog;
    else if (method === 'POST' && url.pathname === '/api/cart/quote') {
      if (!isCartItems(body?.items)) fail('Некорректная корзина.');
      result = quoteCart(state.catalog, body.items);
    } else if (method === 'GET' && url.pathname === '/api/pickup-slots') result = getPickupOptions(now());
    else if (method === 'GET' && url.pathname === '/api/staff/menu') result = { catalog: state.catalog, revision: String(state.revision) };
    else if (method === 'PATCH' && url.pathname === '/api/staff/menu') {
      if (!isMenuChange(body)) fail('Проверьте поля меню.', 'INVALID_MENU');
      if (body.revision !== String(state.revision)) fail('Меню уже изменилось. Обновите его.', 'MENU_CHANGED', 409);
      try { state.catalog = applyMenuChange(state.catalog, body, newId); }
      catch (error) { fail(error instanceof Error ? error.message : 'Некорректное меню.', 'INVALID_MENU'); }
      state.revision++; save(state); result = { catalog: state.catalog, revision: String(state.revision) };
    } else if (method === 'POST' && url.pathname === '/api/orders') {
      if (!isCreateOrderInput(body)) fail('Некорректный состав заказа.');
      const command = body as CreateOrderInput;
      const previous = state.orders.find((order) => order.command.idempotencyKey === command.idempotencyKey);
      if (previous) {
        if (JSON.stringify(canonicalOrder(previous.command)) !== JSON.stringify(canonicalOrder(command))) fail('Ключ уже использован. Откройте список заказов.', 'IDEMPOTENCY_CONFLICT', 409);
        result = previous.view;
      } else {
        if (state.orders.length >= 100) fail('В демо уже 100 заказов. Сбросьте демо для нового сценария.', 'DEMO_LIMIT', 409);
        const pickup = getPickupOptions(now());
        const pickupAt = command.pickupAt === 'ASAP' ? pickup.slots[0]?.value : command.pickupAt;
        if (!pickupAt || !pickup.slots.some((slot) => slot.value === pickupAt)) fail('Выберите актуальное время.', 'PICKUP_UNAVAILABLE', 409);
        const quote = quoteCart(state.catalog, command.items);
        if (!quote.valid || quote.hasPriceChanges) fail('Меню изменилось. Проверьте состав и цены в корзине.', 'CART_CHANGED', 409);
        const view: OrderView = { id: `demo-${newId()}`, number: state.orders.length + 1, version: 0, status: 'NEW', isDemo: true,
          pickupAt: pickupAt!, createdAt: now().toISOString(), comment: command.comment.trim() || null, cancellationReason: null,
          customerName: 'Демо-гость', totalKopecks: quote.totalKopecks!, events: [{ status: 'NEW', at: now().toISOString(), reason: null }],
          items: command.items.map((item, index) => {
            const product = state.catalog.products.find((product) => product.id === item.productId)!;
            return { name: product.name, variant: product.variants.find((variant) => variant.id === item.variantId)!.label, quantity: item.quantity,
              unitPriceKopecks: quote.lines[index]!.unitPriceKopecks!, totalKopecks: quote.lines[index]!.totalKopecks!,
              modifiers: product.modifierGroupIds.map((groupId) => state.catalog.modifierGroups.find((group) => group.id === groupId)!.options.find((option) => item.optionIds.includes(option.id))!.name) };
          }) };
        state.orders.push({ command, view }); save(state); result = view;
      }
    } else {
      const match = /^\/api\/(staff\/)?orders(?:\/([^/]+))?(?:\/(status|cancel|repeat))?$/.exec(url.pathname);
      if (!match) fail('Этот запрос недоступен в локальном демо.', 'NOT_FOUND', 404);
      const [, staff, id, action] = match!;
      if (!id && method === 'GET') {
        const cursor = Number(url.searchParams.get('cursor') ?? Number.MAX_SAFE_INTEGER);
        const status = url.searchParams.get('status');
        const rows = state.orders.map((entry) => entry.view).filter((order) => order.number < cursor && (!status || (status === 'active' ? !['COMPLETED', 'CANCELLED'].includes(order.status) : order.status === status))).sort((a, b) => b.number - a.number);
        result = { orders: rows.slice(0, 20), nextCursor: rows.length > 20 ? String(rows[19]!.number) : null };
      } else {
        const order = state.orders.find((entry) => entry.view.id === id);
        if (!order) fail('Заказ не найден.', 'ORDER_NOT_FOUND', 404);
        const found = order!;
        if (method === 'GET' && !action) result = found.view;
        else if (method === 'GET' && action === 'repeat' && !staff) result = repeatPreview(state.catalog, found.command.items);
        else if ((method === 'PATCH' && staff && action === 'status') || (method === 'POST' && !staff && action === 'cancel')) {
          const status: OrderStatus = staff ? body?.status : 'CANCELLED';
          const reason = staff && typeof body?.reason === 'string' ? body.reason.trim() : '';
          if (body?.version !== found.view.version) fail('Заказ уже изменился. Обновите его.', 'ORDER_CHANGED', 409);
          if (!canChangeOrder(found.view.status, status, Boolean(staff))) fail('Этот переход недоступен.', 'INVALID_TRANSITION', 409);
          if (reason.length > 500 || (staff && status === 'CANCELLED' && !reason)) fail('Укажите причину отмены.', 'REASON_REQUIRED');
          found.view = { ...found.view, status, version: found.view.version + 1, cancellationReason: status === 'CANCELLED' ? reason || 'Отменён клиентом' : null,
            events: [...found.view.events, { status, at: now().toISOString(), reason: reason || null }] };
          save(state); result = found.view;
        } else fail('Этот запрос недоступен в локальном демо.', 'NOT_FOUND', 404);
      }
    }
    return structuredClone(result) as T;
  };
}

