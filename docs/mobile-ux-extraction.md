# RealtyAI Mobile UX Extraction

Source reviewed: `Jokersochi/andrej-karpathy-skills/realtyai-mobile.html`.

This document closes the product-value extraction gate for the polluted upstream fork. The original HTML prototype is not a production code source; only selected UX ideas are retained for the canonical `ai-realtor` product.

## Reusable patterns

### Mobile viewport and safe areas
- Use `100dvh`-style mobile viewport handling rather than relying only on legacy `100vh`.
- Respect `env(safe-area-inset-top)` and `env(safe-area-inset-bottom)` on supported devices.
- Keep primary navigation clear of browser/device safe areas.

### Bottom navigation
For narrow screens, a fixed bottom navigation can provide direct access to the primary product surfaces:
- Dashboard
- Properties
- Agents / automation status
- Settings

Implementation must use the canonical React/Next routing/state model rather than DOM show/hide logic.

### Touch-first property actions
- Large touch targets.
- Short property cards with clear primary status/action.
- A bottom-sheet pattern is suitable for lightweight actions such as adding a property or quick lead/property edits.
- Important destructive actions require explicit confirmation and accessible focus handling.

### Information hierarchy
- Compact KPI summary at the top.
- Current automation/agent state beneath the KPI layer.
- Property/lead workflows remain the primary business actions; system telemetry is secondary.
- Use explicit state labels instead of decorative activity indicators when the underlying status is not live/verified.

### Motion
- Small entrance/press transitions are acceptable when they improve orientation.
- Respect `prefers-reduced-motion`.
- Motion must not imply that an agent/process is actively running when there is no verified backend event.

## Explicitly rejected from the legacy prototype

Do not migrate the following behavior/content:

- hard-coded KPI values such as object/view counts;
- sample property inventory presented as if it were live data;
- simulated “LIVE” agent logs or fake agent execution;
- client-side fields for raw Avito API keys, Telegram bot tokens, or other privileged secrets;
- placeholder token strings that resemble real credentials;
- one-file CDN/Tailwind/Lucide prototype architecture;
- direct DOM mutation and view switching as the production navigation model;
- disabling pinch zoom / user scaling as a default accessibility choice;
- hiding all scrollbars globally when it harms discoverability/accessibility;
- any Moscow/sample geography that conflicts with the product’s actual canonical data.

## Canonical implementation rules

1. All displayed KPI values come from authenticated canonical APIs/database queries.
2. Agent/activity status must be backed by persisted jobs/events/audit records.
3. Secrets stay server-side or in approved deployment secret stores.
4. Mobile navigation must use semantic controls and accessible focus/labels.
5. Add-property/edit flows must use real validation and canonical property contracts.
6. The mobile layout should be implemented in the existing `ai-realtor` design system rather than copying the prototype styles verbatim.
7. Desktop and mobile share the same source of truth for auth, properties, leads, agents, and audit history.

## Extraction decision

No raw source code from `realtyai-mobile.html` is required for preservation. Its worthwhile product value is captured by the UX rules above. The remaining `andrej-karpathy-skills` fork contains upstream material plus generic `.claude` configuration and can be treated as deletion/archive-ready after deployment/dependency checks.
