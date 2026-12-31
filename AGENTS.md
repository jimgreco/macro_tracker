# Macro Tracker — Codex Guide

## Efficient Start

- Use supplied context once. Before code edits, inspect `git status --short --branch`,
  `git diff --stat`, and `git diff --cached --stat`, then relevant hunks. Preserve
  unrelated work and stage only the requested scope when committing.
- Start with the paths below and narrow `rg` searches. Batch independent reads;
  reuse installed dependencies and build caches unless a change invalidates them.
- Make routine reversible decisions and complete the authorized outcome. Avoid
  speculative cleanup, repeated permission questions, and unrelated work.
- Run meaningful checks for the changed surface once after edits settle, including
  the repository's required gates. Repeat only when new evidence invalidates them.
  Documentation-only edits need diff, link/path, and whitespace review.
- For requested releases, follow the current workflow and verify the final pushed
  SHA and applicable live results. Keep build, deployment, TestFlight upload, and
  physical-device evidence distinct. Report the outcome and actual verification.

## Task Routing

- Use Key Files and Testing below for entry points and existing commands.
- Detailed feature and native guidance is in
  [docs/CODEX_FEATURE_REFERENCE.md](docs/CODEX_FEATURE_REFERENCE.md). Before code
  changes, search that file for the affected feature and read the matching notes;
  do not load the entire reference for an unrelated task.
- Server/web work starts in `src/`, `public/`, and `test/`; native work starts in
  `ios/DailyMacros/`. `npm run test:check` is the existing no-database check.
- Use the database integration/upgrade checks below for persistence changes and
  the current CI/release runbooks for shipping. Preserve all required release gates.
- Keep account isolation, durable deletion tombstones, replay-safe mutations,
  and independent fail-closed integration Read/Write choices intact.
- Repeated meal entry deletes succeed for account-owned tombstones and preserve
  the original deletion timestamp; missing or other-account entries still return
  404. iOS must block overlapping entry and meal deletion actions.
- iOS meal and entry edit sheets keep Save available unless a save is running.
  Validate on Save and show errors inside the editor; do not gate Save on change
  detection.
- Review days uses the exact account-local trend window and never writes completeness.
  Load all `entriesDay` dashboard pages before exposing grouped meals for editing;
  preserve separate global recent history for Quick Items and discard stale day loads.
- Bulk meal entries and requested Quick Adds must validate before writing and
  commit in the same transaction. Combining entries must lock and validate the
  live rows inside its transaction so overlapping requests cannot regroup them.
- Remembered nutrition corrections require matching normalized units; a generic
  serving is not interchangeable with grams or an item count.
- Oura API data and derived values must stay out of every AI/ML input, including
  OpenAI, Apple Foundation Models, narration, and ChatGPT-targeted exports.
- `GET /api/weekly-summary` and `GET /api/checkin-evidence` (README) are the only
  routes that accept the `WEEKLY_SUMMARY_TOKEN_SHA256` token, for the single
  `WEEKLY_SUMMARY_EMAIL` account; both are read-only AI-bound payloads, so they
  never read `oura_documents` and exclude Oura-sourced or Oura-linked rows. Keep
  their shared auth in `createWeeklySummaryAuth`; never widen the token further.
- Progress check-in forms stage photos until Save. Preserve the returned check-in
  ID and unfinished selections on upload failure so retries cannot create another
  check-in; see the progress check-in notes in the feature reference.
