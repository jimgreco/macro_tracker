const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

function read(relativePath) {
  return fs.readFileSync(path.join(__dirname, '..', relativePath), 'utf8');
}

// ── db.js schema & exports ──

test('db.js exports all required functions', () => {
  const db = read('src/db.js');
  const requiredExports = [
    'initDb',
    'getPool',
    'checkDatabaseHealth',
    'upsertUser',
    'getUserAccountControls',
    'listAdminAccounts',
    'updateAdminAccountControls',
    'updateUserPreferences',
    'getProviderUserId',
    'logAudit',
    'logClientDiagnostic',
    'listClientDiagnostics',
    'addEntries',
    'copyEntriesForLocalDay',
    'copyEntriesToLocalDay',
    'updateEntry',
    'deleteEntry',
    'scaleMealGroup',
    'addSavedItem',
    'updateSavedItem',
    'deleteSavedItem',
    'listSavedItems',
    'addStarterQuickAdds',
    'quickAddFromSaved',
    'applyFoodCorrections',
    'claimLegacyData',
    'getDashboard',
    'getDailyTotals',
    'getNutritionDayCompleteness',
    'getNutritionDayCompletenessForDays',
    'listNutritionDayCompleteness',
    'setNutritionDayCompleteness',
    'getMacroTargets',
    'setMacroTarget',
    'addWeightEntry',
    'updateWeightEntry',
    'deleteWeightEntry',
    'listWeightEntries',
    'getWeightTarget',
    'setWeightTarget',
    'clearWeightTarget',
    'addWorkoutEntry',
    'updateWorkoutEntry',
    'deleteWorkoutEntry',
    'listWorkoutEntries',
    'getAnalysisSnapshot',
    'saveAnalysisReport',
    'getLatestAnalysisReport',
    'createApiToken',
    'validateApiToken',
    'listApiTokens',
    'deleteApiToken',
    'rotateApiToken',
    'revokeAllCredentials',
    'consumeRateLimit',
    'listCoachDismissals',
    'upsertCoachDismissals',
    'deleteCoachDismissals',
    'listIntegrationDataPermissions',
    'replaceIntegrationDataPermissions',
    'deleteIntegrationDataPermissions',
    'isIntegrationDataAccessEnabled',
    'createOuraOauthState',
    'consumeOuraOauthState',
    'getOuraConnection',
    'getOuraConnectionByProviderUserId',
    'upsertOuraConnection',
    'rotateOuraConnectionTokens',
    'updateOuraConnection',
    'listActiveOuraConnections',
    'upsertOuraDocument',
    'deleteOuraDocument',
    'reconcileOuraDocuments',
    'listOuraDocuments',
    'upsertOuraWebhookSubscription',
    'listOuraWebhookSubscriptions',
    'deleteOuraConnection',
    'exportUserData',
    'deleteUserAccount',
    'runDataRetentionCleanup',
    'receiveWebhookEvent',
    'claimWebhookEvents',
    'markWebhookEventProcessed',
    'markWebhookEventFailed',
    'retryWebhookEvent',
    'getWebhookOperationsSummary',
    'getPlanLimits',
    'getSubscription',
    'applyStripeBillingEvent',
    'listStripeSubscriptionsForReconciliation',
    'consumeDailyUsage',
    'getWeeklySummaryRows',
    'getCheckinEvidenceRows'
  ];

  for (const name of requiredExports) {
    assert.ok(db.includes(name), `db.js must export ${name}`);
  }
});

test('db.js creates users table', () => {
  const db = read('src/db.js');
  assert.ok(db.includes('CREATE TABLE IF NOT EXISTS users'));
  assert.ok(db.includes("provider TEXT NOT NULL DEFAULT 'google'"));
});

test('nutrition day completeness is explicit, timezone-aware, exportable, and deletable', () => {
  const db = read('src/db.js');
  const server = read('src/server.js');

  assert.ok(db.includes('CREATE TABLE IF NOT EXISTS nutrition_day_completeness'));
  assert.ok(db.includes("CHECK (state IN ('complete', 'partial'))"));
  assert.ok(db.includes('PRIMARY KEY (user_id, local_date)'));
  assert.ok(db.includes('timezone TEXT NOT NULL'));
  assert.ok(db.includes('idx_nutrition_day_completeness_user_date'));
  assert.ok(db.includes("recordSchemaMigration('2026-07-27_nutrition_day_completeness', pool)"));
  const { accountDeletionInventory, accountExportInventory } = require('../src/data-inventory');
  assert.ok(accountDeletionInventory().some((item) => item.table === 'nutrition_day_completeness'));
  assert.ok(accountExportInventory().some((item) => (
    item.table === 'nutrition_day_completeness' &&
    item.export.key === 'nutritionDayCompleteness'
  )));
  assert.ok(db.includes('(consumed_at AT TIME ZONE $3)::date'));
  assert.ok(server.includes("apiRouter.get('/day-completeness'"));
  assert.ok(server.includes("apiRouter.put('/day-completeness/:day'"));
  assert.ok(server.includes("logAudit(userId, 'update', 'nutrition_day_completeness'"));
});

test('nutrition analysis only joins entries from explicitly complete local days', () => {
  const db = read('src/db.js');
  const server = read('src/server.js');
  const analysisDb = db.slice(
    db.indexOf('async function getAnalysisSnapshot'),
    db.indexOf('async function saveAnalysisReport')
  );
  const analysisServer = server.slice(
    server.indexOf('function buildAnalysisMetrics'),
    server.indexOf('function validateItems')
  );

  assert.ok(analysisDb.includes("completeness.state = 'complete'"));
  assert.ok(analysisDb.includes('generate_series('));
  assert.ok(analysisDb.includes("COALESCE(completeness.state, 'unknown')"));
  assert.ok(analysisServer.includes('allMealDays.filter(isExplicitlyCompleteDay)'));
  assert.ok(analysisServer.includes('not enough complete days for a protein claim'));
  assert.ok(analysisServer.includes('partial and'));
  assert.ok(analysisServer.includes('unknown'));
});

test('db.js tracks admin-controlled account flags and login stats', () => {
  const db = read('src/db.js');
  assert.ok(db.includes('is_disabled BOOLEAN NOT NULL DEFAULT FALSE'));
  assert.ok(db.includes('sexual_activity_enabled BOOLEAN NOT NULL DEFAULT FALSE'));
  assert.ok(db.includes('setup_tutorial_reset_at TIMESTAMPTZ'));
  assert.ok(db.includes('ALTER TABLE users ADD COLUMN IF NOT EXISTS setup_tutorial_reset_at TIMESTAMPTZ'));
  assert.ok(db.includes('last_login_at TIMESTAMPTZ'));
  assert.ok(db.includes('login_count INTEGER NOT NULL DEFAULT 0'));
  assert.ok(db.includes('setupTutorialResetAt: dateToIso'));
  assert.ok(db.includes('idx_users_last_login'));
  assert.ok(db.includes('login_count = COALESCE(users.login_count, 0) + 1'));
});

test('db.js tracks auth provider identities for account linking', () => {
  const db = read('src/db.js');
  assert.ok(db.includes('CREATE TABLE IF NOT EXISTS user_identities'));
  assert.ok(db.includes('PRIMARY KEY (provider, provider_user_id)'));
  assert.ok(db.includes('idx_user_identities_user'));
});

test('upsertUser links providers by normalized email and identity', () => {
  const db = read('src/db.js');
  const upsertSection = db.slice(db.indexOf('async function upsertUser'));
  assert.ok(upsertSection.includes('lower(email) = $1'));
  assert.ok(upsertSection.includes('FROM user_identities'));
  assert.ok(upsertSection.includes('ON CONFLICT (provider, provider_user_id) DO UPDATE'));
  assert.ok(upsertSection.includes('RETURNING id, email, name, picture, provider'));
});

test('db.js can resolve linked provider ids for downstream sync', () => {
  const db = read('src/db.js');
  const section = db.slice(db.indexOf('async function getProviderUserId'));
  assert.ok(section.includes('SELECT provider_user_id'));
  assert.ok(section.includes('WHERE user_id = $1 AND provider = $2'));
});

test('db.js creates api_tokens table', () => {
  const db = read('src/db.js');
  assert.ok(db.includes('CREATE TABLE IF NOT EXISTS api_tokens'));
  assert.ok(db.includes('token_hash TEXT NOT NULL UNIQUE'));
});

