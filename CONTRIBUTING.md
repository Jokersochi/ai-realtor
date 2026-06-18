# Вклад в ai-realtor

Добро пожаловать! Этот документ описывает процесс разработки в монорепозитории.

## Требования

- Node.js 20.11.0 (см. `.nvmrc`)
- pnpm 9.12.0 (`corepack enable && corepack prepare pnpm@9.12.0 --activate`)
- Docker Desktop (для локальных Postgres + Redis + MinIO + mailhog)
- Git с настроенным user.email / user.name

## Быстрый старт

```bash
# 1. Клонировать и установить зависимости
git clone <repo-url> ai-realtor
cd ai-realtor
pnpm install

# 2. Поднять инфраструктуру
docker compose -f infra/docker-compose.yml up -d

# 3. Скачать шрифты для PDF (DejaVu Sans, кириллица)
bash infra/fonts/download.sh

# 4. Настроить env
cp .env.example .env
# Заполнить ANTHROPIC_API_KEY, VAULT_MASTER_KEY (openssl rand -base64 32) и прочее

# 5. Применить миграции БД
pnpm --filter @ai-realtor/db prisma:migrate
pnpm --filter @ai-realtor/db prisma:seed

# 6. Запустить всё в dev
pnpm dev
# → web:   http://localhost:3000
# → worker: фоновый процесс, BullMQ-очереди
```

## Структура репозитория

```
apps/
  web/              Next.js 15 App Router + Supabase Auth + Hono API
  worker/           BullMQ-воркер: publish, dialog, leads, docs, email, embeddings
packages/
  config/           eslint + tsconfig пресеты
  shared/           zod-схемы, форматтеры, i18n, константы, типы
  db/               Prisma + seed + multi-tenant helpers
  ai/               Anthropic agent-loop, prompts, tools, RAG, embeddings
  adapters/         Listing-платформы (avito и т.д.), vault, Playwright
  ui/               shadcn/ui компоненты
infra/
  docker-compose.yml
  fonts/download.sh
  supabase/migrations/
```

## Команды

```bash
pnpm dev           # все пакеты в watch-mode через turbo
pnpm build         # production build
pnpm lint          # eslint
pnpm typecheck     # tsc --noEmit
pnpm test          # vitest --run
pnpm format        # prettier --write
```

Для одного пакета: `pnpm --filter @ai-realtor/<name> <script>`.

## Конвенции

- **Коммиты:** Conventional Commits на английском (`feat:`, `fix:`, `chore:`, `docs:`).
- **Ветки:** `feat/<slug>`, `fix/<slug>`.
- **PR:** минимум 1 ревьюер, CI зелёный, описание на русском со ссылкой на задачу.
- **Language:** код и технические комментарии — EN; пользовательские строки и бизнес-комментарии — RU.
- **Стиль:** prettier + eslint (вызываются автоматически через lint-staged).
- **Секреты:** никогда в git. Только в `.env` (gitignored) или secret-store.

## Архитектурные правила

1. **Multi-tenant everything.** Каждый запрос должен быть scope'нут по `agencyId`. Используйте `withTenant(agencyId, fn)` из `@ai-realtor/db` для операций от имени пользователя.
2. **Никакой плейнтекстовой credential-строки в БД.** Только через `encryptCredentials` из `@ai-realtor/adapters`.
3. **AI-стоимость:** все LLM-вызовы логируются в `UsageRecord` (токены + центы). Лимиты на тенант обязательны.
4. **Idempotency:** все адаптеры должны быть идемпотентны (deterministic job IDs в BullMQ, Idempotence-Key в ЮKassa).
5. **Никакой клиентской расшифровки.** `decryptCredentials` — только в `apps/worker`.

## Тестирование

- **Unit (vitest):** рядом с кодом как `*.test.ts`. Цель — pure-функции, schema-валидация, vault-криптография.
- **Integration:** Postgres в CI service-container, Prisma миграции, реальный запрос.
- **E2E (Playwright):** `apps/web/tests/e2e/*.spec.ts`. Основные сценарии: login → onboarding → create property → publish → dialog → pay.

## Безопасность

- Не коммитьте `.env`, `VAULT_MASTER_KEY`, service-role ключи Supabase.
- Ошибки из PII-содержащих источников маскируйте перед отправкой в Sentry.
- Секреты-ротируются раз в квартал.
- Каждый endpoint с мутацией — защищён `requireSession()` либо явным webhook-verify.

## Release

1. Merge в `main` → Vercel deploy (preview на PR, prod на main).
2. Worker: `fly deploy` из `apps/worker` (см. `apps/worker/fly.toml`).
3. Миграции БД: `pnpm --filter @ai-realtor/db prisma:migrate:deploy` перед деплоем web.

## Поддержка

Вопросы — в issues или в канале `#ai-realtor-dev`.