- Waist readings belong in that same check-in form. Save notes and the linked waist
  reading atomically; preserve the native replayable queue and older clients that
  omit the waist payload. Clear/delete measurements with tombstones.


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
npm run db:migrate  # Initialize an empty DB with MIGRATION_DATABASE_URL
npm run check       # Read-only schema compatibility check
npm run db:seed:local  # Optional: seed preview data
npm run dev         # Start with file watcher
```

Set `LOCAL_AUTH_BYPASS=true` in `.env` to skip Google/Apple OAuth setup locally.
Debug iOS builds auto-request `/auth/dev/mobile` when pointed at localhost; that endpoint is available in non-production without enabling the web `LOCAL_AUTH_BYPASS`.

## Common Commands

| Command | Purpose |
|---------|---------|
| `npm start` | Start server |
| `npm run dev` | Start with file watcher |
| `npm test` | Run all tests |
| `npm run test:check` | Syntax check + tests (no DB needed) |
| `npm run db:up` / `db:down` | Start/stop PostgreSQL |
| `npm run db:seed:local` | Seed local preview data |
| `npm run test:db:integration` | Run PostgreSQL-backed fresh-schema integration tests |
| `npm run test:db:upgrade` | Run the supported legacy-schema upgrade test |
| `npm run test:e2e` | Run Chromium product journeys and accessibility checks |

If Docker is unavailable locally but Homebrew Postgres binaries exist, a throwaway smoke DB can be created with `initdb`, started on a high port with `pg_ctl -o "-p 55433 -k /tmp"`, and used via `DATABASE_URL=postgres://postgres@127.0.0.1:55433/postgres`. Stop it with `pg_ctl -D <dir> stop` after the smoke.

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
ADMIN_EMAILS=            # Comma-separated admin email allowlist for /admin and admin-only UI details
ADMIN_USER_IDS=          # Comma-separated admin user ID allowlist
STRIPE_SECRET_KEY=       # Stripe secret key
STRIPE_WEBHOOK_SECRET=   # Stripe webhook signing secret
```

See `.env.example` for full list.

## Testing

Uses Node's built-in `node:test` module.

- `test/api-infrastructure.test.js` — API infra: soft deletes, pagination, auth, billing, GDPR, release workflow smoke checks
- `test/http-routes.test.js` — Real Express route coverage with stubbed DB/parser dependencies for timezone prefs, provenance/corrections, templates, and weekly recap
- `test/db-integration.test.js` — Opt-in PostgreSQL integration test for feature-foundation persistence; runs only when `TEST_DATABASE_URL` is set
- `test/webhook-inbox-db.test.js` — Opt-in PostgreSQL concurrency, lease recovery, retention, and Stripe atomicity coverage; runs only when `TEST_DATABASE_URL` is set
- `test/db-upgrade-path.test.js` — Disposable legacy-schema upgrade coverage; runs only when `TEST_UPGRADE_DATABASE_URL` is set
- `test/e2e/` — Playwright Chromium journeys and focused axe accessibility checks
- `test/ios-safari-regression.test.js` — Mobile nav regression
- `test/ui-regression.test.js` — UI component tests
- `test/workout-parse.test.js` — Workout parsing logic

Run `npm run test:check` for fast syntax + test pass (no database required).
Run `TEST_DATABASE_URL=postgres://... npm run test:db:integration` before pushing DB/schema-heavy work, and use a separate empty disposable database with `TEST_UPGRADE_DATABASE_URL=postgres://... npm run test:db:upgrade` for migration changes.
The client-mutation recovery suite terminates synthetic database connections and requires a loopback database whose name ends in `_test`; CI uses `macro_tracker_fresh_test`. Preserve that guard when updating CI database names.
Fixtures asserted through rolling analysis windows must use dates relative to the test run; fixed historical dates eventually age out. Keep explicit fixed dates for DST/travel cases that query those dates directly.

## Feature Reference

Detailed Architecture Notes and the iOS file/behavior guide live in
[docs/CODEX_FEATURE_REFERENCE.md](docs/CODEX_FEATURE_REFERENCE.md). Read the
applicable feature notes before editing that behavior; the original guidance is
preserved there.

## Production (AWS)

