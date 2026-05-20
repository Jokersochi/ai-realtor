# AI Realtor v1

Денежная версия MVP для одного объекта недвижимости: принимает входящие лиды, классифицирует их, отвечает через AI/rules adapter, запрашивает телефон, предлагает слоты показа, создаёт запись, готовит напоминания/follow-up и эскалирует владельцу только горячих клиентов.

Не делает browser automation, антибан, мультиаккаунты и автопубликацию на площадках.

## Что внутри

- `apps/web` — Next.js App Router dashboard владельца и API routes.
- `packages/shared` — TypeScript-типы, Zod validators и бизнес-правила.
- `packages/db` — Supabase/Postgres migration, RLS baseline и seed пилотного объекта.
- `prompts` — prompt pack для seller/classify/schedule/follow-up/owner summary.
- `docs/n8n` и `n8n/workflows` — importable n8n workflow JSON и ops docs для интеграции с app API.

## Локальный запуск

```bash
npm install
cp .env.example .env.local
```

Заполните в `.env.local`:

```bash
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
SUPABASE_DB_URL=
SUPABASE_OWNER_USER_ID=
APP_ORIGIN=http://localhost:3000
OPENAI_API_KEY=
TELEGRAM_BOT_TOKEN=
TELEGRAM_OWNER_CHAT_ID=
WHATSAPP_PROVIDER=stub
N8N_BASE_URL=
N8N_WEBHOOK_SECRET=
ALLOW_UNAUTH_WEBHOOKS=false
RATE_LIMIT_BACKEND=supabase
RATE_LIMIT_FAIL_CLOSED=false
```

Примените БД:

```bash
npm run db:migrate
npm run db:seed
```

Запустите web app:

```bash
npm run dev
```

Откройте `http://localhost:3000/dashboard`.

## Проверка API

Классификация:

```bash
curl -X POST http://localhost:3000/api/ai/classify \
  -H "Content-Type: application/json" \
  -H "x-ai-realtor-secret: <N8N_WEBHOOK_SECRET>" \
  -d "{\"message\":\"Хочу посмотреть квартиру завтра\",\"has_phone\":false}"
```

Inbound lead:

```bash
curl -X POST http://localhost:3000/api/leads/inbound \
  -H "Content-Type: application/json" \
  -H "x-ai-realtor-secret: <N8N_WEBHOOK_SECRET>" \
  -d "{\"source\":\"telegram\",\"channel\":\"telegram\",\"message\":\"Актуально?\"}"
```

Подбор слотов:

```bash
curl "http://localhost:3000/api/viewings?property_id=00000000-0000-4000-8000-000000000001&suggest=1"
```

Создание показа требует `lead_id` лида с телефоном:

```bash
curl -X POST http://localhost:3000/api/viewings \
  -H "Content-Type: application/json" \
  -d "{\"lead_id\":\"<LEAD_UUID>\",\"scheduled_at\":\"<ISO_PLUS_2H>\"}"
```

## Env vars

- `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_DB_URL` — Supabase.
- `SUPABASE_OWNER_USER_ID` — единственный пользователь-владелец для production pilot; в production обязателен.
- `APP_ORIGIN` — canonical origin приложения для same-origin проверки cookie-auth POST/PATCH/DELETE.
- `OPENAI_API_KEY`, `OPENAI_MODEL` — OpenAI adapter. Если ключа нет, классификация и ответы используют deterministic rules fallback.
- `TELEGRAM_BOT_TOKEN`, `TELEGRAM_OWNER_CHAT_ID` — Telegram owner escalation.
- `WHATSAPP_PROVIDER` — WhatsApp adapter placeholder. В v1 без credentials возвращает `not_configured`.
- `N8N_BASE_URL` — публичный base URL n8n, если внешние провайдеры ходят через n8n webhooks.
- `N8N_WEBHOOK_SECRET` — shared secret для n8n -> app API; n8n отправляет его в header `x-ai-realtor-secret`.
- `ALLOW_UNAUTH_WEBHOOKS` — только для локальных ручных тестов без n8n; в staging/prod должно быть `false`.
- `RATE_LIMIT_BACKEND` — `supabase` для DB-backed limiter в shared/serverless окружениях, `memory` только для локальной разработки.
- `RATE_LIMIT_FAIL_CLOSED` — если `true`, при ошибке persistent limiter endpoint отвечает 429 вместо fallback на memory.

## Production deployment / ops

- Разделяйте staging и prod: отдельные app deployments, Supabase projects, n8n variables и n8n credentials.
- В n8n настройте `AI_REALTOR_APP_URL`, `AI_REALTOR_PROPERTY_ID` и HTTP Header Auth credential `AI Realtor API Secret` с header `x-ai-realtor-secret`.
- Импортируйте `n8n/workflows/*.json` inactive, прогоняйте smoke tests на staging и только потом включайте schedules в prod.
- Обязательные production secrets/config: Supabase keys/DB URL, `SUPABASE_OWNER_USER_ID`, `APP_ORIGIN`, `OPENAI_API_KEY`, Telegram owner escalation secrets, `N8N_WEBHOOK_SECRET`.
- Backup/monitoring/runbook: `docs/ops/RUNBOOK.md`.
- Scope remains limited: no browser automation, anti-ban, multi-account posting, marketplace autopublishing, or unattended external publishing flows.

## Supabase Auth/RLS status

RLS включён для `properties`, `leads`, `lead_messages`, `viewings`, `audit_logs`, `outbound_messages`, `automation_runs`.
Owner UI защищён Supabase Auth: страницы `/dashboard`, `/properties`, `/leads`, `/viewings`, `/settings` требуют login. Owner CRUD/read routes используют user-scoped Supabase client, ограничены `SUPABASE_OWNER_USER_ID`, а state-changing cookie-auth routes проверяют same-origin `Origin/Referer`. `service_role` остаётся только для trusted automation/webhook путей: inbound lead, daily summary, health, audit writes, controlled outbound persistence и persistent rate limiting.

Для production seed задайте `SUPABASE_OWNER_USER_ID=<auth.users.id>` перед `npm run db:seed`, чтобы pilot property был привязан к реальному владельцу.

## Пилотный объект

Seed создаёт объект:

- `id`: `00000000-0000-4000-8000-000000000001`
- `title`: `Квартира, пилотный объект`
- `price_listing`: `9 000 000 ₽`
- `price_floor`: `8 500 000 ₽`
- `passport_json.description`: `Пилотный объект для AI Realtor MVP`

AI не должен выдумывать поля, которых нет в `passport_json`.

## Business rules

- AI не предлагает и не подразумевает цену ниже `8 500 000 ₽`.
- Показ нельзя создать без телефона.
- Показ нельзя создать меньше чем за 2 часа.
- Слот показа всегда 45 минут.
- Документы, бронь, задаток и быстрый выход на сделку эскалируются владельцу.
- После 2 no-show подряд нужен ручной допуск владельца.

## n8n

См. `docs/n8n/README.md`. Importable JSON лежит в `n8n/workflows/`; перед активацией замените URL/credential placeholders через n8n variables и credentials.

## Quality commands

```bash
npm run typecheck
npm run lint
npm run build
npm test
```
