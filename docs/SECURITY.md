# Threat model: Macrovana

Draft from `CLAUDE.md`. Jim owns the "accepted" list; correct it. See also `docs/aws-production-security-audit.md`, `docs/database-runtime-access.md`, `docs/app-store-privacy.md` and `docs/progress-photo-storage.md`.

## What is worth protecting

1. Health data: meals, weight and measurements, workouts, sleep, sexual activity entries, HealthKit-synced metrics, progress photos, and the analysis reports written from them.
2. Account identity (Google and Apple) and API bearer tokens. Tokens are stored only as SHA-256 hashes; the iPhone keeps its token in the Keychain.
3. Billing state and the Stripe webhook secret.
4. `SESSION_SECRET`, the database URL, Apple private key, Anthropic API key and S3 credentials.

## Who can do what

- **A signed-in user** reads and writes only their own rows.
- **Stripe** can change subscription state through a signed webhook.
- **The weekly-review routine** reads one weekly summary with its own token.
- **Anonymous visitors** see login, privacy, terms and support pages, `/healthz` and `/version`.

## Threats we defend against

- One user reading another's data. Every query is keyed by the authenticated user id.
- Forged webhooks: Stripe signatures are verified against the raw body (the webhook route is registered before `express.json()`).
- Script injection in the page: `script-src 'self'`, `connect-src 'self'`, `img-src 'self' data: https:`. Do not weaken the CSP to make a feature easier.
- Token theft from the database: only hashes are stored.
- Abuse and cost: per-user rate limiting, with a tighter limit on parse endpoints, since each parse is a paid model call.
- Provider ID collision: Apple user IDs are prefixed `apple_`.
- `LOCAL_AUTH_BYPASS=true` in production.
- The runtime database role changing schema: migrations run separately with their own credentials.
- Oura data reaching an AI model. Its API terms forbid it; those fields are always null in the weekly summary.

## Accepted, by decision

- Meal text, meal photos and logged data are sent to the Anthropic API for parsing and analysis.
- Barcodes are sent to Open Food Facts.
- Audit logging is best effort (`logAudit()` never blocks the main operation).
- The repository is public.

## Rules for changes

- New tables get `deleted_at`, and their SELECTs filter it; account export and account deletion must cover them.
- New health data types are a privacy decision: update `docs/app-store-privacy.md` and this file.
- Never log request bodies from health or auth routes.
