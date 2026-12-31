# Macro Tracker — Claude Code Guide

## Project Overview

Full-stack macro/nutrition tracking web app with iOS companion. Node.js + Express backend, vanilla JS frontend (SPA), PostgreSQL database, SwiftUI iOS app. Uses Claude (Anthropic API) for natural language meal/workout parsing and Open Food Facts for barcode nutrition lookup. Supports Google OAuth and Apple Sign-In for authentication. Stripe for paid subscriptions.

## Tech Stack

- **Backend**: Node.js 18+, Express.js, Passport.js (Google OAuth), Apple Sign-In (`apple-signin-auth`)
- **Frontend**: Vanilla JS, HTML5, CSS3 (no frameworks)
- **iOS App**: SwiftUI (iOS 17+), AuthenticationServices (Sign in with Apple), AVFoundation barcode scanning, Keychain token storage, HealthKit sync, local reminders, pending-log retry
- **Database**: PostgreSQL 16 (Docker locally and in the current EC2/Docker Compose production stack; RDS notes are legacy)
- **AI**: Anthropic Claude API (`claude-opus-5-5` by default, override with `ANTHROPIC_MODEL`) for meal/workout parsing and analysis via `src/ai-client.js`
- **Billing**: Stripe (checkout sessions, customer portal, webhooks)
- **Deployment**: GitHub Actions to EC2/Docker Compose, with legacy Elastic Beanstalk notes retained only for historical recovery context

## Local Development

```bash
npm run db:up       # Start PostgreSQL via Docker
cp .env.example .env  # Configure env vars
npm run check       # Read-only schema compatibility check
npm run db:seed:local  # Optional: seed preview data
npm run dev         # Start with file watcher
```

Set `LOCAL_AUTH_BYPASS=true` in `.env` to skip Google/Apple OAuth setup locally.

`npm run check` reports "schema incompatible" until the schema contract is recorded. A fresh DB needs `MIGRATION_DATABASE_URL=$DATABASE_URL npm run db:migrate`. A pre-contract local DB needs `initDb()` run once (the idempotent legacy upgrade covered by `test/db-upgrade-path.test.js`), then `db:migrate -- --adopt-existing`. If the Docker Postgres panics on startup with "replication checkpoint has wrong magic", back up the volume and move `pg_logical/replorigin_checkpoint` aside; replication origins are unused locally.

## Common Commands

| Command | Purpose |
|---------|---------|
| `npm start` | Start server |
| `npm run dev` | Start with file watcher |
| `npm test` | Run all tests |
| `npm run test:check` | Syntax check + tests (no DB needed) |
| `npm run db:up` / `db:down` | Start/stop PostgreSQL |
| `npm run db:seed:local` | Seed local preview data |

## Key Files

| File | Purpose |
|------|---------|
| `src/server.js` | Express server, all routes, auth, Stripe webhooks |
| `src/db.js` | All PostgreSQL queries |
| `src/parser.js` | Claude meal/workout parsing |
| `src/ai-client.js` | Shared Claude structured-output client (model, refusal fallbacks, schema sanitizing) |
| `public/script.js` | Frontend SPA logic (~9,900 lines) |
| `public/index.html` | Main app HTML |
| `public/login.html` | Login page (Google + Apple buttons) |
| `public/login.js` | Login page behavior |
| `docker-compose.yml` | Local PostgreSQL container |
| `.env.example` | All env vars with descriptions |
| `ios/DailyMacros/` | SwiftUI iOS app (Xcode project) |

## Required Environment Variables

```
SESSION_SECRET=          # Long random string (required in production)
DATABASE_URL=            # postgres://... connection string
ANTHROPIC_API_KEY=       # For meal/workout parsing and analysis
OPEN_FOOD_FACTS_USER_AGENT= # Optional custom user agent for barcode lookups
GOOGLE_CLIENT_ID=        # Google OAuth
GOOGLE_CLIENT_SECRET=    # Google OAuth
APP_BASE_URL=            # Canonical URL (e.g. https://yourdomain.com)
```

### Optional Environment Variables