- Active platform: EC2 host running Docker Compose from `~/deploy`.
- Production database: shared Docker Postgres container in the remote Compose stack (`shared_db`).
- The production image is built in CI from this repository (ARM64, pushed to `ghcr.io/jimgreco/macro_tracker:<sha>`); the host no longer builds from `~/macros`. Keep `.dockerignore` excluding legacy `.elasticbeanstalk` artifacts, `.env*`, keys and data.
- Nightly logical database backup: the shared nightly off-server backup in `jimgreco/consolidated-deploy` (timer `backup-pilot-macrovana` on the host) takes a verified `pg_dump` and uploads it to S3; DLM policy `policy-06a5ef1af3cbbc321` retains 7 daily off-host snapshots.
- Release workflow: `.github/workflows/release.yml`, a verbatim copy of release-tools `templates/release.yml` (only the pinned commit differs). Its `verify` job calls `.github/workflows/verify.yml` (`workflow_call` only), which gates JavaScript/HTTP, PostgreSQL fresh and upgrade paths, Docker, browser/accessibility, and iOS simulator tests behind the stable `verify / Required Checks` context. The iOS simulator tests run only on pull requests whose changed files can affect the app; runs on `main` skip them.
- Server releases use the shared engine `jimgreco/release-tools` (`.github/workflows/server-release.yml` + `server/release.py`, pinned by commit in `release.yml`) with the manifest `.github/release/server.json`. TestFlight is the reusable `.github/workflows/testflight.yml`, built on `release-tools/ios/{prepare,upload,cleanup}` at the same pinned commit. Both are called only after `verify` succeeds. Bump both pins together when adopting a newer release-tools commit.
- The EC2 Compose override pins `ANTHROPIC_MODEL=claude-opus-5-5`; keep it aligned with API defaults when upgrading models so a stale host environment cannot override the release.
- Canonical production auth routing is `APP_BASE_URL=https://macrovana.com`, `GOOGLE_CALLBACK_URL=https://macrovana.com/auth/google/callback`, and `APPLE_REDIRECT_URI=https://macrovana.com/auth/apple/callback`. The EC2 deploy override pins these values. TestFlight builds with `API_BASE_URL=https://macrovana.com` and the engine's artifact check enforces `APIBaseURL == apiOrigin` from the release policy.
- Release runbook: `docs/ec2-release-runbook.md`.
- Health check: `GET /healthz` (performs live DB query).
- Version check: `GET /version`.
- Authenticated smoke script: `scripts/production-smoke.sh`, which uses a smoke API token to exercise disposable meal, quick-add, weight, sleep, and optional sexual-activity write journeys before cleanup.
- Public privacy policy: `/privacy`; source copy in `docs/privacy-policy.md`, App Store privacy notes in `docs/app-store-privacy.md`.
- App Store screenshots: `bundle exec fastlane ios screenshots` drives the `DailyMacrosScreenshots` UI-test target. The app runs with `--app-store-screenshots`, uses debug-only deterministic data from `ScreenshotSeedData.swift`, and writes review assets to `fastlane/screenshots/`. The manual GitHub workflow is `.github/workflows/app-store-screenshots.yml`; leave `upload_to_app_store=false` until screenshots are reviewed.
- Public support: `/support.html` and `info@macrovana.com`; keep web/native support instructions and privacy-policy contact details consistent.
- Register the support page before `requireAuth`, so App Store visitors can open it without an account. The App Store target is iPhone-only; screenshot capture defaults to iPhone and pins a simulator runtime available on the GitHub runner.
- Do not present upgrade prompts or new Stripe checkout in web, iOS, or the API while plan gating is disabled. Preserve historical Stripe webhook processing and portal access for existing subscribers. Apple requires in-app purchase for digital upgrades in many storefronts.
- Screenshot tooling: keep the generic `ruby` platform in `Gemfile.lock` for CI portability. CFPropertyList 3.0.9 requires Ruby < 3.2, so the Ruby 3.3 workflow uses the compatible 3.0.7 pin.
- TestFlight uses only the existing identity/profile pinned in `.github/scripts/release-policy.json` (certificate fingerprints, profile UUID/name, app id, every TestFlight group, approved tester hashes). The release-tools engine does GET-only signing/audience checks, manual archive/export without provisioning updates, source/artifact verification and processed-build/group verification. Every upload is App Store-eligible (policy `buildAudience` default `APP_STORE_ELIGIBLE`); rotating the profile requires a policy commit. See [docs/native-testflight-existing-assets.md](docs/native-testflight-existing-assets.md). Missing resources or broader audiences stop the release; never repair Apple configuration or copy another app's credentials to pass a guard.
- Keep every Xcode `MARKETING_VERSION` aligned with `.github/scripts/release-policy.json`. Apple closes an approved marketing-version train: increasing only the Git-count build cannot reopen it. Verify the current version read-only and choose a higher marketing version before retrying a 90186/90062 rejection.
- Legacy Elastic Beanstalk material remains in `docs/aws-production-security-audit.md`; do not use it as the current deploy source of truth unless that platform is intentionally revived.

