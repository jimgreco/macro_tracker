# CI and Release Gates

`Release` (`.github/workflows/release.yml`) is the only pull-request and `main`
orchestrator. Its `verify` job calls `.github/workflows/verify.yml`, and the
stable branch-protection context is **verify / Required Checks**.

The context aggregates five independent jobs:

- JavaScript syntax, unit, HTTP-route, and source-regression tests.
- PostgreSQL 16 fresh-schema integration and supported legacy-schema upgrade.
- The production Dockerfile build.
- Chromium browser journeys plus critical axe accessibility checks.
- A signing-disabled iOS simulator build with executable Swift unit tests. It
  runs only on pull requests whose changed files can affect the app; runs on
  `main` skip it and the context counts the skip as a pass.

Every job uploads failure diagnostics for 14 days. Every push to `main` deploys
to EC2 (shared `jimgreco/release-tools` server release) and uploads an App
Store-eligible TestFlight build, but only after `verify` succeeds; pull
requests never release. `verify.yml` and `testflight.yml` are `workflow_call`
only, so a release cannot bypass the orchestrator. A manual run of `Release` on
`main` re-releases without a new commit and still reruns the gates first (the
iOS simulator tests excepted, as above).

## Main protection

GitHub cannot require a check context until that context has appeared at least
once. Main protection was enabled after the first successful `Required Checks`
run. Moving the checks into `verify.yml` renamed the context from
`Required Checks` to `verify / Required Checks`; protection must be re-applied
with the steps below after the first successful run under the new name. Use this sequence when recreating or changing it:

1. Land the workflow while `main` is still unprotected.
2. Wait for the `verify / Required Checks` job on that exact SHA to finish successfully.
3. Review the dry run:

   ```bash
   scripts/configure-required-checks.sh jimgreco/macro_tracker main
   ```

4. Apply branch protection:

   ```bash
   scripts/configure-required-checks.sh --apply jimgreco/macro_tracker main
   ```

5. Verify both the latest check and protection configuration:

   ```bash
   scripts/verify-required-checks.sh jimgreco/macro_tracker main
   ```

The setup enables strict/up-to-date required checks, linear history, admin
enforcement, conversation resolution, and force-push/deletion protection. It
keeps the branch writable after successful checks, so GitHub correctly reports
fork syncing as disabled; that setting only applies to read-only locked
branches. It does not impose an approval-count policy. Review the JSON in
`scripts/configure-required-checks.sh` before applying if repository governance
needs a required-review policy too.

Do not rename the `Required Checks` job in `verify.yml`, or the `verify` job in
`release.yml`, without updating protection and these scripts. Individual implementation job names may change without changing the
stable required context.

## Oura coverage boundary

Main currently exposes the bounded Today recovery status (`unavailable` or
`disconnected`) but not JIM-52's direct Oura client models and endpoints. The
Swift and browser gates exercise the current Today API/status contract without
copying off-main JIM-52 code. When JIM-52 lands, extend
`OuraAPIContractTests.swift` and the browser status journey to cover its
connection, decoding, refresh, and error cases; keep those product changes in
JIM-52.