```
APPLE_CLIENT_ID=         # Apple Service ID for web Sign in with Apple
APPLE_TEAM_ID=           # Apple Developer Team ID
APPLE_KEY_ID=            # Key ID from Apple Developer Console
APPLE_PRIVATE_KEY=       # .p8 private key contents (use \n for newlines)
APPLE_REDIRECT_URI=      # Apple callback URL
APPLE_BUNDLE_ID=         # iOS app bundle ID (for mobile token verification)
STRIPE_SECRET_KEY=       # Stripe secret key
STRIPE_WEBHOOK_SECRET=   # Stripe webhook signing secret
```

See `.env.example` for full list.

## Testing

Uses Node's built-in `node:test` module.

- `test/api-infrastructure.test.js` — API infra: soft deletes, pagination, auth, billing, GDPR, release workflow smoke checks
- `test/ios-safari-regression.test.js` — Mobile nav regression
- `test/ui-regression.test.js` — UI component tests
- `test/workout-parse.test.js` — Workout parsing logic

Run `npm run test:check` for fast syntax + test pass (no database required).

## Architecture Notes

- **Authentication**: Google OAuth + Apple Sign-In. Session-based via `express-session` for web. Bearer token auth for iOS/API.
- **Apple Sign-In**: Web flow uses form POST callback (`/auth/apple/callback`). iOS flow uses `/auth/apple/mobile` endpoint that verifies the Apple identity token and returns an API token. Apple user IDs are prefixed with `apple_` to avoid collision with Google IDs.
- **Users table**: Central `users` table with upsert on every OAuth login. Supports `google`, `apple`, and `local-dev` providers.
- **API versioning**: Routes on `express.Router()` mounted at both `/api/v1/` and `/api/` (backward compat).
- **Soft deletes**: All data tables have `deleted_at TIMESTAMPTZ`. DELETE operations do `UPDATE SET deleted_at = NOW()`. All SELECTs filter `AND deleted_at IS NULL`.
- **Bearer tokens**: `api_tokens` table with SHA-256 hashed tokens. `bearerTokenAuth` middleware checks before session auth on `/api` routes.
- **Per-user rate limiting**: Rate limiter keys on `req.user.id` when available, falls back to IP.
- **Audit logging**: `audit_log` table. `logAudit()` wraps in try/catch to never break main operations.
- **GDPR**: `GET /api/v1/account/export` (full data dump), `DELETE /api/v1/account` (hard delete all data).
- **Pagination**: `getDashboard()` and `listWorkoutEntries()` accept `{ limit, offset }`, responses include `pagination` object.
- **Stripe billing**: Webhook registered BEFORE `express.json()` for raw body access. Handles `checkout.session.completed`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.payment_failed`. Plan gating infrastructure exists but is currently disabled (no upgrade restrictions).
- **Database**: Runtime startup only checks the schema contract (no DDL); `npm run db:migrate` initializes an empty database. Tables include `users`, `user_identities`, `entries`, `saved_items`, `macro_targets`, `weight_entries`, `workout_entries`, `sexual_activity_entries`, `sleep_entries`, `weight_targets`, `analysis_reports`, `api_tokens`, `audit_log`, `subscriptions`, `billing_events`, and `daily_usage_counts`.
- **API**: REST endpoints under `/api/v1/`. Rate-limited parse endpoints (`parse-meal` 15 req/min, `parse-workout` 30 req/min). See `src/server.js` for full route list.
- **Frontend**: Single HTML page (`public/index.html`) with all state in `public/script.js`.
- **Modal-based editing**: All editing (entries, meals, quick adds, weight, workouts) uses modal popups (`showEntryModal`, `showCombineModal`, `showWeightEditModal`, `showWorkoutEditModal`). Target editing also uses modals: `showEditTargetsModal` (macro targets), `showWeightTargetModal` (weight target + date), `showWorkoutTargetModal` (workouts/week + calories/week). Each is accessed via "(edit targets)" or "(edit target)" links in the Logged Entries heading of each tab. No inline edit rows remain.
- **Macro targets**: Stored in `macro_targets` table. Valid macros: `calories`, `protein`, `carbs`, `fat`, `workouts`, `workout_calories`. Defaults via `getMacroTargets()`.
- **Timezone**: Database date grouping uses `AT TIME ZONE` with the resolved timezone (explicit `tz`, then the saved `users.timezone`, then `America/New_York`) so daily boundaries align with the user's local day.
- **Chart tooltips**: All charts (macros trend, weight, workout calories) support hover/click/touch tooltips via `bindSimpleChartTooltip()`. Tooltip threshold is 40px for hover, 42px for click/touch.
- **Weight chart**: `drawSimpleLineChart` on `#weight-canvas` shows weight trend with average and target lines. Weight page has period toggles (week/month/year).
- **Workout stats**: Workout page shows stats chips (workouts/week, cal burned/week) with target values and a data source note. Workout graphs (occurrence + calories) have been removed.
- **Tab order**: Today, Macros, Workouts, Health, Insights. Weight is a subtab of Health.
- **Branding**: App name is "DailyMacros" with an abstract macro plate logo icon.
- **Meal grouping**: Entries can be combined into meals via `meal_group` UUID. API endpoints: `POST /api/entries/combine`, `POST /api/meal-group/:id/split`, `POST /api/entries/:id/remove-from-group`, `PUT /api/meal-group/:id/scale`.
- **Health tab**: Has internal subtabs (`health-subnav-btn`): Weight, Sleep, Activity and the optional Sex page. "Sexual Activity" has log activity type, logged entries and a weekly snapshot graph; "Sleep" has log hours + wake-ups, a sleep log and a weekly snapshot graph with average line. Sleep entries store `duration_hours` (decimal) and `wake_ups` (integer). Both sections have week/month/year period toggles. Sleep data is included in the Analysis section. Edit modals: `showHealthEditModal` (sexual activity), `showSleepEditModal` (sleep — date/time on row 1, hours + wake-ups on row 2).
- **Macro display format**: Logged entries show explicit labels: `28g protein · 12g carbs · 6g fat`. Calories shown as `220 cal`. Quick Add dropdown uses abbreviated format: `260cal/24P/12C/6F` (compact for space).
- **Entry multi-select**: Custom-styled checkboxes (neon accent, `appearance: none`) hidden by default behind "(edit)" link in table header. Toggle adds `.editing` class to `#entries-by-day`. Sub-item checkboxes are indented within meal groups. Mobile-friendly tap targets for both edit link and checkboxes. Selection modes: meals, items, sub-items (no mixing). Action bar appears with context-sensitive buttons (Edit, Delete, Combine, Split, Remove).