After a successful native upload, use `verify-testflight.yml` with the original
`build` and `source_sha` to repeat GET-only processing/audience verification. It
runs the pinned engine's `asc-readonly.mjs verify-upload` without another archive or upload; do not
rerun the upload job just because its final Apple read failed.

### Deployment Process

Deployment is automated by `.github/workflows/release.yml`. Every push to `main` runs `verify` (the full `Required Checks` aggregate) and, once it passes, deploys to EC2 (`server` job) and uploads an App Store-eligible TestFlight build (`ios` job). Pull requests only verify. A manual `workflow_dispatch` of `Release` on `main` re-releases without a new commit (`server` and `ios` inputs default true). No direct deploy/TestFlight dispatch or manual `eb deploy` step is part of the active path.

When asked to deploy or "push live", always run these steps in order — no skipping:

1. **`git status`** — identify all modified/untracked files
2. **`git add`** all changed files relevant to the work
3. **Update `AGENTS.md`** if anything was learned (new gotchas, architecture decisions, changed patterns) — then `git add AGENTS.md`
4. **`git commit`** with a clear message describing what changed and why
5. **`git push origin main`** — GitHub Actions runs all required gates and, once `verify` passes, deploys to EC2 and uploads to TestFlight

`verify.yml` retains diagnostics for failed gates. The `server` job calls release-tools' `server-release.yml` with `EC2_HOST`, `EC2_USER`, `EC2_SSH_KEY` and `EC2_SSH_KNOWN_HOSTS`: it publishes the image to GHCR, then `release.py` on the host refuses live Compose drift, refuses to roll backwards (`refuse_backwards`), writes `~/deploy/releases/macros-image-<sha>.json` (image + `APP_BUILD` only), recreates only `macros` (`--no-deps --no-build`, rollback image tagged) and requires `/healthz` plus `/version` `appBuild == <sha7>` inside the container, rolling back on failure. It runs no migrations: production schema changes stay the separate owner-run `npm run db:migrate` with `MIGRATION_DATABASE_URL`, before the release. There is no pre-release database dump and no public `/version` check after the release; `scripts/production-smoke.sh` is run by hand, not by the release; uptime is monitored by the shared check in `jimgreco/consolidated-deploy`. Configure and verify strict main protection only after the `verify / Required Checks` context has completed successfully; see `docs/ci-release-gates.md`. GitHub only enables `allow_fork_syncing` for a read-only locked branch, so the current writable protected-main policy must keep both `lock_branch` and `allow_fork_syncing` false.

## Content Security Policy

The server sets a strict CSP header. Key constraints for frontend development:

- `img-src 'self' data: https:` — **blob: URLs are NOT allowed for images**. Always use `data:` URLs (base64) for dynamically generated image previews. Do not use `URL.createObjectURL()` for `<img>` src.
- `script-src 'self'` — no inline scripts or external scripts
- `connect-src 'self'` — no external API calls from frontend

## Frontend Notes

