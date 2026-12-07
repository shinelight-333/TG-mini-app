# Coffee Grounds — Telegram Mini App

Fullstack-приложение кофейни для Telegram (Mini App + бот) с витриной напитков, корзиной, оформлением заказов, ролью сотрудника и очередью уведомлений. Проект создан в парадигме **AI-assisted development (Vibe Coding)** и включает автономное браузерное демо.

**[Открыть живое браузерное демо](https://github.io)** | **[Посмотреть видео-демо](docs/coffee-grounds-demo.mp4)**

![Обложка проекта Coffee Grounds](docs/coffee-grounds-cover.png)

---

## AI-пайплайн и процесс разработки (Vibe Coding)

Монорепозиторий разработан за **3 дня (по 3–4 часа в день)** с распределением ролей между нейросетями:
* **Codex:** архитектура монорепозитория (`pnpm workspaces`), бэкенд, Telegram-бот, адаптивный интерфейс и UI/UX.
* **Qwen и Gemini:** генерация однотипных модулей, техническая документация и подготовка материалов.
* **Spec-Driven разработка (`AGENTS.md` и `docs/`):** единая типизация (`packages/shared`) между клиентом, сервером и БД.
* **AI-assisted QA:** 25 модульных и 9 интеграционных автотестов в PostgreSQL.

---

## Ключевые возможности

* **Витрина и конструктор:** 12 позиций в 3 категориях, выбор размеров и добавок, пересчёт на сервере, корзина в `localStorage`.
* **Заказы:** самовывоз, защита от дублирования (идемпотентность), история и повтор заказов.
* **Панель сотрудника:** управление статусами заказов и редактирование меню с защитой от конфликтов версий.
* **Telegram-бот и очередь:** проверка `initData` (HMAC-SHA256), фоновый воркер с очередью в PostgreSQL и лимитами Telegram API.
* **Автономное браузерное демо:** песочный режим без бэкенда.

---

## Скриншоты интерфейса

| Витрина и меню | Настройка напитка | Заказы и статусы | Управление меню (Админка) |
| :---: | :---: | :---: | :---: |
| ![Меню](docs/01-menu.jpg) | ![Опции напитка](docs/02-drink-options.jpg) | ![Мои заказы](docs/02-orders.jpg) | ![Управление меню](docs/03-menu-management.jpg) |

---

## Технологический стек и структура

* **Frontend:** React, TypeScript, Vite, Telegram WebApp SDK
* **Backend & Bot:** Node.js 24, Fastify, TypeScript (`tsx`)
* **Database:** PostgreSQL 16, Prisma ORM, Docker Compose
* **Структура:** `apps/web/`, `apps/server/`, `packages/shared/`, `prisma/`, `docs/`

---

## Быстрый старт

### 1. Веб-демо (без Docker и БД)
```bash
pnpm install --frozen-lockfile
pnpm dev:web
```
Откроется по адресу `http://127.0.0.1:5173`.

### 2. Полный локальный запуск
```bash
cp .env.example .env
pnpm db:up && pnpm db:deploy && pnpm db:seed
pnpm dev
```

<details>
<summary><strong>Дополнительные команды, тесты и API</strong></summary>

### Бот и воркер
```bash
pnpm dev:bot     # Telegram-бот
pnpm dev:worker  # Обработчик очереди уведомлений
```

### Тестирование и сборка
```bash
pnpm typecheck && pnpm db:validate
pnpm test && pnpm test:integration
pnpm build
```

### Основные маршруты API (`http://127.0.0.1:3001`)
* `GET /api/health`, `GET /api/catalog`, `POST /api/cart/quote`, `POST /api/auth/telegram`
* `POST /api/orders`, `GET /api/orders`, `GET/PATCH /api/staff/orders/...`, `GET/PATCH /api/staff/menu`

</details>