test('saved quick-add meals preserve component rows', () => {
  const db = read('src/db.js');
  const server = read('src/server.js');

  assert.ok(db.includes('components JSONB'));
  assert.ok(db.includes('ALTER TABLE saved_items ADD COLUMN IF NOT EXISTS components JSONB'));
  assert.ok(db.includes('function normalizeSavedItemComponents'));
  assert.ok(db.includes('INSERT INTO saved_items (user_id, name, quantity, unit, calories, protein, carbs, fat, components, source, source_detail, fiber)'));
  assert.ok(db.includes('SELECT s.id, s.name, s.quantity, s.unit, s.calories, s.protein, s.carbs, s.fat, s.fiber, s.components,\n            s.source, s.source_detail AS "sourceDetail"'));
  assert.ok(db.includes('const mealGroup = components.length > 1 ? crypto.randomUUID() : null'));
  assert.ok(db.includes('meal_group,\n             meal_name,\n             meal_quantity,\n             meal_unit'));
  assert.ok(server.includes('function validateSavedItemComponents'));
  assert.ok(server.includes('normalized.components = validateSavedItemComponents(payload.components)'));
  assert.ok(server.includes('components can include at most 50 items.'));
});

test('db.js creates audit_log table', () => {
  const db = read('src/db.js');
  assert.ok(db.includes('CREATE TABLE IF NOT EXISTS audit_log'));
  assert.ok(db.includes("action TEXT NOT NULL"));
  assert.ok(db.includes("entity_type TEXT NOT NULL"));
});

test('client mutation idempotency ledger is per-user and stores no request payload', () => {
  const db = read('src/db.js');
  const server = read('src/server.js');
  const middleware = read('src/idempotency.js');

  assert.ok(db.includes('CREATE TABLE IF NOT EXISTS client_mutations'));
  assert.ok(db.includes('PRIMARY KEY (user_id, client_mutation_id)'));
  assert.ok(db.includes("CHECK (state IN ('processing', 'completed'))"));
  assert.equal(db.includes('request_body'), false);
  assert.ok(db.includes('async function claimClientMutation'));
  assert.ok(db.includes('async function completeClientMutation'));
  const { accountDeletionInventory } = require('../src/data-inventory');
  assert.ok(accountDeletionInventory().some((item) => item.table === 'client_mutations'));
  assert.ok(server.includes('createClientMutationMiddleware'));
  assert.ok(server.includes('runClientMutation'));
  assert.ok(middleware.includes("const CLIENT_MUTATION_HEADER = 'x-client-mutation-id'"));
  assert.ok(middleware.includes("result.disposition === 'processing'"));
  assert.ok(middleware.includes("result.disposition === 'replay'"));
  assert.ok(middleware.includes("result.disposition === 'conflict'"));
  assert.ok(middleware.includes("res.set('X-Idempotent-Replay', 'true')"));
});

test('direct Oura integration persists encrypted connections and normalized tombstoned documents', () => {
  const db = read('src/db.js');
  const server = read('src/server.js');
  const oura = read('src/oura.js');

  assert.ok(db.includes('CREATE TABLE IF NOT EXISTS oura_oauth_states'));
  assert.ok(db.includes('CREATE TABLE IF NOT EXISTS oura_connections'));
  assert.ok(db.includes('access_token_encrypted TEXT NOT NULL'));
  assert.ok(db.includes('refresh_token_encrypted TEXT NOT NULL'));
  assert.ok(db.includes('CREATE TABLE IF NOT EXISTS oura_documents'));
  assert.ok(db.includes('PRIMARY KEY (user_id, data_type, provider_document_id)'));
  assert.ok(db.includes('WHEN oura_documents.deleted_at IS NOT NULL AND NOT $7'));
  assert.ok(db.includes("recordSchemaMigration('2026-07-20_direct_oura_integration', pool)"));

  assert.ok(oura.includes("createCipheriv('aes-256-gcm'"));
  assert.ok(oura.includes("grant_type: 'refresh_token'"));
  assert.ok(oura.includes('rotateOuraConnectionTokens'));
  assert.ok(oura.includes('normalizeOuraDocument'));
  assert.equal(oura.includes('movement_30_sec:'), false);
  assert.equal(oura.includes('OURA_RETENTION_DAYS'), false);
  assert.equal(db.includes('purgeOuraDocumentsBefore'), false);
  assert.ok(oura.includes('deleteOuraConnection(userId, { deleteData: true })'));
  assert.ok(server.indexOf("app.post('/webhooks/oura', express.raw") < server.indexOf("app.use(express.json"));
  assert.ok(server.includes('buildOuraWebhookReceipt(payload'));
  assert.ok(server.includes('await receiveWebhookEvent(receipt)'));
  assert.equal(server.includes('ouraService.processWebhook(payload).catch'), false);
  assert.ok(server.includes("apiRouter.post('/oura/connect'"));
  assert.ok(server.includes("apiRouter.post('/oura/sync'"));
  assert.ok(server.includes("apiRouter.delete('/oura/connection'"));

  const analysisStart = db.indexOf('async function getAnalysisSnapshot');
  const analysisEnd = db.indexOf('async function saveAnalysisReport', analysisStart);
  const analysisSnapshot = db.slice(analysisStart, analysisEnd);
  assert.equal(analysisSnapshot.includes('oura_documents'), false);
  assert.equal(analysisSnapshot.includes('oura_connections'), false);
});

test('integration access is provider-neutral, exportable, default-denied, and enforced at provider reads', () => {
  const db = read('src/db.js');
  const server = read('src/server.js');
  const oura = read('src/oura.js');
  const access = read('src/integration-access.js');
  const { accountDeletionInventory, accountExportInventory } = require('../src/data-inventory');

  assert.ok(db.includes('CREATE TABLE IF NOT EXISTS integration_data_permissions'));
  assert.ok(db.includes('PRIMARY KEY (user_id, source, data_type)'));
  assert.ok(db.includes("recordSchemaMigration('2026-07-31_integration_data_access', pool)"));
  assert.ok(accountDeletionInventory().some((item) => item.table === 'integration_data_permissions'));
  assert.ok(accountExportInventory().some((item) => item.table === 'integration_data_permissions'));
  assert.ok(server.includes("apiRouter.get('/integrations/access'"));
  assert.ok(server.includes("apiRouter.put('/integrations/:source/access'"));
  assert.ok(server.includes('sourceId === SOURCE_IDS.OURA && current.available'));
  assert.ok(server.includes('healthKitImportIsDisabled'));
  assert.ok(server.includes("SOURCE_IDS.WORKOUT_PLANNER"));
  assert.ok(oura.includes("error.code = 'integration_access_required'"));
  assert.ok(oura.includes("reason: 'access_disabled'"));
  assert.ok(access.includes("HEALTHKIT: 'healthkit'"));
  assert.ok(access.includes("OURA: 'oura'"));
  assert.ok(access.includes("WORKOUT_PLANNER: 'workout_planner'"));
  assert.ok(access.includes('if (!selection) return false'));
});