- All state lives in the global `state` object in `public/script.js`
- The shared web visual tokens and component overrides live in the final commercial-app layer of `public/styles.css`. At mobile widths, the existing five-item `.main-nav` becomes the safe-area-aware bottom dock; do not add a second navigation implementation or change the destination data attributes.
- Keep the meal date header able to wrap and review-dialog grid tracks able to shrink. Browser fixtures block remote fonts, so narrow-screen checks must also cover wider fallback glyph metrics; preserve the document and dialog overflow assertions.
- Web Coach Tony P. cards live in `public/index.html` slots (`macros-coach`, `workout-coach`, `weight-coach`, `sleep-coach`) and are rendered from deterministic local rules in `public/coach-rules.js`; `public/script.js` owns DOM rendering, category controls in Account & Privacy, admin-only source labels in cards and the "Why am I seeing this?" modal, and dismissal sync. Web Coach Tony P. shares `/api/coach/dismissals` today/pattern sync with iOS and must not call Anthropic/OpenAI for routine coaching.
- Period toggles (weekly/monthly/annual) controlled by `state.macroSnapshotPeriod`, `state.weightSnapshotPeriod`, `state.workoutSnapshotPeriod`. Switching period triggers a server request with `scope` param (e.g. `/api/daily-totals?scope=month`) to fetch the full date range.
- Charts are drawn on `<canvas>` elements with device pixel ratio scaling. All charts support tooltips on hover/click/touch.
- TDEE/energy balance feature was removed — no longer present in the codebase.
- Meal photo previews: use base64 data URLs from `state.mealImageAttachments` for `<img src>` — not blob URLs (blocked by CSP)
- Anthropic API key is required for parsing; no fallback parsing exists

## Workout period coverage

Workout responses include `daysCounted`: calendar days from the earliest non-deleted workout through today, capped at the selected 7/30/365 days. Use it for days-active denominators and weekly pace (days counted / 7), independently of paginated entries.

## Sex activity summaries

The Health subtab is labeled Sex. Keep the stored activity type `other` for compatibility and display it as Manual Stimulation. Graph category totals use the full-scope `dailyTypes[].counts` from `listSexualActivityEntries`, never the paginated recent-entry list. Filter summaries to the same 7/30/365 local-calendar days shown in the graph and use the shared response `daysCounted` for each category: calendar days since the earliest non-deleted activity across all categories, including today and quiet days, capped at 7/30/365 (zero without history).

## Waist evidence tracking

Waist measurements live in `waist_entries` (schema/store/validation in `src/waist.js`). Preserve one or two raw readings, entered unit, landmark method, timestamp and notes; average in centimeters for comparison. Never compare different landmarks as one continuous series. Web and iOS entry points are Health > Weight; iOS uses the protected replayable `.waist` mutation queue. Account export/deletion coverage is registered in `src/data-inventory.js`.

## Oura and HealthKit reconciliation

`src/health-reconciliation.js` serializes source-aware HealthKit ingestion and direct sleep/workout upserts under the same account advisory lock. New native imports include observed `HKSourceRevision` name/bundle and aggregate timing evidence; never hard-code an assumed Oura bundle identifier. Sleep sessionization groups by source before merging intervals. Awake duration is objective; perceived wake-ups, quality and notes are user annotations. Legacy rows acquire source evidence on the next native replay, with a one-time account-scoped 90-day source pass followed by normal 30-day queries.

Oura-app sleep arriving through HealthKit is skipped while direct Oura is connected and syncing, except when the user has explicitly turned Oura Sleep Read off (`integration_data_permissions`, source `oura`, data type `sleep`): then the HealthKit copy is the only copy and new nights import, but never nights already covered by direct Oura. Workouts keep the connection-based rule. Those HealthKit rows are not Oura API data.

Direct Oura workout projections use `workout_entries.source = 'oura'` and are read-only; exclude those rows from `getAnalysisSnapshot`, all model narration contexts, and HealthKit exports. Deleting a projection is a durable ignore. The 72-hour fallback grace never permits covered provider days to be reimported. `health_transport_coverage` retains only coverage days and ignore IDs across disconnect; account export/deletion includes it. `GET /oura/recovery` is the shared deterministic web/iOS display contract, and `/oura/evidence` returns only scoped timestamps/counts for operator verification. Recovery documents and derived values remain prohibited from AI inputs.

Compose 2.26.1 may hash `--no-deps` releases without external dependency edges.
The release helper accepts only the exact scoped hash after a lossless full JSON
roundtrip; preserve internal app dependencies and the effective-environment guard.

