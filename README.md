# Macro Tracker Web App

A web app for tracking macros with:
- PostgreSQL database backend
- Claude natural-language meal parsing
- Barcode lookup for packaged foods via Open Food Facts
- Quick-add saved items/meals
- Daily grouping and totals
- Previous day totals
- Running 7-day average based on prior week
- Google and Apple sign-in
- Native iOS companion with HealthKit sync, first-run target setup, local reminders, pending-log retry, and diagnostic export

## Requirements
- Node.js 18+
- Docker Desktop (for local PostgreSQL)
- Google OAuth credentials (Client ID + Client Secret)
- Apple Sign-In credentials for Apple web/native sign-in
- Stripe credentials if paid subscriptions are enabled

## Local Setup
1. Install dependencies:
   ```bash
   npm install
   ```
2. Start local PostgreSQL:
   ```bash
   npm run db:up
   ```
3. Create env file:
   ```bash
   cp .env.example .env
   ```
4. Configure `.env` values:
   - `ANTHROPIC_API_KEY` (optional `ANTHROPIC_MODEL`, default `claude-opus-5-5`)
   - `SESSION_SECRET`
   - `APP_BASE_URL` (your canonical app URL; used for request-origin validation)
   - `APP_BUILD` (CI sets this to the git SHA for `/version`)
   - `ADMIN_EMAILS` or `ADMIN_USER_IDS` (comma-separated accounts allowed to open `/admin`)
   - `AI_DAILY_MEAL_PARSE_LIMIT`, `AI_DAILY_WORKOUT_PARSE_LIMIT`, `AI_DAILY_PHOTO_PARSE_LIMIT`, `AI_DAILY_ANALYSIS_LIMIT`
   - `OPEN_FOOD_FACTS_USER_AGENT` (optional custom user agent for barcode lookups)
   - `GOOGLE_CLIENT_ID`
   - `GOOGLE_CLIENT_SECRET`
   - `GOOGLE_CALLBACK_URL` (default: `http://localhost:3000/auth/google/callback`)
   - `GOOGLE_IOS_CLIENT_ID` (iOS OAuth client ID used by the native app)
   - `APPLE_BUNDLE_ID` (iOS bundle id used to verify native Sign in with Apple; defaults to `com.dailymacros.app`)
   - `SESSION_TTL_DAYS` (default: `30`)
   - `MOBILE_TOKEN_TTL_DAYS` (default: `90`, allowed: `7`-`180`)
   - `MOBILE_TOKEN_ROTATE_WITHIN_DAYS` (default: `14`, allowed: `1`-`60`; iOS rotates only while online)

   Optional DB overrides (defaults already work with `npm run db:up`):
   - `DATABASE_URL` (default fallback: `postgres://postgres:postgres@localhost:5432/macro_tracker`)
   - `PGSSL` (`false` locally; set `true` in cloud environments)
   - `PGSSL_REJECT_UNAUTHORIZED` (default: `true`)
   - `PGSSL_CA_CERT` or `PGSSL_CA_FILE` (recommended for strict RDS cert pinning)
   - `LOCAL_AUTH_BYPASS=true` to skip Google OAuth locally and auto-sign in as a default preview user
   - `LOCAL_DEV_USER_ID`, `LOCAL_DEV_USER_NAME`, `LOCAL_DEV_USER_EMAIL` to customize that local-only user

5. Start the app:
   ```bash
   npm start
   ```
