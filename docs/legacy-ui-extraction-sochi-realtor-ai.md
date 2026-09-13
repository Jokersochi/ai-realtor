# `sochi-realtor-ai` UI/UX Extraction

Source reviewed: `Jokersochi/sochi-realtor-ai`.

This document closes the product-value extraction gate for the legacy AI Studio/Vite prototype. The canonical product remains `Jokersochi/ai-realtor`; the legacy repository is not a second backend, CRM, auth system, or data source.

## Reusable product ideas

### Realtor command-center information architecture
The legacy prototype groups the workspace into a small number of operator-oriented surfaces:
- dashboard / operating summary;
- properties;
- agent/automation activity;
- chats or communication workflow;
- settings.

This hierarchy is useful when implemented against canonical routes and persisted backend data.

### Compact operational dashboard
Retain the presentation pattern, not the sample values:
- top-level KPI cards for inventory/leads/workflow health;
- market/district insight cards as secondary context;
- recent automation/activity feed;
- platform/service status as an observability surface.

Every value shown in production must come from a real query, persisted job/event, provider response, or explicitly labelled fixture/demo source.

### Sochi-specific market presentation
The prototype's district/market presentation can inform future real-estate analytics UI:
- district-level grouping;
- price/market trend summaries;
- geographic context close to property workflows;
- concise comparison cards rather than dense generic dashboards.

Canonical implementation must use traceable property/market data and freshness metadata. No hard-coded market claims are carried forward.

### Agent activity UX
Useful concept:
- show what automation is doing;
- show status, last action, result, failure/retry state;
- link an activity item to the property/lead/job it affected.

Canonical implementation must be driven by actual `AnalysisJob`/automation/audit records or equivalent persisted contracts. Animation or changing text must never simulate work that did not occur.

### Navigation/accessibility
The prototype's simple view switching is useful as a visual reference only. Canonical implementation should:
- use real routes/deep links;
- preserve keyboard focus when navigating;
- provide accessible selected/current navigation states;
- keep desktop/mobile information architecture aligned.

## Explicitly rejected from migration

Do not migrate:
- hard-coded KPI numbers;
- hard-coded market statistics or district performance presented as current data;
- fake agent activity / simulated execution as production telemetry;
- mock lead/property counts;
- mock `/api/publish` behavior;
- mock `/api/market-data` behavior;
- a second Express backend;
- a second Firebase/Gemini auth/data plane competing with canonical Supabase/API contracts;
- hard-coded administrator identity or account information;
- placeholder integrations represented as connected/live;
- UI state that exists only inside local component state when it should be persisted/server-authoritative.

## Canonical implementation rules

1. `ai-realtor` remains the only production source of truth for auth, properties, leads, automation jobs and audit history.
2. Dashboards render server-backed values with explicit empty/error/loading states.
3. Market analytics must include provider/provenance/freshness information.
4. Agent activity must be backed by persisted events/jobs rather than timers or presentation-only simulation.
5. Integrations are represented as connected only after verified backend health/auth checks.
6. UI patterns are reimplemented inside the current design system instead of copying legacy component code wholesale.
7. New Sochi-specific analytics must be independently tested against the canonical data model.

## Extraction decision

The remaining useful value in `sochi-realtor-ai` is captured as product/UX guidance above. Its mock backend and hard-coded demo data are explicitly rejected.

No legacy source file is required as a production dependency. Subject to a final deployment/domain check, `sochi-realtor-ai` can now be treated as deletion/archive-ready while `ai-realtor` remains the single active Realtor product.