test('all data tables have deleted_at column', () => {
  const db = read('src/db.js');
  const tablesWithSoftDelete = [
    'entries',
    'saved_items',
    'weight_entries',
    'workout_entries',
    'analysis_reports',
    'sexual_activity_entries',
    'sleep_entries',
    'health_daily_metrics'
  ];

  for (const table of tablesWithSoftDelete) {
    assert.ok(
      db.includes(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS deleted_at`),
      `${table} must have deleted_at migration`
    );
  }
});

test('delete operations use soft delete (UPDATE SET deleted_at)', () => {
  const db = read('src/db.js');

  // deleteEntry
  assert.ok(db.includes("UPDATE entries SET deleted_at = COALESCE(deleted_at, NOW()) WHERE id = $1 AND user_id = $2"));
  // deleteSavedItem
  assert.ok(db.includes("UPDATE saved_items SET deleted_at = NOW() WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL"));
  // deleteWeightEntry
  assert.ok(db.includes("UPDATE weight_entries SET deleted_at = NOW()"));
  // deleteWorkoutEntry
  assert.match(db, /UPDATE workout_entries SET deleted_at = NOW\(\), oura_ignored = .* WHERE id = \$1 AND user_id = \$2 AND deleted_at IS NULL/);
});

test('SELECT queries filter out soft-deleted rows', () => {
  const db = read('src/db.js');

  // listSavedItems
  assert.ok(db.includes('WHERE s.user_id = $1 AND s.deleted_at IS NULL\n     ORDER BY lower(s.name)'));
  // listWeightEntries
  assert.ok(db.includes('WHERE user_id = $1 AND deleted_at IS NULL\n       AND logged_at >='));
  // listWorkoutEntries
  const workoutSection = db.slice(db.indexOf('async function listWorkoutEntries'));
  assert.ok(workoutSection.includes('WHERE user_id = $1 AND deleted_at IS NULL'));
  assert.ok(workoutSection.includes('ORDER BY logged_at DESC, id DESC'));
});

test('workout entries track external sync source ids', () => {
  const db = read('src/db.js');
  assert.ok(db.includes("source TEXT NOT NULL DEFAULT 'manual'"));
  assert.ok(db.includes('external_id TEXT'));
  assert.ok(db.includes('idx_workout_entries_user_source_external'));
  assert.ok(db.includes('normalizeWorkoutSource'));
  assert.ok(db.includes('external_id AS "externalId"'));
});

test('synced workout tombstones prevent deleted workouts from being re-imported', () => {
  const db = read('src/db.js');
  const addWorkoutSection = db.slice(
    db.indexOf('async function addWorkoutEntry'),
    db.indexOf('async function updateWorkoutEntry')
  );
  const server = read('src/server.js');
  const syncWorkoutSection = server.slice(
    server.indexOf("apiRouter.post('/sync-workouts'"),
    server.indexOf("apiRouter.post('/entries/bulk'")
  );

  assert.ok(addWorkoutSection.includes('WHERE user_id = $1 AND source = $2 AND external_id = $3'));
  assert.equal(addWorkoutSection.includes('external_id = $3 AND deleted_at IS NULL'), false);
  assert.ok(addWorkoutSection.includes('ORDER BY deleted_at NULLS FIRST, id DESC'));
  assert.ok(syncWorkoutSection.includes('const result = await addWorkoutEntry'));
  assert.ok(syncWorkoutSection.includes('if (result.created !== false)'));
});

test('health metric entries track external sync source ids', () => {
  const db = read('src/db.js');
  assert.ok(db.includes('idx_weight_entries_user_source_external'));
  assert.ok(db.includes('idx_sleep_entries_user_source_external'));
  assert.ok(db.includes('idx_sexual_activity_entries_user_source_external'));
  assert.ok(db.includes('normalizeHealthEntrySource'));
  assert.ok(db.includes("source = normalizeHealthEntrySource(payload.source, 'Weight')"));
  assert.ok(db.includes("source = normalizeHealthEntrySource(payload.source, 'Sleep')"));
  assert.ok(db.includes("source = normalizeHealthEntrySource(payload.source, 'Sexual activity')"));
});

test('HealthKit sleep revisions reconcile without double counting', () => {
  const db = read('src/db.js');
  const wellnessSync = read('ios/DailyMacros/DailyMacros/HealthKitWellnessSync.swift');
  const addSleepSection = db.slice(
    db.indexOf('async function addSleepEntry'),
    db.indexOf('async function updateSleepEntry')
  );

  assert.ok(db.includes('async function deduplicateHealthKitSleepRevisions'));
  assert.ok(db.includes('2026-07-28_healthkit_sleep_revision_deduplication'));
  assert.ok(addSleepSection.includes("source === 'healthkit' && externalId"));
  assert.ok(addSleepSection.includes('pg_advisory_xact_lock'));
  assert.ok(addSleepSection.includes("source = 'healthkit'"));
  assert.ok(addSleepSection.includes('ABS(EXTRACT(EPOCH FROM (logged_at - $3::timestamptz))) <= 900'));
  assert.ok(addSleepSection.includes('deduplicatedCount: duplicateIds.length'));
  assert.match(addSleepSection, /source = 'healthkit'\s+AND deleted_at IS NULL/);

  assert.ok(wellnessSync.includes('return "sleep-v2-\\(thirtyMinuteBucket)"'));
  assert.ok(wellnessSync.includes('isSameSleepSession'));
  assert.ok(wellnessSync.includes('healthkitMetadata: session.evidence'));
  assert.ok(wellnessSync.includes('var currentSessionEnd: Date?'));
  assert.ok(wellnessSync.includes('"awakeSeconds": mergedDurationHours(awakeIntervals) * 3600'));
  assert.ok(wellnessSync.includes('Dictionary(grouping: samples, by: { $0.sourceRevision.source.bundleIdentifier })'));
  assert.equal(wellnessSync.includes('externalId = "sleep-\\(Int(start.timeIntervalSince1970))'), false);
});

test('sleep entries support optional quality ratings and notes', () => {
  const db = read('src/db.js');
  const server = read('src/server.js');

  assert.ok(db.includes('quality INTEGER CHECK (quality IS NULL OR (quality BETWEEN 1 AND 5))'));
  assert.ok(db.includes('notes TEXT'));
  assert.ok(db.includes('ALTER TABLE sleep_entries ADD COLUMN IF NOT EXISTS quality INTEGER'));
  assert.ok(db.includes('ALTER TABLE sleep_entries ADD COLUMN IF NOT EXISTS notes TEXT'));
  assert.ok(db.includes('sleep_entries_quality_range'));
  assert.ok(db.includes('function normalizeSleepQuality'));
  assert.ok(db.includes('function normalizeSleepNotes'));
  assert.ok(db.includes('Sleep quality must be a whole number between 1 and 5.'));
  assert.ok(db.includes('Sleep notes must be 1,000 characters or fewer.'));
  assert.ok(db.includes('INSERT INTO sleep_entries (user_id, duration_hours, wake_ups, quality, notes, logged_at, source, external_id)'));
  assert.ok(db.includes('quality = CASE WHEN $6 THEN $7::integer ELSE quality END'));
  assert.ok(db.includes('notes = CASE WHEN $8 THEN $9::text ELSE notes END'));
  assert.ok(db.includes('quality: row.quality == null ? null : Number(row.quality)'));
  assert.ok(db.includes('notes: row.notes || null'));
  const { accountExportInventory } = require('../src/data-inventory');
  const sleepExport = accountExportInventory().find((item) => item.table === 'sleep_entries');
  assert.ok(sleepExport.export.columns.includes('quality'));
  assert.ok(sleepExport.export.columns.includes('notes'));
  assert.ok(server.includes('avgSleepQuality'));
});

test('macro targets are versioned by effective date', () => {
  const db = read('src/db.js');
  const server = read('src/server.js');
  const script = read('public/script.js');

  assert.ok(db.includes('effective_date DATE NOT NULL DEFAULT DATE'));
  assert.ok(db.includes('PRIMARY KEY (user_id, macro, effective_date)'));
  assert.ok(db.includes('ON CONFLICT (user_id, macro, effective_date)'));
  assert.ok(db.includes('SELECT DISTINCT ON (macro)'));
  assert.ok(db.includes('getMacroTargetHistory'));
  assert.ok(server.includes('effectiveDate = req.body?.effectiveDate || req.body?.effective_date'));
  assert.ok(server.includes('targetHistory'));
  assert.ok(script.includes('effectiveDate: getLocalIsoDay()'));
  assert.ok(script.includes('setMacroTargetHistory'));
});

test('weight targets are versioned by effective date', () => {
  const db = read('src/db.js');
  const server = read('src/server.js');
  const script = read('public/script.js');

  assert.ok(db.includes('PRIMARY KEY (user_id, effective_date)'));
  assert.ok(db.includes('idx_weight_targets_user_effective'));
  assert.ok(db.includes('getWeightTargetHistory'));
  assert.ok(db.includes('ON CONFLICT (user_id, effective_date)'));
  assert.ok(db.includes('async function clearWeightTarget'));
  assert.ok(db.includes('SET target_weight = NULL'));
  assert.ok(db.includes('ALTER COLUMN target_weight DROP NOT NULL'));
  assert.ok(db.includes('row.targetWeight == null ? null : Number(row.targetWeight)'));
  assert.ok(server.includes('setWeightTarget(userIdFromReq(req), { ...(req.body || {}), tz: timezone })'));
  assert.ok(server.includes("apiRouter.delete('/weight-target'"));
  assert.ok(server.includes('clearWeightTarget(userIdFromReq(req), { ...(req.body || {}), tz: timezone })'));
  assert.ok(script.includes("targetKey: 'targetValue'"));
  assert.ok(script.includes('effectiveDate: getLocalIsoDay()'));
});

test('data inventory enumerates every database table and every account table participates in export and deletion', () => {
  const db = read('src/db.js');
  const {
    DATA_INVENTORY,
    accountDataInventory,
    accountDeletionInventory,
    accountExportInventory
  } = require('../src/data-inventory');
  const schemaTables = [...(db + read('src/waist.js') + read('src/checkins.js') + read('src/health-reconciliation.js') + read('src/health-metrics.js')).matchAll(/CREATE TABLE IF NOT EXISTS\s+([a-z_]+)/g)]
    .map((match) => match[1])
    .sort();
  const inventoryTables = DATA_INVENTORY.map((item) => item.table).sort();
  assert.deepEqual(inventoryTables, schemaTables);
  assert.deepEqual(
    accountDeletionInventory().map((item) => item.table).sort(),
    accountDataInventory().map((item) => item.table).sort()
  );
  assert.deepEqual(
    accountExportInventory().map((item) => item.table).sort(),
    accountDataInventory().map((item) => item.table).sort()
  );
  assert.ok(db.includes('for (const item of await presentInventoryItems(client, accountDeletionInventory()))'));
  // Only optional-feature tables may be skipped, and only while absent.
  assert.deepEqual(DATA_INVENTORY.filter((item) => item.optionalFeature).map((item) => item.table), ['health_daily_metrics']);
  assert.ok(db.includes('async function exportUserData'));
  assert.ok(db.includes('const inventory = accountExportInventory()'));
});

test('retention inventory sets and enforces explicit operational limits', () => {
  const db = read('src/db.js');
  const server = read('src/server.js');
  const { retentionInventory } = require('../src/data-inventory');
  const dayPolicies = Object.fromEntries(
    retentionInventory()
      .filter((item) => Number.isInteger(item.retention.days))
      .map((item) => [item.table, item.retention.days])
  );

  assert.deepEqual(dayPolicies, {
    audit_log: 365,
    daily_usage_counts: 90,
    client_diagnostics: 30
  });
  const webhookPolicy = retentionInventory()
    .find((item) => item.table === 'webhook_events')
    ?.retention;
  assert.deepEqual(webhookPolicy, {
    mode: 'deadline',
    column: 'purge_after',
    processedDays: 30,
    exhaustedDays: 90
  });
  assert.ok(db.includes('async function runDataRetentionCleanup'));
  assert.ok(db.includes("item.retention.mode === 'deadline'"));
  assert.ok(server.includes('scheduleDataRetentionCleanup'));
  assert.ok(server.includes('RETENTION_CLEANUP_INTERVAL_MS'));
  assert.ok(server.includes('retention: retentionCleanupState'));
});

test('daily AI usage counters are durable and keyed by user feature and date', () => {
  const db = read('src/db.js');
  assert.ok(db.includes('CREATE TABLE IF NOT EXISTS daily_usage_counts'));
  assert.ok(db.includes('PRIMARY KEY (user_id, feature, usage_date)'));
  assert.ok(db.includes('async function consumeDailyUsage'));
  assert.ok(db.includes('ON CONFLICT (user_id, feature, usage_date)'));
  assert.ok(db.includes('daily_usage_counts.count < $4'));
});

test('coach dismissals are durable and user scoped', () => {
  const db = read('src/db.js');
  assert.ok(db.includes('CREATE TABLE IF NOT EXISTS coach_dismissals'));
  assert.ok(db.includes("CHECK (dismissal_type IN ('today', 'pattern'))"));
  assert.ok(db.includes('PRIMARY KEY (user_id, dismissal_type, dismissal_key)'));
  assert.ok(db.includes('idx_coach_dismissals_user_updated'));
  assert.ok(db.includes('async function listCoachDismissals'));
  assert.ok(db.includes('async function upsertCoachDismissals'));
  assert.ok(db.includes('async function deleteCoachDismissals'));
  assert.ok(db.includes('ON CONFLICT (user_id, dismissal_type, dismissal_key)'));
});

test('feature foundation persistence schema is present', () => {
  const db = read('src/db.js');
  assert.ok(db.includes('CREATE TABLE IF NOT EXISTS schema_migrations'));
  assert.ok(db.includes("recordSchemaMigration('2026-06-11_feature_foundations', pool)"));
  assert.ok(db.includes("timezone TEXT NOT NULL DEFAULT 'America/New_York'"));
  assert.ok(db.includes('CREATE TABLE IF NOT EXISTS food_corrections'));
  assert.ok(db.includes('CREATE TABLE IF NOT EXISTS client_diagnostics'));
  assert.ok(db.includes('source TEXT NOT NULL DEFAULT \'manual\''));
  assert.ok(db.includes('needs_review BOOLEAN NOT NULL DEFAULT FALSE'));
  assert.ok(db.includes('correction_key TEXT'));
  assert.ok(db.includes('idx_client_diagnostics_user_created'));
});

test('getDashboard supports pagination via limit/offset', () => {
  const db = read('src/db.js');
  assert.ok(db.includes('LIMIT $2 OFFSET $3'), 'getDashboard entries query must use LIMIT/OFFSET');
  assert.ok(db.includes('pagination: { limit, offset, returned:'));
});

test('listWorkoutEntries supports pagination via limit/offset', () => {
  const db = read('src/db.js');
  // The workout list query should also paginate
  const workoutSection = db.slice(db.indexOf('async function listWorkoutEntries'));
  assert.ok(workoutSection.includes('LIMIT $2 OFFSET $3'));
  assert.ok(workoutSection.includes('pagination:'));
});

test('listWeightEntries supports optional pagination via limit/offset', () => {
  const db = read('src/db.js');
  const weightSection = db.slice(db.indexOf('async function listWeightEntries'));
  assert.ok(weightSection.includes('LIMIT $4 OFFSET $5'));
  assert.ok(weightSection.includes('pagination:'));
});

// ── server.js API infrastructure ──

test('server.js imports all new db functions', () => {
  const server = read('src/server.js');
  const requiredImports = [
    'upsertUser',
    'getUserAccountControls',
    'listAdminAccounts',
    'updateAdminAccountControls',
    'updateUserPreferences',
    'logAudit',
    'logClientDiagnostic',
    'listClientDiagnostics',
    'copyEntriesForLocalDay',
    'copyEntriesToLocalDay',
    'addStarterQuickAdds',
    'applyFoodCorrections',
    'createApiToken',
    'validateApiToken',
    'listApiTokens',
    'deleteApiToken',
    'rotateApiToken',
    'revokeAllCredentials',
    'consumeRateLimit',
    'exportUserData',
    'deleteUserAccount',
    'runDataRetentionCleanup',
    'consumeDailyUsage'
  ];
  for (const name of requiredImports) {
    assert.ok(server.includes(name), `server.js must import ${name}`);
  }
});

test('server.js uses API router pattern for versioning', () => {
  const server = read('src/server.js');
  assert.ok(server.includes("const apiRouter = express.Router()"));
  assert.ok(server.includes("app.use('/api/v1'"), 'Must mount apiRouter at /api/v1');
  assert.ok(server.includes("app.use('/api'"), 'Must mount apiRouter at /api for backward compat');
  assert.ok(server.includes('const BUILD_HASH_DIGITS = 7'));
  assert.ok(server.includes('function formatBuildIdentifier(build)'));
  assert.ok(server.includes('value.slice(0, BUILD_HASH_DIGITS)'));
  assert.ok(server.includes('const appBuild = formatBuildIdentifier('));
});

test('server.js includes Bearer token auth middleware', () => {
  const server = read('src/server.js');
  assert.ok(server.includes('async function bearerTokenAuth'));
  assert.ok(server.includes("startsWith('Bearer ')"));
  assert.ok(server.includes('validateApiToken'));
});

test('server.js checks bearer tokens even when a local dev user is preloaded', () => {
  const server = read('src/server.js');
  const start = server.indexOf('async function bearerTokenAuth');
  const end = server.indexOf('function requireAuth', start);
  assert.ok(start > -1 && end > start);
  const middleware = server.slice(start, end);
  assert.equal(middleware.includes('if (hasAuthenticatedUser(req))'), false);
  assert.ok(middleware.indexOf("req.get('authorization')") < middleware.indexOf('validateApiToken(token)'));
  assert.ok(middleware.includes("req.authMode = 'bearer'"));
});

test('weekly summary route is isolated from session and api_token auth', () => {
  const server = read('src/server.js');
  const route = server.indexOf("app.get('/api/weekly-summary'");
  assert.ok(route > -1, 'weekly summary route must be registered on app');
  assert.ok(route < server.indexOf('app.use(\n  session({'), 'must run before session middleware');
  assert.ok(route < server.indexOf('app.use(passport.initialize())'));
  assert.ok(route < server.indexOf("app.use('/api/v1', bearerTokenAuth"), 'must run before the /api mounts');
  assert.ok(route < server.indexOf("app.use('/api', bearerTokenAuth"));
  assert.ok(server.includes("app.use(['/api/v1', '/api'], (req, res) => {\n  return sendError(req, res, 404, 'API route not found.');"));

  const summary = read('src/weekly-summary.js');
  assert.ok(summary.includes('crypto.timingSafeEqual'));
  for (const forbidden of ['validateApiToken', 'req.session', 'req.user', 'logAudit', 'oura']) {
    assert.equal(summary.includes(forbidden), false, `weekly-summary.js must not use ${forbidden}`);
  }
  // The token is read only by the weekly summary module.
  assert.ok(summary.includes('env.WEEKLY_SUMMARY_TOKEN_SHA256'));
  for (const file of ['src/server.js', 'src/db.js', 'src/oura.js']) {
    assert.doesNotMatch(read(file), /env\.WEEKLY_SUMMARY_/, `${file} must not read the summary token`);
  }
});

test('weekly summary rows come from one read-only snapshot without Oura data', () => {
  const db = read('src/db.js');
  const start = db.indexOf('async function getWeeklySummaryRows');
  const end = db.indexOf('module.exports', start);
  assert.ok(start > -1 && end > start);
  const section = db.slice(start, end);
  assert.ok(section.includes("BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY"));
  assert.doesNotMatch(section, /\b(INSERT|UPDATE|DELETE|UPSERT|last_used_at)\b/);
  assert.doesNotMatch(section, /oura_documents/, 'Oura data must stay out of this AI-bound payload');
  assert.ok(section.includes('deleted_at IS NULL'));
  // Sleep comes only from Apple Health / manual rows, never Oura-linked ones.
  assert.ok(section.includes("source IN ('healthkit', 'manual') AND oura_document_id IS NULL"));
  // Apple Health daily metrics: live HealthKit rows only, and tolerated as absent.
  assert.match(section, /FROM health_daily_metrics\s+WHERE user_id = \$1 AND deleted_at IS NULL AND source = 'healthkit'/);
  assert.ok(section.includes("to_regclass('public.health_daily_metrics')"));
  assert.doesNotMatch(read('src/health-metrics.js'), /oura_documents/);
});

test('checkin evidence route shares the weekly summary auth and stays isolated', () => {
  const server = read('src/server.js');
  const route = server.indexOf("app.get('/api/checkin-evidence'");
  assert.ok(route > -1, 'checkin evidence route must be registered on app');
  assert.ok(route < server.indexOf('app.use(\n  session({'), 'must run before session middleware');
  assert.ok(route < server.indexOf('app.use(passport.initialize())'));
  assert.ok(route < server.indexOf("app.use('/api/v1', bearerTokenAuth"), 'must run before the /api mounts');
  assert.ok(route < server.indexOf("app.use('/api', bearerTokenAuth"));

  const evidence = read('src/checkin-evidence.js');
  assert.ok(evidence.includes('createWeeklySummaryAuth'), 'must reuse the weekly summary token guards');
  for (const forbidden of ['validateApiToken', 'req.session', 'req.user', 'logAudit', 'process.env.WEEKLY_SUMMARY', 'env.WEEKLY_SUMMARY', 'object_key']) {
    assert.equal(evidence.includes(forbidden), false, `checkin-evidence.js must not use ${forbidden}`);
  }
});

test('checkin evidence rows come from one bounded read-only snapshot without Oura data', () => {
  const db = read('src/db.js');
  const start = db.indexOf('const CHECKIN_EVIDENCE_ROW_LIMIT');
  const end = db.indexOf('async function getWeeklySummaryRows', start);
  assert.ok(start > -1 && end > start);
  const section = db.slice(start, end);
  assert.ok(section.includes('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY'));
  assert.doesNotMatch(section, /\b(INSERT|UPDATE|DELETE|UPSERT|last_used_at)\b/);
  assert.doesNotMatch(section, /oura_documents|object_key|healthkit_metadata/);
  assert.ok(section.includes('CHECKIN_EVIDENCE_ROW_LIMIT = 5000'));
  assert.ok(section.includes('rows[key].length > CHECKIN_EVIDENCE_ROW_LIMIT'));
  // Sleep: exactly the weekly summary rule. Food and weights keep the provenance
  // backstop; sleep has no external_id text filter, because HealthKit external ids
  // carry the writing app's bundle id and Oura-app HealthKit nights are allowed.
  assert.ok(section.includes("source IN ('healthkit', 'manual') AND oura_document_id IS NULL"));
  assert.ok(section.includes("COALESCE(source, '') NOT ILIKE '%oura%' AND COALESCE(source_detail, '') NOT ILIKE '%oura%'"));
  assert.equal((section.match(/COALESCE\(external_id, ''\) NOT ILIKE '%oura%'/g) || []).length, 1);
  for (const table of ['entries', 'weight_entries', 'waist_entries', 'sleep_entries']) {
    assert.match(section, new RegExp(`FROM ${table}\\s+WHERE user_id = \\$1 AND deleted_at IS NULL`), table);
  }
  assert.match(section, /WHERE p\.user_id = \$1 AND p\.ready/);
});

test('server.js has per-user rate limiting', () => {
  const server = read('src/server.js');
  const db = read('src/db.js');
  assert.ok(server.includes("req.user && req.user.id ? `user:${req.user.id}` : `ip:${req.ip}`"));
  assert.ok(server.includes("createHash('sha256')"));
  assert.ok(server.includes('await consumeRateLimit(bucketKey, windowMs)'));
  assert.ok(db.includes('CREATE TABLE IF NOT EXISTS rate_limit_counters'));
  assert.ok(db.includes('ON CONFLICT (bucket_key) DO UPDATE'));
  assert.ok(db.includes('DELETE FROM rate_limit_counters WHERE expires_at <= NOW()'));
});

test('server.js emits request IDs and includes them on API errors', () => {
  const server = read('src/server.js');
  assert.ok(server.includes('X-Request-Id'));
  assert.ok(server.includes('req.requestId'));
  assert.ok(server.includes('body.requestId = req.requestId'));
  assert.ok(server.includes("event: 'http_request'") || server.includes("'http_request'"));
});

test('server.js disables Express fingerprinting and hardens state-changing origins', () => {
  const server = read('src/server.js');
  assert.ok(server.includes("app.disable('x-powered-by')"));
  assert.ok(server.includes('function enforceStateChangingSource'));
  assert.ok(server.includes("['POST', 'PUT', 'PATCH', 'DELETE']"));
  assert.ok(server.includes("req.authMode === 'bearer'"));
  assert.ok(server.includes("'Forbidden request origin.'"));
});

test('server.js keeps CSP image sources on data URLs, not blobs', () => {
  const server = read('src/server.js');
  const cspLine = server.split('\n').find((line) => line.includes('Content-Security-Policy')) || '';
  assert.ok(cspLine.includes("img-src 'self' data: https:"));
  assert.equal(cspLine.includes('img-src') && cspLine.includes('blob:'), false);
});

test('server.js validates OAuth state for web auth flows', () => {
  const server = read('src/server.js');
  assert.ok(server.includes("passport.authenticate('google', { scope: ['profile', 'email'], state: true })"));
  assert.ok(server.includes('req.session.appleAuthState = state'));
  assert.ok(server.includes("req.body?.state"));
  assert.ok(server.includes('delete req.session.appleAuthState'));
});

test('production session cookie supports Apple form_post callbacks', () => {
  const server = read('src/server.js');
  const sessionSection = server.slice(server.indexOf('app.use(\n  session({'), server.indexOf('app.use(passport.initialize())'));

  assert.ok(sessionSection.includes('store: webSessionStore'));
  assert.ok(sessionSection.includes("sameSite: isProduction ? 'none' : 'lax'"));
  assert.ok(sessionSection.includes('secure: isProduction'));
  assert.ok(server.includes("responseMode: 'form_post'"));
});

test('web sessions persist in PostgreSQL without exposing session credentials', () => {
  const db = read('src/db.js');
  const server = read('src/server.js');
  const store = read('src/postgres-session-store.js');

  assert.ok(db.includes('CREATE TABLE IF NOT EXISTS web_sessions'));
  assert.ok(db.includes('public_id UUID NOT NULL UNIQUE'));
  assert.ok(db.includes('session_data JSONB NOT NULL'));
  assert.ok(db.includes('expires_at > NOW()'));
  assert.ok(server.includes('new PostgresSessionStore'));
  assert.ok(server.includes('passport.serializeUser((user, done) => done(null, String(user.id)))'));
  assert.ok(server.includes('getUserAccountControls(String(userId'));
  assert.ok(store.includes('crypto.randomUUID()'));
  assert.equal(db.includes('SELECT sid AS'), false);
});

test('credential inventory and revoke-all cover web and mobile sessions', () => {
  const db = read('src/db.js');
  const server = read('src/server.js');

  assert.ok(server.includes("apiRouter.get('/auth/sessions'"));
  assert.ok(server.includes("apiRouter.delete('/auth/sessions/:id'"));
  assert.ok(server.includes("apiRouter.post('/auth/token/rotate'"));
  assert.ok(server.includes('await revokeAllCredentials(userId)'));
  assert.ok(db.includes('async function revokeAllCredentials'));
  assert.ok(db.includes("DELETE FROM web_sessions WHERE user_id = $1"));
  assert.ok(db.includes("DELETE FROM api_tokens WHERE user_id = $1"));
  assert.ok(db.includes('async function rotateApiToken'));
  assert.ok(db.includes('MOBILE_TOKEN_TTL_DAYS'));
  assert.ok(db.includes('MOBILE_TOKEN_ROTATE_WITHIN_DAYS'));
});

test('auth diagnostics and inventory omit credential values', () => {
  const server = read('src/server.js');
  const store = read('src/postgres-session-store.js');
  const inventorySection = server.slice(
    server.indexOf("apiRouter.get('/auth/sessions'"),
    server.indexOf("apiRouter.get('/auth/tokens'")
  );

  assert.equal(inventorySection.includes('token_hash'), false);
  assert.equal(inventorySection.includes('sessionId:'), false);
  assert.equal(inventorySection.includes('req.sessionID,'), false);
  assert.equal(store.includes('console.'), false);
});

test('server.js enforces durable daily usage limits for AI endpoints', () => {
  const server = read('src/server.js');
  assert.ok(server.includes('async function enforceDailyUsage'));
  assert.ok(server.includes('AI_DAILY_MEAL_PARSE_LIMIT'));
  assert.ok(server.includes('AI_DAILY_WORKOUT_PARSE_LIMIT'));
  assert.ok(server.includes('AI_DAILY_PHOTO_PARSE_LIMIT'));
  assert.ok(server.includes('AI_DAILY_ANALYSIS_LIMIT'));
  assert.ok(server.includes("consumeDailyUsage(userId, feature, maxDaily)"));
});

test('server.js bounds parse payloads before invoking AI parsers', () => {
  const server = read('src/server.js');
  const parser = read('src/parser.js');

  assert.ok(server.includes("normalizeString(body.text, 'text', { maxLength: 4000"));
  assert.ok(server.includes('A meal can include at most 50 items.'));
  assert.ok(server.includes('Image is too large. Please use an image under 6MB.'));
  assert.ok(server.includes('MAX_MEAL_PARSE_IMAGES'));
  assert.ok(server.includes('rawMealImageDataUrlsFromBody'));
  assert.ok(server.includes('imageDataUrls'));
  assert.ok(parser.includes('normalizedImageDataUrls'));
  assert.ok(parser.includes('imageBlockFromDataUrl(dataUrl)'));
});

test('server.js upserts user on OAuth callback', () => {
  const server = read('src/server.js');
  assert.ok(server.includes('await upsertUser(req.user)'));
});

test('server.js supports native iOS Google sign-in code exchange', () => {
  const server = read('src/server.js');
  assert.ok(server.includes("process.env.GOOGLE_IOS_CLIENT_ID"));
  assert.ok(server.includes('defaultGoogleIOSClientId'));
  assert.ok(server.includes("app.post('/auth/google/mobile'"));
  assert.ok(server.includes("'https://oauth2.googleapis.com/token'"));
  assert.ok(server.includes('https://oauth2.googleapis.com/tokeninfo?id_token='));
  assert.ok(server.includes('code_verifier'));
  assert.ok(server.includes('tokenInfo.aud !== googleIOSClientId'));
  assert.ok(server.includes('providerUserId: tokenInfo.sub'));
  assert.ok(server.includes("createApiToken(persistedUser.id, 'DailyMacros iOS'"));
});

test('server.js supports native iOS Apple sign-in without web Apple secrets', () => {
  const server = read('src/server.js');
  assert.ok(server.includes("const defaultAppleBundleId = 'com.dailymacros.app'"));
  assert.ok(server.includes('process.env.APPLE_BUNDLE_ID || defaultAppleBundleId'));
  assert.ok(server.includes("app.post('/auth/apple/mobile'"));
  assert.ok(server.includes('const validAudiences = [appleClientId, appleBundleId].filter(Boolean)'));
  assert.ok(server.includes('providerUserId: payload.sub'));
  assert.ok(server.includes('email: verifiedTokenEmail(payload)'));
  assert.ok(server.includes("createApiToken(persistedUser.id, 'DailyMacros iOS'"));
});

test('server.js lets local iOS debug builds use the dev user without web auth bypass', () => {
  const server = read('src/server.js');
  assert.ok(server.includes('const localDevUser = !isProduction'));
  assert.ok(server.includes('const localAuthBypassUser = localAuthBypassEnabled ? localDevUser : null'));
  assert.ok(server.includes('if (!localAuthBypassUser || (req.user && req.user.id))'));
  assert.ok(server.includes('controls = await upsertUser(localAuthBypassUser)'));
  assert.ok(server.includes('localAuthBypassUser && userId === String(localAuthBypassUser.id).toLowerCase()'));
  assert.ok(server.includes("app.post('/auth/dev/mobile'"));
  assert.ok(server.includes("createApiToken(persistedUser.id, 'DailyMacros iOS Dev'"));
});

test('server.js allows linked Google accounts to sync workouts', () => {
  const server = read('src/server.js');
  assert.ok(server.includes('function userHasProvider'));
  assert.ok(server.includes("userHasProvider(req.user, 'google')"));
  assert.ok(server.includes("await getProviderUserId(userId, 'google')"));
  assert.ok(server.includes("'X-Internal-User-Id': workoutPlannerUserId"));
});

test('server.js has GDPR endpoints', () => {
  const server = read('src/server.js');
  assert.ok(server.includes("apiRouter.get('/account/export'"));
  assert.ok(server.includes("apiRouter.delete('/account'"));
  assert.ok(server.includes('exportUserData'));
  assert.ok(server.includes('deleteUserAccount'));
});

test('server.js exposes synced coach dismissal endpoints', () => {
  const server = read('src/server.js');
  assert.ok(server.includes("apiRouter.get('/coach/dismissals'"));
  assert.ok(server.includes("apiRouter.put('/coach/dismissals'"));
  assert.ok(server.includes("apiRouter.delete('/coach/dismissals'"));
  assert.ok(server.includes('normalizeCoachDismissalPayload'));
  assert.ok(server.includes('listCoachDismissals(userIdFromReq(req))'));
  assert.ok(server.includes('upsertCoachDismissals(userId, dismissals)'));
  assert.ok(server.includes('deleteCoachDismissals(userId)'));
  assert.ok(server.includes("logAudit(userId, 'sync', 'coach_dismissals'"));
});

test('server.js exposes protected admin account controls', () => {
  const server = read('src/server.js');
  assert.ok(server.includes('ADMIN_EMAILS'));
  assert.ok(server.includes('ADMIN_USER_IDS'));
  assert.ok(server.includes('function requireAdmin'));
  assert.ok(server.includes("apiRouter.get('/admin/accounts'"));
  assert.ok(server.includes("apiRouter.patch('/admin/accounts/:userId'"));
  assert.ok(server.includes("res.set('Cache-Control', 'no-store, no-cache"));
  assert.ok(server.includes("delete req.headers['if-none-match']"));
  assert.ok(server.includes('listAdminAccounts({ search, limit, offset })'));
  assert.ok(server.includes('updateAdminAccountControls(targetUserId, controls)'));
  assert.ok(server.includes('resetSetupTutorial must be true'));
  assert.ok(server.includes('controls.resetSetupTutorial = true'));
  assert.ok(server.includes("app.get(['/admin', '/admin.html'], requireAdmin"));
});

test('server.js blocks disabled accounts and gates sexual activity endpoints', () => {
  const server = read('src/server.js');
  assert.ok(server.includes('function enforceActiveAccount'));
  assert.ok(server.includes('This account has been disabled.'));
  assert.ok(server.includes('function requireSexualActivityAccess'));
  assert.ok(server.includes("apiRouter.use('/sexual-activity', requireSexualActivityAccess)"));
  assert.ok(server.includes('features: {\n      sexualActivity: Boolean(user.sexualActivityEnabled)'));
  assert.ok(server.includes('setupTutorialResetAt: user.setupTutorialResetAt || null'));
  assert.ok(server.includes("app.use('/api/v1', bearerTokenAuth, requireAuth, enforceActiveAccount"));
});

test('server.js has API token endpoints', () => {
  const server = read('src/server.js');
  assert.ok(server.includes("apiRouter.get('/auth/tokens'"));
  assert.ok(server.includes("apiRouter.post('/auth/tokens'"));
  assert.ok(server.includes("apiRouter.delete('/auth/tokens'"));
  assert.ok(server.includes("apiRouter.delete('/auth/tokens/:id'"));
});

test('server.js applies bearerTokenAuth before requireAuth on API routes', () => {
  const server = read('src/server.js');
  // Bearer token should be checked before requireAuth
  const v1Mount = server.indexOf("app.use('/api/v1'");
  const mountLine = server.slice(v1Mount, server.indexOf('\n', v1Mount));
  assert.ok(mountLine.includes('bearerTokenAuth'));
  assert.ok(mountLine.includes('requireAuth'));
  assert.ok(mountLine.indexOf('bearerTokenAuth') < mountLine.indexOf('requireAuth'));
});

test('server.js serves login brand assets before the frontend auth guard', () => {
  const server = read('src/server.js');
  const brandAssetRoute = server.indexOf("app.get(['/favicon.svg', '/logo-mark.svg']");
  const authGuard = server.indexOf('app.use(requireAuth, enforceActiveAccount)');
  const protectedStaticMount = server.indexOf("app.use(express.static(path.join(process.cwd(), 'public'))");

  assert.ok(brandAssetRoute > -1, 'Brand asset route must exist');
  assert.ok(authGuard > -1, 'Frontend auth guard must exist');
  assert.ok(protectedStaticMount > -1, 'Protected static mount must exist');
  assert.ok(brandAssetRoute < authGuard, 'Login brand assets must be public');
  assert.ok(authGuard < protectedStaticMount, 'General static files should stay behind auth');
  assert.ok(server.includes('publicBrandAssetPaths.get(req.path)'));
});

test('server.js audit logs on mutating operations', () => {
  const server = read('src/server.js');
  // Check that key mutating endpoints call logAudit
  assert.ok(server.includes("logAudit(userId, 'create', 'entries'"));
  assert.ok(server.includes("logAudit(userId, 'update', 'entry'"));
  assert.ok(server.includes("logAudit(userId, 'delete', 'entry'"));
  assert.ok(server.includes("logAudit(userId, 'delete', 'account'"));
  assert.ok(server.includes("logAudit(userId, 'export', 'account'"));
});

test('server.js passes pagination params to dashboard', () => {
  const server = read('src/server.js');
  const dashboardSection = server.slice(server.indexOf("apiRouter.get('/dashboard'"));
  assert.ok(dashboardSection.includes('req.query.limit'));
  assert.ok(dashboardSection.includes('req.query.offset'));
});

test('server.js passes pagination params to workouts', () => {
  const server = read('src/server.js');
  const workoutsSection = server.slice(server.indexOf("apiRouter.get('/workouts'"));
  assert.ok(workoutsSection.includes('req.query.limit'));
  assert.ok(workoutsSection.includes('req.query.offset'));
});

test('server.js passes pagination params to weights', () => {
  const server = read('src/server.js');
  const weightsSection = server.slice(server.indexOf("apiRouter.get('/weights'"));
  assert.ok(weightsSection.includes('req.query.limit'));
  assert.ok(weightsSection.includes('req.query.offset'));
});

test('API token creation uses crypto.randomBytes for secure tokens', () => {
  const db = read('src/db.js');
  assert.ok(db.includes("crypto.randomBytes(32).toString('hex')"));
  assert.ok(db.includes("crypto.createHash('sha256')"));
});

test('API token validation joins users table', () => {
  const db = read('src/db.js');
  assert.ok(db.includes('JOIN users u ON u.id = t.user_id'));
  assert.ok(db.includes("t.expires_at IS NULL OR t.expires_at > NOW()"));
});

test('logAudit does not throw on failure', () => {
  const db = read('src/db.js');
  const auditSection = db.slice(db.indexOf('async function logAudit'), db.indexOf('async function logAudit') + 500);
  assert.ok(auditSection.includes('try {'));
  assert.ok(auditSection.includes('catch (_error)'));
  assert.ok(auditSection.includes('// Audit logging should never break'));
});

test('indexes exist for new tables', () => {
  const db = read('src/db.js');
  assert.ok(db.includes('idx_api_tokens_hash'));
  assert.ok(db.includes('idx_api_tokens_user'));
  assert.ok(db.includes('idx_audit_log_user'));
});

// ── Stripe billing infrastructure ──

test('db.js creates subscriptions and billing_events tables', () => {
  const db = read('src/db.js');
  assert.ok(db.includes('CREATE TABLE IF NOT EXISTS subscriptions'));
  assert.ok(db.includes('stripe_customer_id TEXT UNIQUE'));
  assert.ok(db.includes('stripe_subscription_id TEXT UNIQUE'));
  assert.ok(db.includes("plan TEXT NOT NULL DEFAULT 'free'"));
  assert.ok(db.includes('CREATE TABLE IF NOT EXISTS billing_events'));
  assert.ok(db.includes('stripe_event_id TEXT UNIQUE'));
  assert.ok(db.includes('applied_at TIMESTAMPTZ'));
});

test('durable provider event inbox records leases, retries, and bounded retention', () => {
  const db = read('src/db.js');
  const worker = read('src/webhook-inbox.js');
  const server = read('src/server.js');
  assert.ok(db.includes('CREATE TABLE IF NOT EXISTS webhook_events'));
  assert.ok(db.includes("CHECK (status IN ('received', 'processing', 'processed', 'failed'))"));
  assert.ok(db.includes('FOR UPDATE SKIP LOCKED'));
  assert.ok(db.includes('lease_expires_at'));
  assert.ok(db.includes("NOW() + INTERVAL '30 days'"));
  assert.ok(db.includes("NOW() + INTERVAL '90 days'"));
  assert.ok(worker.includes('retryDelayMs'));
  assert.ok(worker.includes('registeredProviders'));
  assert.ok(server.includes("apiRouter.get('/admin/webhooks'"));
  assert.ok(server.includes("apiRouter.post('/admin/webhooks/:eventId/retry'"));
  assert.ok(server.includes('WEBHOOK_SHUTDOWN_TIMEOUT_MS'));
  assert.ok(server.includes('await webhookWorker.stop({'));
});

test('db.js exports subscription functions', () => {
  const db = read('src/db.js');
  const requiredExports = ['getPlanLimits', 'getSubscription', 'upsertSubscription', 'getSubscriptionByStripeCustomerId', 'saveBillingEvent'];
  for (const name of requiredExports) {
    assert.ok(db.includes(name), `db.js must export ${name}`);
  }
});

test('db.js defines plan limits for free and pro tiers', () => {
  const db = read('src/db.js');
  assert.ok(db.includes('free: {'));
  assert.ok(db.includes('mealParsesPerDay'));
  assert.ok(db.includes('workoutParsesPerDay'));
  assert.ok(db.includes('photoParsesPerDay'));
  assert.ok(db.includes('analysisPerDay'));
  assert.ok(db.includes('pro: {'));
});

test('db.js deleteUserAccount also cleans up billing data', () => {
  const { accountDeletionInventory } = require('../src/data-inventory');
  const tables = new Set(accountDeletionInventory().map((item) => item.table));
  assert.ok(tables.has('billing_events'));
  assert.ok(tables.has('subscriptions'));
});

test('server.js imports Stripe and subscription functions', () => {
  const server = read('src/server.js');
  assert.ok(server.includes("require('stripe')"));
  assert.ok(server.includes('getPlanLimits'));
  assert.ok(server.includes('getSubscription'));
  assert.ok(server.includes('upsertSubscription'));
  assert.ok(server.includes('applyStripeBillingEvent'));
  assert.ok(server.includes('receiveWebhookEvent'));
});

test('server.js has Stripe webhook endpoint before express.json()', () => {
  const server = read('src/server.js');
  const webhookPos = server.indexOf("'/api/v1/webhooks/stripe'");
  const jsonPos = server.indexOf('app.use(express.json({ limit:');
  assert.ok(webhookPos > 0, 'Webhook endpoint must exist');
  assert.ok(jsonPos > 0, 'JSON parser middleware must exist');
  assert.ok(webhookPos < jsonPos, 'Webhook must be registered before express.json()');
  assert.ok(server.includes("express.raw({ type: 'application/json', limit: '1mb' })"), 'Webhook must use raw body parser');
  assert.ok(server.includes('stripe.webhooks.constructEvent'), 'Webhook must verify signature');
  assert.ok(server.includes('await receiveWebhookEvent(receipt)'));
});

test('server.js handles key Stripe webhook events', () => {
  const stripeWebhooks = read('src/stripe-webhooks.js');
  assert.ok(stripeWebhooks.includes("'checkout.session.completed'"));
  assert.ok(stripeWebhooks.includes("'customer.subscription.updated'"));
  assert.ok(stripeWebhooks.includes("'customer.subscription.deleted'"));
  assert.ok(stripeWebhooks.includes("'invoice.payment_failed'"));
  assert.ok(stripeWebhooks.includes('fetchCurrentSubscription'));
  assert.ok(stripeWebhooks.includes('subscriptionMetadataUserId'));
});

test('server.js preserves existing billing access without opening new checkout', () => {
  const server = read('src/server.js');
  assert.ok(server.includes("apiRouter.get('/subscription'"));
  assert.ok(server.includes("apiRouter.post('/subscription/portal'"));
  assert.ok(!server.includes("apiRouter.post('/subscription/checkout'"));
});

test('server.js has durable plan-based feature gating infrastructure', () => {
  const server = read('src/server.js');
  assert.ok(server.includes('async function enforceDailyUsage'));
  assert.ok(server.includes('consumeDailyUsage(userId, feature, maxDaily)'));
});

test('subscription indexes exist', () => {
  const db = read('src/db.js');
  assert.ok(db.includes('idx_subscriptions_stripe_customer'));
  assert.ok(db.includes('idx_subscriptions_stripe_sub'));
  assert.ok(db.includes('idx_billing_events_stripe'));
});

// ── Release infrastructure ──

test('server release uses the pinned shared engine and does not run the production smoke script', () => {
  const release = read('.github/workflows/release.yml');
  const manifest = JSON.parse(read('.github/release/server.json'));
  const script = read('scripts/production-smoke.sh');
  assert.ok(release.includes('jimgreco/release-tools/.github/workflows/server-release.yml@'));
  assert.equal(release.includes('ssh-keyscan'), false);
  assert.equal(release.includes('rsync'), false);
  assert.equal(release.includes('docker system prune'), false);
  assert.equal(release.includes('scripts/production-smoke.sh'), false, 'release-tools runs the public post-release check');
  assert.equal(manifest.image, 'ghcr.io/jimgreco/macro_tracker');
  assert.deepEqual(Object.keys(manifest.services), ['macros']);
  assert.deepEqual(manifest.services.macros.metadata_env, { APP_BUILD: '{sha7}' });
  assert.ok(manifest.services.macros.health.join(' ').includes("version.appBuild === '{sha7}'"));
  assert.equal(manifest.refuse_backwards, true, 'host-side image tags guard against rolling backwards');
  assert.equal(manifest.public, undefined, 'no public post-release check; health verifies the exact build on the host');
  assert.equal(manifest.backup, undefined, 'nightly backup timer and DLM snapshots cover the database, not a pre-release dump');
  assert.equal(manifest.migrate, undefined, 'production migrations stay a separate owner-run command');
  assert.ok(script.includes('SMOKE_CURL_RETRIES'));
  assert.ok(script.includes('--retry "$SMOKE_CURL_RETRIES"'));
});

test('production smoke script runs public and authenticated checks', () => {
  const script = read('scripts/production-smoke.sh');

  assert.ok(script.includes('$BASE_URL/healthz'));
  assert.ok(script.includes('$BASE_URL/version'));
  assert.ok(script.includes('$BASE_URL/api/me'));
  assert.ok(script.includes('$BASE_URL/api/dashboard?limit=5'));
  assert.ok(script.includes('$BASE_URL/api/account/export'));
  assert.ok(script.includes('$BASE_URL/api/parse-workout'));
  assert.ok(script.includes('Checking authenticated write journeys'));
  assert.ok(script.includes('$BASE_URL/api/entries/bulk'));
  assert.ok(script.includes('$BASE_URL/api/saved-items'));
  assert.ok(script.includes('$BASE_URL/api/quick-add'));
  assert.ok(script.includes('$BASE_URL/api/weights'));
  assert.ok(script.includes('$BASE_URL/api/sleep'));
  assert.ok(script.includes('$BASE_URL/api/sexual-activity'));
  assert.ok(script.includes('trap cleanup_created_records EXIT'));
  assert.ok(script.includes('dashboard_entry_id'));
});

test('public privacy policy and support are served before frontend auth guard', () => {
  const server = read('src/server.js');
  const privacyHtml = read('public/privacy.html');
  const policy = read('docs/privacy-policy.md');
  const appStoreNotes = read('docs/app-store-privacy.md');
  const { DISCLOSURE_GROUPS } = require('../src/data-inventory');
  const disclosureCopy = [privacyHtml, policy, appStoreNotes].join('\n');

  assert.ok(server.includes("fs.readFileSync(path.join(process.cwd(), 'public', 'privacy.html')"));
  assert.ok(server.includes("app.get(['/privacy', '/privacy.html']"));
  assert.ok(server.indexOf("app.get(['/privacy', '/privacy.html']") < server.indexOf('app.use(requireAuth, enforceActiveAccount);'));
  assert.ok(server.indexOf("app.get(['/support', '/support.html']") < server.indexOf('app.use(requireAuth, enforceActiveAccount);'));
  assert.ok(privacyHtml.includes('DailyMacros Privacy Policy'));
  assert.ok(privacyHtml.includes('Anthropic'));
  assert.ok(privacyHtml.includes('HealthKit'));
  assert.ok(privacyHtml.includes('does not use third-party advertising or cross-app tracking'));
  assert.ok(policy.includes('DailyMacros Privacy Policy'));
  assert.ok(appStoreNotes.includes('Privacy Policy URL'));
  assert.ok(appStoreNotes.includes('Tracking: No.'));
  assert.ok(appStoreNotes.includes('HealthKit permissions are optional'));
  for (const disclosure of Object.values(DISCLOSURE_GROUPS)) {
    assert.ok(disclosureCopy.includes(disclosure), `privacy disclosures must cover ${disclosure}`);
  }
  assert.ok(disclosureCopy.includes('retained for 30 days'));
  assert.ok(disclosureCopy.includes('usage counters for 90 days'));
  assert.ok(disclosureCopy.includes('audit events for 365 days'));
});

test('iOS App Store build has no external subscription purchase entry point', () => {
  const settings = read('ios/DailyMacros/DailyMacros/SettingsView.swift');
  const client = read('ios/DailyMacros/DailyMacros/APIClient.swift');
  assert.ok(!settings.includes('Upgrade to Pro'));
  assert.ok(!settings.includes('Manage Subscription'));
  assert.ok(!client.includes('/subscription/checkout'));
  assert.ok(!client.includes('/subscription/portal'));
});

test('barcode lookup uses Open Food Facts with normalized nutrition output', () => {
  const server = read('src/server.js');

  assert.ok(server.includes("apiRouter.use('/barcode'"));
  assert.ok(server.includes("apiRouter.get('/barcode/:barcode'"));
  assert.ok(server.includes('function normalizeBarcode'));
  assert.ok(server.includes('lookupOpenFoodFactsBarcode'));
  assert.ok(server.includes('https://world.openfoodfacts.org/api/v2/product/'));
  assert.ok(server.includes('OPEN_FOOD_FACTS_USER_AGENT'));
  assert.ok(server.includes('barcodeItemFromOpenFoodFactsProduct'));
  assert.ok(server.includes("nutriments['energy-kcal_serving']"));
  assert.ok(server.includes("nutriments['energy-kcal_100g']"));
});

test('TestFlight uses the pinned release engine with the canonical Macrovana origin and build metadata', () => {
  const workflow = read('.github/workflows/testflight.yml');
  const policy = JSON.parse(read('.github/scripts/release-policy.json'));
  const ref = /ios\/prepare@([0-9a-f]{40})/.exec(workflow)[1];
  assert.ok(workflow.includes('workflow_call:'));
  assert.ok(!workflow.includes('  push:'));
  assert.ok(!workflow.includes('  workflow_dispatch:'));
  assert.ok(!workflow.includes('  pull_request:'));
  // release.yml gates the call to main; the called workflow has no gate of its own (same as every app).
  assert.ok(!workflow.includes("github.ref == 'refs/heads/main'"));
  const prepare = workflow.indexOf(`jimgreco/release-tools/ios/prepare@${ref}`);
  const upload = workflow.indexOf(`jimgreco/release-tools/ios/upload@${ref}`);
  const cleanup = workflow.indexOf(`jimgreco/release-tools/ios/cleanup@${ref}`);
  assert.ok(prepare > 0 && prepare < upload && upload < cleanup);
  assert.ok(/cleanup@[0-9a-f]{40}\n\s+if: always\(\)/.test(workflow));
  assert.ok(workflow.includes('policy: .github/scripts/release-policy.json'));
  assert.ok(workflow.includes('PROVISIONING_PROFILE_SPECIFIER=@PROFILE_UUID:app@'));
  assert.ok(workflow.includes('API_BASE_URL=https://macrovana.com'));
  assert.ok(workflow.includes('APP_BUILD=@BUILD_NUMBER@'));
  assert.ok(workflow.includes('GIT_COMMIT_HASH=@GIT_SHA7@'));
  assert.ok(!workflow.includes('xcrun altool'));
  assert.ok(!workflow.includes('-allowProvisioningUpdates'));
  assert.equal(policy.apiOrigin, 'https://macrovana.com');
  assert.deepEqual(policy.mainInfoPlist, { APIBaseURL: '{apiOrigin}', AppBuild: '{build}', GitCommitHash: '{sha7}' });
  assert.equal(policy.buildAudience, undefined, 'buildAudience uses the engine default (APP_STORE_ELIGIBLE)');
});

test('iOS settings exposes support privacy and build metadata', () => {
  const settings = read('ios/DailyMacros/DailyMacros/SettingsView.swift');
  const api = read('ios/DailyMacros/DailyMacros/APIClient.swift');
  const plist = read('ios/DailyMacros/DailyMacros/Info.plist');

  assert.ok(settings.includes('Privacy & Support'));
  assert.ok(settings.includes('Text("Sex")'));
  assert.ok(settings.includes('meal photos submitted for parsing'));
  assert.ok(settings.includes('Share Optional Diagnostics'));
  assert.ok(settings.includes('Essential security records stay enabled'));
  assert.ok(settings.includes('appBuildLabel'));
  assert.ok(settings.includes('apiBuildLabel'));
  assert.ok(settings.includes('private enum SettingsBuildLabel'));
  assert.ok(settings.includes('private static let buildHashDigits = 7'));
  assert.ok(settings.includes('AccountDetailsView'));
  assert.ok(settings.includes('Sign Out Everywhere'));
  assert.ok(settings.includes('shortBuildIdentifier(version.appBuild)'));
  assert.ok(settings.includes('String(raw.prefix(buildHashDigits))'));
  assert.ok(api.includes('func getVersion()'));
  assert.ok(api.includes('optionalDiagnosticsEnabled: Bool? = nil'));
  assert.ok(api.includes('token = nil'));
  assert.ok(api.includes('kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly'));
  assert.ok(plist.includes('<key>CFBundleDisplayName</key>'));
  assert.ok(plist.includes('<string>macrovana</string>'));
  assert.ok(plist.includes('<key>AppBuild</key>'));
  assert.ok(plist.includes('<key>GitCommitHash</key>'));
});

test('iOS list deletion wrapper does not intercept scroll drags', () => {
  const row = read('ios/DailyMacros/DailyMacros/SwipeToDeleteRow.swift');

  assert.equal(row.includes('DragGesture'), false);
  assert.equal(row.includes('simultaneousGesture'), false);
  assert.ok(row.includes('.contextMenu'));
  assert.ok(row.includes('accessibilityAction'));
});
