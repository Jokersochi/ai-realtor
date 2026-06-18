# AI-Риелтор

**Multi-tenant SaaS для автоматизации продаж недвижимости в РФ/СНГ.**
AI-ассистент ведёт диалоги с покупателями на Avito/Cian/Domklik/Яндекс.Недвижимости, доводит до просмотра, генерирует договор и авансовый счёт. Риелтор платит подписку.

---

## Стек

| Слой | Технологии |
|---|---|
| Frontend | Next.js 15 (App Router, RSC) + shadcn/ui + Tailwind + react-hook-form + zod |
| API | Hono на edge + Next route handlers + Supabase Realtime |
| БД | Postgres 16 + pgvector (через Supabase) + Prisma ORM |
| Auth | Supabase Auth (email/magic link/Яндекс OAuth/Telegram) + RLS |
| Очереди | Upstash Redis + BullMQ workers на Fly.io |
| Скрейпинг | Playwright + резидентные прокси |
| AI | Anthropic Claude (Opus/Haiku) + voyage-3 embeddings + RAG на pgvector |
| Платежи | ЮKassa (подписки + webhook) |
| Email | Resend |
| Observability | Sentry + OpenTelemetry → Grafana Cloud |
| Dev-инфра | Docker Compose (Postgres+pgvector, Redis, MinIO, mailhog) |
| CI/CD | GitHub Actions → Vercel (web) + Fly.io (worker) |

---

## Структура репо

```
ai-realtor/
├── apps/
│   ├── web/                # Next.js 15
│   ├── worker/             # BullMQ workers (скрейпинг, LLM, docs, email)
│   └── ai-py/              # FastAPI: computer vision, ML valuation (Phase 2+)
├── packages/
│   ├── db/                 # Prisma schema + client
│   ├── shared/             # zod-схемы, типы, i18n, константы
│   ├── ui/                 # shadcn/ui + русская локализация
│   ├── adapters/           # Avito / Cian / Domklik / Yandex.Realty
│   ├── ai/                 # Anthropic, prompts, RAG, agent loop
│   └── config/             # tsconfig/eslint/prettier presets
├── infra/
│   ├── docker-compose.yml  # dev infra
│   └── supabase/           # SQL миграции + RLS
├── legacy/                 # исходный POC (для справки)
└── .github/workflows/      # CI
```

---

## Быстрый старт (dev)

```bash
# 1. Установить Node 20 (есть .nvmrc) и pnpm 9
corepack enable
corepack prepare pnpm@9.12.0 --activate

# 2. Клонировать и установить зависимости
pnpm install

# 3. Поднять локальную инфру (Postgres + Redis + MinIO + mailhog)
pnpm docker:up

# 4. Скопировать .env.example → .env.local и заполнить ключи (Anthropic, Supabase, ЮKassa)
cp .env.example .env.local

# 5. Миграции и seed
pnpm db:migrate
pnpm db:seed

# 6. Запустить все apps параллельно
pnpm dev
# web → http://localhost:3000
# worker → BullMQ слушает очереди
# MinIO → http://localhost:9001 (minioadmin/minioadmin)
# mailhog → http://localhost:8025
```

### Команды

```bash
pnpm dev              # все apps в dev-режиме
pnpm build            # продакшн-билд
pnpm lint             # eslint
pnpm typecheck        # tsc --noEmit
pnpm test             # vitest (unit + integration)
pnpm test:e2e         # playwright
pnpm db:generate      # сгенерировать Prisma client
pnpm db:migrate       # применить миграции
pnpm db:seed          # залить тестовые данные
pnpm docker:up        # поднять dev-инфру
pnpm docker:down      # остановить
```

---

## Deployment

- **web** → Vercel. `main` → prod, каждый PR → preview. Env из `.env.example`.
- **worker** → Fly.io (2+ региона, autoscaling). `fly deploy` из `apps/worker/`.
- **БД + Storage + Auth** → Supabase managed.
- **Redis** → Upstash serverless.
- **ai-py** (Phase 2+) → Fly.io GPU или Yandex DataSphere.

Детально — см. `docs/deployment.md` (создаётся на этапе 0.8).

---

## Roadmap

Полный план на 6-12 месяцев: `C:\Users\joker\.claude\plans\curried-sprouting-blossom.md`.

**Phase 0 (сейчас):** Avito + LLM-диалоги + подписка ЮKassa → production MVP.
**Phase 1:** Cian/Domklik/Яндекс + голосовой канал + облачная подпись.
**Phase 2:** Авто-генерация объявлений + computer vision + ML-оценка.
**Phase 3:** 152-ФЗ compliance + observability + масштабирование.
**Phase 4:** Мобилка, API, white-label, marketplace.
**Phase 5:** Fine-tuned модели, 3D-туры, отраслевые партнёрства.

---

## Лицензия

Proprietary. Все права защищены.
