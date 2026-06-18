# Деплой ai-realtor

Phase 0 target stack: **Vercel** (web) + **Fly.io** (worker) + **Supabase** (PG + Auth + Storage) + **Upstash Redis**.

## Предварительные требования

- Supabase prod-проект с включёнными `pgvector`, `pgcrypto`, `pgsodium` расширениями.
- Upstash Redis prod-база (TLS URL вида `rediss://…`).
- Vercel аккаунт, подключённый к GitHub-репозиторию.
- Fly.io аккаунт, установленный `flyctl`.
- Resend аккаунт + верифицированный домен для отправки email.
- ЮKassa аккаунт с настроенным webhook на `/api/webhooks/yukassa`.
- Sentry проект с DSN.
- Anthropic API key с достаточной квотой.

## 1. Supabase setup

```bash
cd infra/supabase

# Применить миграции (с помощью Supabase CLI или psql)
supabase db push
# или:
psql "$DATABASE_URL" -f migrations/0001_extensions_and_rls.sql
psql "$DATABASE_URL" -f migrations/0002_storage_buckets.sql
```

В Auth → URL Configuration добавить:

- `https://<your-domain>/auth/callback`
- `https://<preview>.vercel.app/auth/callback`

Providers: Email (magic link) + Yandex OAuth (client ID/secret из Яндекс.ID Console).

## 2. Prisma миграции prod БД

```bash
DATABASE_URL="postgresql://..." pnpm --filter @ai-realtor/db prisma:migrate:deploy
```

## 3. Vercel (apps/web)

1. Import Project → выбрать репозиторий.
2. Root Directory: оставить корень (turbo определит apps/web).
3. Build Command: `pnpm --filter @ai-realtor/web build`
4. Install Command: `pnpm install --frozen-lockfile`
5. Output Directory: `apps/web/.next`

**Environment Variables** (production + preview):

| Имя | Значение |
|---|---|
| `DATABASE_URL` | Supabase Postgres connection string (pooled) |
| `DIRECT_URL` | Supabase Postgres direct (для миграций) |
| `REDIS_URL` | Upstash `rediss://…` |
| `NEXT_PUBLIC_SUPABASE_URL` | `https://<project>.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | из Supabase Settings → API |
| `SUPABASE_SERVICE_ROLE_KEY` | из Supabase Settings → API |
| `ANTHROPIC_API_KEY` | `sk-ant-…` |
| `VOYAGE_API_KEY` | (опционально) |
| `OPENAI_API_KEY` | fallback-embeddings |
| `VAULT_MASTER_KEY` | `openssl rand -base64 32` — **НЕ МЕНЯТЬ после first-use** |
| `YUKASSA_SHOP_ID` | из ЛК ЮKassa |
| `YUKASSA_SECRET_KEY` | секретный ключ ЮKassa |
| `RESEND_API_KEY` | |
| `RESEND_FROM` | `noreply@<domain>` |
| `SENTRY_DSN` | серверный DSN |
| `NEXT_PUBLIC_SENTRY_DSN` | клиентский DSN |
| `SENTRY_AUTH_TOKEN` | для source maps |
| `SENTRY_ORG`, `SENTRY_PROJECT` | |

## 4. Fly.io (apps/worker)

```bash
cd apps/worker
fly launch --no-deploy   # выбрать регион fra или ams (ближе к Supabase EU)
```

Создать `apps/worker/fly.toml`:

```toml
app = "ai-realtor-worker"
primary_region = "fra"

[build]
  dockerfile = "Dockerfile"

[env]
  NODE_ENV = "production"

[[services]]
  internal_port = 9464  # OTel / health
  protocol = "tcp"
  auto_stop_machines = false
  min_machines_running = 2

  [[services.ports]]
    handlers = ["http"]
    port = 80
```

Секреты:

```bash
fly secrets set \
  DATABASE_URL=… \
  REDIS_URL=… \
  ANTHROPIC_API_KEY=… \
  VAULT_MASTER_KEY=… \
  SUPABASE_URL=… \
  SUPABASE_SERVICE_ROLE_KEY=… \
  RESEND_API_KEY=… \
  SENTRY_DSN=… \
  PROXY_URL=…
```

Deploy:

```bash
fly deploy
```

**Масштабирование:** минимум 2 машины в разных AZ для отказоустойчивости Avito-скрейпинга. `fly scale count 2 --region fra,ams`.

## 5. Скачать шрифты в образ worker'а

`apps/worker/Dockerfile`:

```dockerfile
FROM node:20-slim AS base
WORKDIR /app
RUN apt-get update && apt-get install -y curl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml turbo.json ./
COPY apps/worker ./apps/worker
COPY packages ./packages
RUN corepack enable && corepack prepare pnpm@9.12.0 --activate
RUN pnpm install --frozen-lockfile
RUN bash infra/fonts/download.sh
RUN pnpm --filter @ai-realtor/db prisma:generate
RUN pnpm --filter @ai-realtor/worker build

FROM node:20-slim
WORKDIR /app
COPY --from=base /app /app
WORKDIR /app/apps/worker
CMD ["node", "dist/index.js"]
```

## 6. Проверка prod-smoke

- [ ] `curl https://<domain>/api/health` → `{ "ok": true }`
- [ ] Регистрация нового агентства через magic link работает
- [ ] Создание объекта + загрузка фото в Supabase Storage
- [ ] ЮKassa webhook приходит (проверить в dashboard → Webhooks → History)
- [ ] Sentry ловит тестовую ошибку из обоих apps
- [ ] Worker отрабатывает `publish` job → появляется listing с externalUrl

## 7. Rollback

```bash
# Vercel
vercel rollback

# Fly.io
fly releases
fly deploy --image <previous-image-ref>

# Supabase миграции
psql … -f migrations/down/<version>.sql   # писать down-скрипты!
```

## 8. Observability

- **Sentry** — ошибки + performance.
- **Grafana Cloud** (free tier) — OTel traces через OTLP endpoint.
- **BetterUptime** — публичная status-страница + ping.
- **Supabase dashboard** — PG metrics + logs.
- **Fly.io metrics** — CPU/memory воркера.

Дашборд «tenant-level cost»: total Anthropic tokens, avg latency `dialog` job, success rate `publish`.