## iOS App (`ios/DailyMacros/`)

SwiftUI app targeting iOS 17+. Uses token-based auth (either via Sign in with Apple or manual API token entry).

| File | Purpose |
|------|---------|
| `DailyMacrosApp.swift` | App entry point, auth routing, onboarding routing, pending-log retry, dark mode |
| `AuthManager.swift` | Auth state, Sign in with Apple, token auth |
| `APIClient.swift` | Singleton API client, all REST endpoints, Keychain, offline mutation queue flushing |
| `Models.swift` | Codable response types |
| `LoginView.swift` | Sign in with Apple + token-based login |
| `MainTabView.swift` | Tab navigation (Today, Macros, Workouts, Health, Insights); Settings stays behind the account avatar |
| `OnboardingView.swift` | First-run target setup and reminder opt-in |
| `MacrosView.swift` | Meal logging, parsing, barcode lookup, dashboard with macro progress bars |
| `BarcodeScannerView.swift` | AVFoundation barcode scanner used by meal logging |
| `WeightView.swift` | Weight logging, Canvas trend chart, history |
| `WorkoutsView.swift` | Workout logging/parsing, intensity cards |
| `SettingsView.swift` | Account, subscription, reminder controls, pending-log sync, data and diagnostics export, delete account |
| `ReminderScheduler.swift` | Local daily log notification scheduling |
| `OfflineMutationStore.swift` | File-protected pending mutation queue (`pending-mutations-v3.json`) |
| `Diagnostics.swift` | Local diagnostic event log and export text |

The iOS app communicates with the backend via Bearer token auth. Sign in with Apple sends the identity token to `/auth/apple/mobile` which verifies it and returns an API token stored in Keychain.

## Production (AWS)

