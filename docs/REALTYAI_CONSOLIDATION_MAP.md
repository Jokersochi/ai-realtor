# RealtyAI consolidation map

This document defines the canonical extraction and cleanup plan for the RealtyAI code currently split across `Jokersochi/ai-realtor`, `Jokersochi/sochi-realtor-ai`, and the unrelated fork `Jokersochi/andrej-karpathy-skills`.

## Decision

`Jokersochi/ai-realtor` is the canonical product repository.

It owns:

- production web app and owner dashboard;
- Supabase/Postgres data model;
- RLS/auth baseline;
- leads, lead messages, viewings, outbound messages, audit logs and automation runs;
- AI classification/reply routes;
- n8n integration and operational docs.

No second CRM database or second production backend should be introduced during consolidation.

## Source repositories

| Repository | Role | Final action |
| --- | --- | --- |
| `Jokersochi/ai-realtor` | Canonical product | Keep and extend |
| `Jokersochi/sochi-realtor-ai` | Donor UI/agent prototype | Extract useful features, then archive |
| `Jokersochi/andrej-karpathy-skills` | Third-party fork with stray RealtyAI file | Extract `realtyai-mobile.html`, then remove/restore/archive fork after verification |

## Keep in `ai-realtor`

These are already canonical and must not be replaced by prototype implementations:

- `properties` table, routes and service layer;
- `leads` table, routes and service layer;
- `lead_messages` as the conversation source of truth;
- `viewings` and no-show/manual-confirmation business rules;
- `audit_logs`, `outbound_messages`, `automation_runs`;
- Supabase Auth/RLS and owner-scoped access;
- OpenAI/rules AI classify/reply fallback pattern;
- n8n webhooks and runbook.

## Extract from `sochi-realtor-ai`

### Agents

Extract the product concept from:

- `src/components/AgentsList.tsx`;
- `src/services/geminiService.ts`.

Target implementation in `ai-realtor`:

- `packages/shared/src/types.ts`: add `Agent`, `AgentStatus`, `AgentSpecialization`;
- `packages/db/migrations/*`: add `agents` table and ownership/RLS;
- `apps/web/app/agents/page.tsx`;
- `apps/web/app/agents/[id]/page.tsx`;
- `apps/web/app/api/agents/*`;
- `apps/web/lib/services/agent-service.ts`;
- `apps/web/components/AgentCard.tsx`;
- `apps/web/components/AgentForm.tsx`.

Do not copy Firestore calls. Rewrite all agent persistence to Supabase.

### Conversations

Extract the UX from `src/components/ChatsList.tsx`, but map it onto existing canonical data:

```text
Lead
  ├── LeadMessage[]
  ├── assigned_agent_id
  ├── property_id
  └── Viewing[]
```

Target implementation:

- `apps/web/app/conversations/page.tsx`, or enrich `apps/web/app/leads/[id]/page.tsx`;
- `apps/web/components/ConversationPanel.tsx`;
- `apps/web/lib/services/lead-message-service.ts` if needed.

Do not create `chats` or `messages` as a second CRM model.

### Property UX

Extract these ideas from `src/components/PropertiesList.tsx`:

- property type filter;
- status filter;
- district filter;
- agent assignment;
- platform status badges;
- bulk action shell;
- market insight card;
- price-history visualization.

Target implementation:

- extend `Property` with `type`, `district`, `status`, `assigned_agent_id`, `platforms`, `published_at`;
- keep Supabase/Postgres as the only persistence layer;
- keep marketplace publication behind explicit future integrations.

### Dashboard

Extract only the useful dashboard sections:

- active agents;
- active conversations;
- Sochi district intelligence;
- platform performance;
- recent AI actions.

Wire them to real data only. Prototype numbers must not be shown as production metrics.

### AI personality

Keep the idea of agent personality generation and contextual replies:

```text
generateReply({ agent, property, lead, messages, marketContext })
```

Do not copy client-side AI credential handling. AI keys must stay server-side.

## Drop from `sochi-realtor-ai`

Do not migrate:

- Firebase/Firestore persistence;
- `firebase-applet-config.json`;
- `firebase-blueprint.json`;
- `firestore.rules`;
- mock `/api/publish` success endpoint;
- mock `/api/market-data` prices/demand;
- fake platform publication state;
- duplicated app shell that conflicts with Next.js canonical app.

## Extract from `andrej-karpathy-skills`

Only extract `realtyai-mobile.html` design patterns:

- mobile shell;
- `100dvh` layout;
- safe-area support;
- bottom navigation;
- glass/dark mobile UI;
- bottom-sheet add-property modal;
- agent activity feed visual pattern;
- mobile settings layout.

Target implementation:

- `apps/web/components/mobile/MobileShell.tsx`;
- `apps/web/components/mobile/MobileHeader.tsx`;
- `apps/web/components/mobile/MobileBottomNav.tsx`;
- `apps/web/components/mobile/MobileMetricCard.tsx`;
- `apps/web/components/mobile/PropertyBottomSheet.tsx`;
- `apps/web/components/AgentActivityFeed.tsx`.

Do not migrate:

- fake hardcoded properties;
- JavaScript simulation loop as real agent runtime;
- upstream skills/plugin files;
- third-party fork scaffolding.

After extraction, remove `realtyai-mobile.html` from `andrej-karpathy-skills` and then decide whether to restore, archive or delete the fork after the broader fork audit confirms there is no other unique value.

## Migration order

1. Add this consolidation map and keep it as the source of truth.
2. Add `agents` database model and service layer to `ai-realtor`.
3. Port `AgentsList` UX into canonical Next.js/Supabase routes.
4. Port `ChatsList` UX into lead-based conversations using `lead_messages`.
5. Extend `Property` fields and add property filters/agent assignment.
6. Add real dashboard sections backed by canonical tables.
7. Extract mobile shell patterns from `realtyai-mobile.html`.
8. Remove prototype-only code, Firestore, mock market data and fake publishing from the migration path.
9. Archive `sochi-realtor-ai` after its useful code is fully represented in `ai-realtor`.
10. Remove the stray RealtyAI file from `andrej-karpathy-skills` after mobile extraction.

## Guardrails

- One canonical database: Supabase/Postgres.
- One canonical product repo: `ai-realtor`.
- No blind deletion of forks before `KEEP / EXTRACT / ARCHIVE / DELETE CANDIDATE` classification.
- No fake market data or fake publishing in production UI.
- No client-side AI/API credentials.
- No unattended marketplace publishing until explicit provider contracts, rate limits and owner approvals exist.