Docker builds must exclude root/nested `.env*`, private key files, credential
folders, and host `data`/`backups`. The only PEM exception is the reviewed public
`certs/us-east-2-rds-bundle.pem`; CI validates certificate-only content and exact
image bytes. `scripts/check-docker-context.sh macros` injects synthetic sentinels
only into a disposable clean Git archive and verifies real image exclusions.

## Database runtime and migration boundary

- Normal startup only checks the reviewed schema contract; it never creates or repairs tables.
- Run `npm run db:migrate` as a separate process with `MIGRATION_DATABASE_URL` supplied by the owner. It never falls back to runtime `DATABASE_URL`.
- Existing databases require reviewed `--adopt-existing` (with `--` before that flag for npm). Adoption validates structure and adds only compatibility metadata; it does not replay historical data repairs. Fresh initialization requires an empty public schema.
- See `docs/database-runtime-access.md` for the owner/runtime split, rollout ordering and rollback limits. Do not deploy this startup change before schema adoption is approved and completed.
- Runtime must not receive migration credentials or membership in its object-owner role. Schema changes require an updated contract, an explicit migration, reviewed grants and a compatible rollback floor.

## Native offline recovery

`OfflineMutationStore` preserves ownerless legacy bytes and unreadable protected files. Owned queues migrate by exact-byte rename to `pending-mutations-v3.json`, away from older clients' replay path; a post-downgrade v2 file stays quarantined. Journal replayable requests before sending, hold rejected/ambiguous requests for explicit review, and keep retry UUID/body unchanged. Set aside is a retained local archive, not irreversible deletion. Recovery exports and actions are account/session fenced. See `docs/client-mutation-recovery.md`; never infer a legacy owner or recreate an uncertain request under a new UUID.

## Apple Health daily metrics

`health_daily_metrics` (`src/health-metrics.js`) stores one HealthKit daily value per (user, metric, local date): steps, active energy, exercise minutes, walking + running distance (m), flights climbed, walking speed (m/s), walking step length (m) (HealthKit `activity` data type) and resting heart rate, HRV SDNN, VO2 max, heart rate daily average and daily minimum, respiratory rate, oxygen saturation (percent 0–100; iOS multiplies HealthKit's fraction) (`heart`). The metric CHECK is versioned: contract feature version 4 lists the version-3 CHECK as an accepted `alternative`, the store probes the live structure version, and on v3 the newer ids are skipped (`skipped` + `unsupportedMetrics`, never a 500) until the owner runs `npm run db:migrate:health-metrics-v2`; images older than that change cannot start after it (rollback floor in the runbook). Adding another metric repeats this: a new `since` version, a CHECK alternative, a migration and a release-before-migration order. Web/iOS show distance in miles, speed in mph and step length in inches. `activity` and `heart` are optional read-only catalog types: a missing permission row means off, never sets `configurationRequired`, and access PUTs from older builds that omit them keep the stored choice. `POST /api/health-metrics` upserts (latest value wins) per enabled group; `GET /api/health-metrics` feeds Health > Activity. The table is a schema-contract `optionalFeature`: startup passes without it and the feature stays off until the owner runs `npm run db:migrate:health-metrics` (see `docs/ec2-release-runbook.md`). These HealthKit rows (including HealthKit copies written by the Oura app) are AI-eligible and feed the weekly summary `health` block; direct Oura API activity (`oura_documents`, Oura `activity`) is not and must never be written here. The top-level weekly summary `avgSteps` stays the null Oura slot.

## Fiber tracking

Fiber grams are nullable: unknown is not zero. Preserve omitted fiber on legacy edits, scale known values with portions, and derive multi-item Quick Add totals from components. Daily fiber totals require full item coverage; export known grams and counts alongside null totals. Fiber targets use historical `macro_targets` like other nutrients. Schema v2 needs the explicit additive `npm run db:migrate:fiber` with owner-supplied `MIGRATION_DATABASE_URL` before rollout; never use runtime credentials for DDL. See `docs/fiber-tracking.md`.