- Active platform: EC2 host running Docker Compose from `~/deploy`.
- Production database: shared Docker Postgres container in the remote Compose stack (`shared_db`).
- Nightly logical database backup: the shared nightly off-server backup in `jimgreco/consolidated-deploy` (timer `backup-pilot-macrovana` on the host) takes a verified `pg_dump` and uploads it to S3; DLM policy `policy-06a5ef1af3cbbc321` retains 7 daily off-host snapshots.
- Release workflow: `.github/workflows/release.yml` (verbatim release-tools template; `verify.yml` holds the checks) → `jimgreco/release-tools` `server-release.yml` (manifest `.github/release/server.json`) and `testflight.yml` (release-tools `ios/prepare` → `ios/upload` → `ios/cleanup`), all pinned to one release-tools commit.
- Release runbook: `docs/ec2-release-runbook.md`.
- Health check: `GET /healthz` (performs live DB query).
- Version check: `GET /version`.
- Authenticated smoke script: `scripts/production-smoke.sh`, which uses a smoke API token to exercise disposable meal, quick-add, weight, sleep, and optional sexual-activity write journeys before cleanup.
- Public privacy policy: `/privacy`; source copy in `docs/privacy-policy.md`, App Store privacy notes in `docs/app-store-privacy.md`.
- Legacy Elastic Beanstalk material remains in `docs/aws-production-security-audit.md`; do not use it as the current deploy source of truth unless that platform is intentionally revived.

### Deployment Process

Deployment is automated via GitHub Actions. `.github/workflows/release.yml` (`Release`) runs `verify.yml` (the full `Required Checks`; its iOS simulator tests run only on pull requests that can affect the app) on every pull request and push to `main`; on `main` it then runs the `server` job (release-tools `server-release.yml`: GHCR image build, then `release.py` on the host refuses Compose drift, refuses to roll backwards (live build read from host image tags), recreates only `macros`, health-checks the exact build and rolls back on failure; no migrations run, schema changes remain the separate owner-run `npm run db:migrate`) and the `ios` job (`testflight.yml`, build number = commit count). Pull requests never release. To re-release without a new commit, dispatch `Release` on `main`. Every TestFlight upload is App Store-eligible (policy `buildAudience` default). For an App Store update: bump `MARKETING_VERSION` (and `.github/scripts/release-policy.json`) if the current version is already live, release normally, then dispatch `App Store Submit` with that build number and What's New text (unchecked `submit` prints the GET-only plan first). No manual `eb deploy` step is part of the active path.

When asked to deploy or "push live", always run these steps in order — no skipping:

1. **`git status`** — identify all modified/untracked files
2. **`git add`** all changed files relevant to the work
3. **Update `CLAUDE.md`** if anything was learned (new gotchas, architecture decisions, changed patterns) — then `git add CLAUDE.md`
4. **`git commit`** with a clear message describing what changed and why
5. **`git push origin main`** — once `verify` passes, GitHub Actions deploys to EC2 and uploads to TestFlight

The release uses the `EC2_HOST`, `EC2_USER`, `EC2_SSH_KEY` and `EC2_SSH_KNOWN_HOSTS` secrets; there is no pre-release DB dump (the nightly backup timer and DLM snapshots cover it) and no public `/version` check after the release; `scripts/production-smoke.sh` is run by hand, and uptime is monitored by the shared check in `jimgreco/consolidated-deploy`.

## Content Security Policy

The server sets a strict CSP header. Key constraints for frontend development:

- `img-src 'self' data: https:` — **blob: URLs are NOT allowed for images**. Always use `data:` URLs (base64) for dynamically generated image previews. Do not use `URL.createObjectURL()` for `<img>` src.
- `script-src 'self'` — no inline scripts or external scripts
- `connect-src 'self'` — no external API calls from frontend

## Frontend Notes

- All state lives in the global `state` object in `public/script.js`
- Period toggles (weekly/monthly/annual) controlled by `state.macroSnapshotPeriod`, `state.weightSnapshotPeriod`, `state.workoutSnapshotPeriod`. Switching period triggers a server request with `scope` param (e.g. `/api/daily-totals?scope=month`) to fetch the full date range.
- Charts are drawn on `<canvas>` elements with device pixel ratio scaling. All charts support tooltips on hover/click/touch.
- TDEE/energy balance feature was removed — no longer present in the codebase.
- Meal photo previews: use base64 data URLs from `state.mealImageAttachments` for `<img src>` — not blob URLs (blocked by CSP)
- Anthropic API key is required for parsing; no fallback parsing exists