6. Open [http://localhost:3000](http://localhost:3000)

## Useful Commands
- Start DB: `npm run db:up`
- Stop DB: `npm run db:down`
- Tail DB logs: `npm run db:logs`
- Initialize an empty database with separately supplied `MIGRATION_DATABASE_URL`: `npm run db:migrate`.
- Validate runtime schema compatibility without writes: `npm run check`.
- Existing databases need reviewed adoption first; see [database runtime access](docs/database-runtime-access.md).
- Load local test data for the preview user: `npm run db:seed:local`
- Rotate prod DB password safely: `npm run ops:rotate-prod-db-password`

## Test Environment
Use a fast local test path that does **not** require Postgres or OAuth:

```bash
npm run test:check
```

What it runs:
- JS syntax checks for `public/login.js`, `public/today-state.js`, `public/coach-rules.js`, `public/script.js`, `src/today-summary.js`, and `src/server.js`
- Backend, web, release, and iOS source regression tests that do not require Postgres or OAuth

If you want a full runtime test, start Postgres (`npm run db:up`), prepare its schema with `npm run db:migrate`, then run `npm start`.
For a preloaded local preview, run `npm run db:seed:local` after Postgres is up.

## Production Setup Notes

The production path is the standard `Release` workflow in
`.github/workflows/release.yml` (copied from release-tools'
`templates/release.yml`). Every pull request, `main` push and manual run first
calls `.github/workflows/verify.yml`, which must pass the JavaScript,
PostgreSQL, Docker, browser/accessibility, and iOS gates (the iOS simulator
tests run only on pull requests that can affect the app); only on `main` does it
then call the EC2 server release and the TestFlight workflow. The EC2 deploy calls the shared, commit-pinned
`jimgreco/release-tools` server release (manifest `.github/release/server.json`):
it pushes an exact-commit ARM64 image to GHCR and replaces only the `macros`
container on the host after a drift check, then requires `/healthz` and the exact
build from `/version` inside the container. Uptime is monitored by the shared check in
`jimgreco/consolidated-deploy`; `scripts/production-smoke.sh` can be run by hand.

Required GitHub Actions secrets for deploy:
- `EC2_SSH_KEY`
- `EC2_USER`
- `EC2_HOST`
- `EC2_SSH_KNOWN_HOSTS` (pinned host key; required)

For the current EC2/Docker Compose deployment set:
- `DATABASE_URL` to the internal Docker Postgres connection string
- `PGSSL=false`
- `APP_BASE_URL=https://your-production-domain`
- `SESSION_SECRET` to a long random value (required in production)
- `APP_BUILD` (set per release by the release override to the 7-character commit)
- `ADMIN_EMAILS` or `ADMIN_USER_IDS` to the production admin allowlist
- AI usage limit env vars to the intended beta limits

Operational safeguards:
- `GET /healthz` performs a live `SELECT 1` against PostgreSQL and returns `503` if the database is unavailable.
- `GET /version` exposes app version, build SHA, Node version, and start time for smoke checks and support.
- The release pins the SSH host key from `EC2_SSH_KNOWN_HOSTS` and fails if the exact build is not healthy and reported by `/version` inside the container.
- `scripts/production-smoke.sh` runs production smoke checks on demand; uptime is monitored by the shared check in `jimgreco/consolidated-deploy`.
- Authenticated production smoke checks use the configured smoke account to exercise disposable meal, quick-add, weight, sleep, and optional sexual-activity create/update/delete journeys, then clean up created records.
- Nightly backups: the shared nightly off-server backup in `jimgreco/consolidated-deploy` (timer `backup-pilot-macrovana` on the host) takes a verified `pg_dump` and uploads it to S3; the AWS DLM policy also retains 7 daily EBS snapshots.
- Before wider beta pushes, confirm the latest shared backup and DLM snapshot are fresh, and confirm the smoke token still reaches the intended production account.
- The public privacy policy is served at `/privacy`; the repo copy lives in `docs/privacy-policy.md`, and App Store privacy notes live in `docs/app-store-privacy.md`.
- Elastic Beanstalk material in `docs/aws-production-security-audit.md` is legacy unless that platform is intentionally revived.
- Use `npm run ops:rotate-prod-db-password` only if the RDS/Elastic Beanstalk path is revived and verified.
- Do not enable RDS managed master-password rotation unless the app is changed to read the current secret from Secrets Manager at runtime.

Run the production release runbook in:
- `docs/ec2-release-runbook.md`

## Notes
- Login is required for all app/API usage.
- `/admin` is restricted to the `ADMIN_EMAILS`/`ADMIN_USER_IDS` allowlist; local auth bypass users are admins only outside production.
- When `LOCAL_AUTH_BYPASS=true` in a non-production environment, the app injects a local default user and skips the Google sign-in flow.
- If Google OAuth env vars are missing, login will show an auth configuration error.
- If `ANTHROPIC_API_KEY` is missing, AI parsing and analysis are unavailable.
- Barcode lookup uses Open Food Facts product data when a UPC/EAN is scanned or entered; nutrition coverage depends on that public database.
- Data is stored in PostgreSQL.
- Native iOS users can export diagnostics from Settings. Pending log writes are queued locally after connectivity failures and retried when the app becomes active or when the user taps Sync Pending Logs.

## API Endpoints
- `GET /healthz`
- `GET /api/me`
- `POST /api/parse-meal`
- `GET /api/barcode/:barcode`
- `POST /api/parse-workout`
- `POST /api/sync-workouts`
- `POST /api/entries/bulk`
- `PUT /api/entries/:id`
- `DELETE /api/entries/:id`
- `GET /api/saved-items`
- `POST /api/saved-items`
- `PUT /api/saved-items/:id`
- `DELETE /api/saved-items/:id`
- `POST /api/quick-add`
- `GET /api/dashboard`
- `GET /api/daily-totals`
- `GET /api/weights`
- `POST /api/weights`
- `GET /api/workouts`
- `POST /api/workouts`
- `GET /api/sleep`
- `POST /api/sleep`
- `GET /api/sexual-activity`
- `POST /api/sexual-activity`
- `GET /api/account/export`
- `DELETE /api/account`

### Weekly summary (`GET /api/weekly-summary?week=YYYY-MM-DD`)
Read-only endpoint for the weekly-review routine; the contract lives in that
repo at `docs/weekly-summary-contract.md`. It is registered before sessions and
the `/api` mounts in `src/server.js` and implemented in `src/weekly-summary.js`
plus `getWeeklySummaryRows` in `src/db.js` (one `READ ONLY` snapshot).
- Enabled only when both `WEEKLY_SUMMARY_TOKEN_SHA256` (lowercase hex SHA-256 of
  the bearer token) and `WEEKLY_SUMMARY_EMAIL` are set; otherwise, and for a
  missing or wrong token, it returns the normal API 404. Sessions and normal
  `api_tokens` are never accepted on it, and its token works nowhere else except
  `GET /api/checkin-evidence` below (same account, also read-only).
- `current.alcohol` / `previous.alcohol` (`{days, drinks, kcal}`), each day's `alcoholKcal` and
  `change.alcoholKcal` are an estimate and a floor: for entries whose name reads as an
  alcoholic drink (`ALCOHOL_NAME_PATTERN` in `src/db.js`), the calories that protein, carbs
  and fat do not account for (20 kcal or more). A drink inside a meal's name, or not
  logged, is not counted.
- `week` must be a Monday (`400` otherwise). `200` responses are `Cache-Control: no-store`
  and report Monday–Sunday plus the previous week in the user's saved timezone;
  averages use Complete days only. An unknown email returns `data.status: "no-account"`.
- Oura-derived fields (`sleepScore`, `readinessScore`, `avgSteps`) are always `null`:
  the routine sends this payload to an AI model, and Oura data must stay out of AI inputs.
- Shares the IP-keyed rate limiter (30 requests / 15 minutes), whose counter row
  is the route's only database write.

### Check-in evidence (`GET /api/checkin-evidence?start=YYYY-MM-DD&end=YYYY-MM-DD`)
Read-only detail behind the weekly summary, for the weekly-review coaching
routine. Implemented in `src/checkin-evidence.js` plus `getCheckinEvidenceRows`
in `src/db.js` (one `READ ONLY` snapshot), registered next to the weekly summary.
- Deliberately reuses the weekly-summary token and account: the same
  `WEEKLY_SUMMARY_TOKEN_SHA256` / `WEEKLY_SUMMARY_EMAIL` and the same auth guards
  (`createWeeklySummaryAuth`), so it is a 404 whenever the weekly summary is, and
  for a missing or wrong token. That token is accepted only on these two routes;
  sessions and normal `api_tokens` are never accepted here.
- `start`/`end` are calendar dates, `start <= end`, 1–31 days inclusive (`400`
  otherwise). Days are local dates in the user's saved timezone.
- `200` (`Cache-Control: no-store`): `{ version: 1, app: "macros", range: {start, end},
  timezone, generatedAt, data }`. `data` is `{ status: "no-account" }` for an unknown
  email, else `status: "ok"` with `entries`, `nutritionDays` (explicit
  complete/partial; a missing day is unknown), `macroTargets` (calories, protein,
  carbs, fat, fiber; full history with `effective_date <= end`), `weights`, `waists`,
  `checkins`, `photos` (ready photo metadata only, never object keys or URLs),
  `weightTargets` (history to `end`) and `sleep` (the weekly summary rule: live
  `healthkit`/`manual` rows with no Oura document link).
- Never reads `oura_documents`; food and weight rows whose `source`, `source_detail` or
  `external_id` mentions Oura are excluded. Sleep uses only the weekly summary rule above,
  so Oura-app nights that arrive through Apple Health are included (they are not Oura API data). Deleted rows are excluded. Each kind is bounded at
  5,000 rows: more returns `500 {"error":"too-many-rows"}` rather than truncating.
- Own rate-limiter bucket (30 requests / 15 minutes), its only database write.
