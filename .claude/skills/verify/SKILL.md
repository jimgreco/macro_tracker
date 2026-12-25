---
name: verify
description: How to check a change to Macrovana end to end. Use after any code change and before reporting work as done.
---

# Verify Macrovana

Node and Express backend (`src/`), a vanilla JS single-page frontend (`public/`), PostgreSQL, and the SwiftUI app in `ios/DailyMacros/`. The app is called DailyMacros in code.

## 1. Fast checks

```bash
npm ci
npm run test:check      # syntax checks plus unit tests, no database needed
```
When you touched `src/db.js` or a migration, also:
```bash
npm run db:up
TEST_DATABASE_URL=postgres://... npm run test:db:integration          # skipped unless set
TEST_UPGRADE_DATABASE_URL=postgres://... npm run test:db:upgrade      # skipped unless set; a separate empty database
```


## 2. Run it

```bash
npm run db:up
cp .env.example .env    # set LOCAL_AUTH_BYPASS=true for local sign-in
MIGRATION_DATABASE_URL=$DATABASE_URL npm run db:migrate   # fresh database only
npm run check
npm run db:seed:local
npm run dev             # http://127.0.0.1:3000
```
Browser journeys: `npx playwright install chromium` once, then `npm run test:e2e`.

Native: the `DailyMacros` scheme of `ios/DailyMacros/DailyMacros.xcodeproj`, in the iOS simulator.


## 3. Exercise the change

In a browser at phone width first, then desktop:

- Log a meal by text and see it parsed; edit it in its modal; combine two entries into a meal and split them again.
- Quick Add from the dropdown. Target: ready to use within 300 ms of tapping through to it, with a heavy account. `quick-add-search.spec.js` and `QuickAddListTests` guard it.
- Tabs in order: Today, Macros, Workouts, Health, Insights (Weight is a Health subtab). Each period toggle (week, month, year) redraws its chart, and chart tooltips work on hover and tap.
- Entry display reads like `28g protein · 12g carbs · 6g fat` and `220 cal`.
- A meal photo preview shows. It must be a `data:` URL; `blob:` is blocked by the CSP.
- Read the console for CSP violations and errors.


## 4. Before you report done

- `npm run test:check` passes; database tests pass if you touched queries or schema; `npm run test:e2e` passes for UI changes.
- You saw the change in the browser, and in the simulator for native changes.
- Daily boundaries still follow the resolved timezone (explicit `tz`, then the saved `users.timezone`, then `America/New_York`).
- Deleted rows stay soft-deleted and every new SELECT filters `deleted_at IS NULL`.

If the session has no Xcode or simulator (a Linux cloud session), run every check above that does not need one and say plainly in your report that the native check was not run.
