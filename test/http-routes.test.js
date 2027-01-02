const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const path = require('node:path');

const serverPath = require.resolve(path.join(__dirname, '..', 'src', 'server.js'));
const requiredRuntimeDependencies = [
  'dotenv',
  'express',
  'express-session',
  'passport',
  'passport-google-oauth20',
  '@anthropic-ai/sdk',
  'stripe',
  'apple-signin-auth',
  'heic-convert'
];

function canResolve(name) {
  try {
    require.resolve(name);
    return true;
  } catch (_error) {
    return false;
  }
}

const runtimeDependenciesAvailable = requiredRuntimeDependencies.every(canResolve);
const routeTestOptions = runtimeDependenciesAvailable
  ? {}
  : { skip: 'runtime npm dependencies are not installed' };

const originalEnv = {
  NODE_ENV: process.env.NODE_ENV,
  LOCAL_AUTH_BYPASS: process.env.LOCAL_AUTH_BYPASS,
  LOCAL_DEV_USER_ID: process.env.LOCAL_DEV_USER_ID,
  LOCAL_DEV_USER_EMAIL: process.env.LOCAL_DEV_USER_EMAIL,
  LOCAL_DEV_USER_NAME: process.env.LOCAL_DEV_USER_NAME,
  SESSION_SECRET: process.env.SESSION_SECRET,
  INTERNAL_SYNC_SECRET: process.env.INTERNAL_SYNC_SECRET,
  WORKOUT_API_URL: process.env.WORKOUT_API_URL,
  OURA_CLIENT_ID: process.env.OURA_CLIENT_ID,
  OURA_CLIENT_SECRET: process.env.OURA_CLIENT_SECRET,
  OURA_REDIRECT_URI: process.env.OURA_REDIRECT_URI,
  OURA_TOKEN_ENCRYPTION_KEY: process.env.OURA_TOKEN_ENCRYPTION_KEY,
  OURA_WEBHOOK_VERIFICATION_TOKEN: process.env.OURA_WEBHOOK_VERIFICATION_TOKEN,
  OURA_WEBHOOK_URL: process.env.OURA_WEBHOOK_URL,
  WEEKLY_SUMMARY_TOKEN_SHA256: process.env.WEEKLY_SUMMARY_TOKEN_SHA256,
  WEEKLY_SUMMARY_EMAIL: process.env.WEEKLY_SUMMARY_EMAIL
};
const originalLoad = Module._load;
const calls = [];
let workoutAddResult = { id: 1, created: true };
let weightAddDelayMs = 0;
let entryDeleteResult = 1;
const clientMutations = new Map();
const webSessions = new Map();
const rateLimits = new Map();
const dayCompletenessByDay = new Map();
const integrationPermissions = new Map();
let analysisSnapshotOverride = null;
// Every fakeDb function the server calls, by name, for read-only route checks.
const dbInvocations = [];
let weeklySummaryRows = { user: null };
let checkinEvidenceRows = { user: null };
let healthMetricsAvailable = true;
const healthMetricRows = new Map();
const EMPTY_HEALTH_DAY = Object.freeze({
  steps: null, activeEnergyKcal: null, exerciseMinutes: null, restingHeartRate: null, hrvMs: null, vo2max: null,
  walkingRunningDistanceM: null, flightsClimbed: null, walkingSpeedMps: null, walkingStepLengthM: null,
  heartRateAvgBpm: null, heartRateMinBpm: null, respiratoryRateBrpm: null, oxygenSaturationPct: null
});
const EMPTY_HEALTH_SUMMARY = Object.freeze({
  daysWithData: 0, avgSteps: null, avgActiveEnergyKcal: null, avgExerciseMinutes: null, avgRestingHeartRate: null,
  avgHrvMs: null, latestVo2Max: null, avgWalkingRunningDistanceM: null, avgFlightsClimbed: null,
  avgWalkingSpeedMps: null, avgWalkingStepLengthM: null, avgHeartRateAvgBpm: null, avgHeartRateMinBpm: null,
  lowestHeartRateMinBpm: null, avgRespiratoryRateBrpm: null, avgOxygenSaturationPct: null
});

function record(name, payload) {
  calls.push({ name, payload });
}

function resetCalls() {
  calls.length = 0;
}

function latestCall(name) {
  return [...calls].reverse().find((call) => call.name === name);
}

function clientMutationKey(userId, clientMutationId) {
  return `${userId}:${clientMutationId}`;
}

function integrationPermissionKey(userId, source, dataType) {
  return `${userId}:${source}:${dataType}`;
}

const fakeUser = {
  id: 'local-dev-user',
  email: 'local@example.com',
  name: 'Local User',
  provider: 'local-dev',
  timezone: 'America/Los_Angeles',
  isDisabled: false,
  sexualActivityEnabled: true,
  setupTutorialResetAt: null,
  lastLoginAt: null,
  loginCount: 1,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString()
};

const mutationLocks = new Map();
const fakeDb = {
  runClientMutation: (userId, clientMutationId, descriptor, execute) => {
    const key = clientMutationKey(userId, clientMutationId);
    const result = (mutationLocks.get(key) || Promise.resolve()).then(async () => {
      const claim = await fakeDb.claimClientMutation(userId, clientMutationId, descriptor);
      if (claim.disposition !== 'acquired') return claim;
      const response = await execute();
      if (response.status >= 400) clientMutations.delete(key);
      else await fakeDb.completeClientMutation(userId, clientMutationId, { responseStatus: response.status, responseBody: response.body });
      return { disposition: 'response', response };
    });
    mutationLocks.set(key, result.catch(() => {}));
    return result;
  },
  getPool: () => ({ query: async () => ({ rows: [] }) }),
  initDb: async () => {},
  checkDatabaseHealth: async () => ({ ok: true, latencyMs: 1 }),
  upsertUser: async (user) => ({ ...fakeUser, ...user }),
  getUserAccountControls: async () => fakeUser,
  listAdminAccounts: async () => ({ accounts: [], pagination: { total: 0, limit: 25, offset: 0, returned: 0, hasMore: false } }),
  updateAdminAccountControls: async () => fakeUser,
  updateUserPreferences: async (_userId, preferences) => {
    record('updateUserPreferences', preferences);
    return { ...fakeUser, ...preferences };
  },
  getProviderUserId: async () => null,
  logAudit: async (userId, action, entityType, entityId, details) => {
    record('logAudit', { userId, action, entityType, entityId, details });
  },
  runDataRetentionCleanup: async () => ({
    completedAt: new Date().toISOString(),
    inventoryVersion: 'test',
    deletedTotal: 0,
    tables: {}
  }),
  loadWebSession: async (sessionId) => webSessions.get(sessionId) || null,
  saveWebSession: async (sessionId, sessionData, metadata) => {
    const record = { sessionData, ...metadata };
    webSessions.set(sessionId, record);
    return record;
  },
  touchWebSession: async (sessionId, sessionData, metadata) => {
    const existing = webSessions.get(sessionId);
    if (!existing) return null;
    const record = { ...existing, sessionData, ...metadata };
    webSessions.set(sessionId, record);
    return record;
  },
  destroyWebSession: async (sessionId) => Number(webSessions.delete(sessionId)),
  clearWebSessions: async () => {
    const count = webSessions.size;
    webSessions.clear();
    return count;
  },
  countWebSessions: async () => webSessions.size,
  listStoredWebSessions: async () => [...webSessions.values()],
  listUserWebSessions: async (userId, currentSessionId) => {
    record('listUserWebSessions', { userId, currentSessionId });
    return [{
      id: '9d47cc08-f7fb-49ed-aec6-60eae9a46ddd',
      kind: 'web',
      name: 'Web browser',
      createdAt: new Date().toISOString(),
      lastUsedAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      current: Boolean(currentSessionId)
    }];
  },
  deleteUserWebSession: async () => 1,
  consumeRateLimit: async (bucketKey, windowMs) => {
    const existing = rateLimits.get(bucketKey);
    const now = Date.now();
    if (!existing || new Date(existing.expiresAt).getTime() <= now) {
      const fresh = { count: 1, expiresAt: new Date(now + windowMs).toISOString() };
      rateLimits.set(bucketKey, fresh);
      return fresh;
    }
    existing.count += 1;
    return existing;
  },
  claimClientMutation: async (userId, clientMutationId, descriptor) => {
    const key = clientMutationKey(userId, clientMutationId);
    const existing = clientMutations.get(key);
    if (!existing) {
      clientMutations.set(key, {
        userId,
        clientMutationId,
        ...descriptor,
        state: 'processing',
        responseStatus: null,
        responseBody: null
      });
      return { disposition: 'acquired' };
    }
    if (
      existing.method !== descriptor.method ||
      existing.path !== descriptor.path ||
      existing.requestHash !== descriptor.requestHash
    ) {
      return { disposition: 'conflict', mutation: existing };
    }
    return existing.state === 'completed'
      ? { disposition: 'replay', mutation: existing }
      : { disposition: 'processing', mutation: existing };
  },
  getClientMutation: async (userId, clientMutationId) =>
    clientMutations.get(clientMutationKey(userId, clientMutationId)) || null,
  completeClientMutation: async (userId, clientMutationId, result) => {
    const key = clientMutationKey(userId, clientMutationId);
    const mutation = clientMutations.get(key);
    Object.assign(mutation, result, { state: 'completed' });
    return mutation;
  },
  addEntries: async (userId, rows, saveItems = []) => {
    record('addEntries', { userId, rows, saveItems });
    return saveItems.map((_, index) => 99 + index);
  },
  copyEntriesForLocalDay: async (userId, sourceDay, targetDay, timezone) => {
    record('copyEntriesForLocalDay', { userId, sourceDay, targetDay, timezone });
    return { copiedCount: 3 };
  },
  copyEntriesToLocalDay: async (userId, payload) => {
    record('copyEntriesToLocalDay', { userId, ...payload });
    return { copiedCount: payload.mealGroup ? 2 : 1 };
  },
  updateEntry: async () => 1,
  deleteEntry: async (userId, id) => {
    record('deleteEntry', { userId, id });
    return entryDeleteResult;
  },
  scaleMealGroup: async (userId, mealGroup, quantity, unit, name, consumedAt) => {
    record('scaleMealGroup', { userId, mealGroup, quantity, unit, name, consumedAt });
    return mealGroup === 'missing' ? 0 : 2;
  },
  combineEntries: async (userId, ids, mealName, quantity, unit) => {
    record('combineEntries', { userId, ids, mealName, quantity, unit });
    return 'meal-group-id';
  },
  splitMealGroup: async () => 2,
  removeFromMealGroup: async () => 1,
  addSavedItem: async () => 99,
  updateSavedItem: async () => 1,
  deleteSavedItem: async () => 1,
  listSavedItems: async () => [],
  addStarterQuickAdds: async () => {
    record('addStarterQuickAdds', {});
    return { addedCount: 5, addedIds: [1, 2, 3, 4, 5] };
  },
  quickAddFromSaved: async () => ({ itemName: 'Quick', quantity: 1, unit: 'serving', calories: 100, protein: 10, carbs: 10, fat: 2 }),
  applyFoodCorrections: async (_userId, rows) => {
    record('applyFoodCorrections', rows);
    return rows.map((row) => ({ ...row, source: row.source || 'manual' }));
  },
  claimLegacyData: async () => ({ claimedEntries: 0, claimedSavedItems: 0 }),
  getDashboard: async (userId, date, options) => {
    record('getDashboard', { userId, date, options });
    return { currentDayTotals: {}, previousDays: [], sevenDayAverage: {}, entries: [], targets: {}, pagination: {} };
  },
  getDailyTotals: async () => [],
  getNutritionDayCompleteness: async (_userId, day, timezone) => {
    record('getNutritionDayCompleteness', { day, timezone });
    return dayCompletenessByDay.get(day) || {
      day,
      state: 'unknown',
      explicit: false,
      eligibleForNutritionAnalysis: false,
      suggestedState: null,
      suggestionReason: null,
      timezone,
      updatedAt: null
    };
  },
  getNutritionDayCompletenessForDays: async (_userId, days, timezone) =>
    Promise.all(days.map((day) => fakeDb.getNutritionDayCompleteness(_userId, day, timezone))),
  listNutritionDayCompleteness: async (_userId, { startDay, endDay, timezone }) => {
    record('listNutritionDayCompleteness', { startDay, endDay, timezone });
    const keys = [...dayCompletenessByDay.keys()]
      .filter((day) => (!startDay || day >= startDay) && (!endDay || day <= endDay))
      .sort();
    return Promise.all(keys.map((day) => fakeDb.getNutritionDayCompleteness(_userId, day, timezone)));
  },
  setNutritionDayCompleteness: async (_userId, day, state, timezone) => {
    record('setNutritionDayCompleteness', { day, state, timezone });
    const completeness = {
      day,
      state,
      explicit: state !== 'unknown',
      eligibleForNutritionAnalysis: state === 'complete',
      suggestedState: null,
      suggestionReason: null,
      timezone,
      updatedAt: new Date().toISOString()
    };
    dayCompletenessByDay.set(day, completeness);
    return completeness;
  },
  getMacroTargets: async () => ({}),
  getMacroTargetHistory: async () => [],
  setMacroTarget: async () => ({ macro: 'calories', target: 2000 }),
  saveWaistEntry: async (userId, payload, id) => {
    require('../src/waist').normalizeWaist(payload);
    record('saveWaistEntry', { userId, payload, id });
    return id === 999999 ? null : { id: id || 42 };
  },
  listWaistEntries: async (userId, options) => { record('listWaistEntries', { userId, options }); return { entries: [], hasMore: false }; },
  deleteWaistEntry: async (userId, id) => { record('deleteWaistEntry', { userId, id }); return id === 999999 ? 0 : 1; },
  addWeightEntry: async (_userId, payload) => {
    record('addWeightEntry', payload);
    if (weightAddDelayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, weightAddDelayMs));
    }
    return { id: 1, created: true };
  },
  updateWeightEntry: async () => 1,
  deleteWeightEntry: async () => 1,
  listWeightEntries: async (userId, options) => {
    record('listWeightEntries', { userId, options });
    return { entries: [] };
  },
  getWeightTarget: async (userId, effectiveDate, options) => {
    record('getWeightTarget', { userId, effectiveDate, options });
    return { targetWeight: null, targetDate: null };
  },
  setWeightTarget: async () => ({ targetWeight: 180, targetDate: '2026-12-31' }),
  clearWeightTarget: async (userId, payload) => {
    record('clearWeightTarget', { userId, payload });
    return { targetWeight: null, targetDate: null, effectiveDate: payload.effectiveDate };
  },
  addWorkoutEntry: async (_userId, payload) => {
    record('addWorkoutEntry', payload);
    return workoutAddResult;
  },
  updateWorkoutEntry: async () => 1,
  deleteWorkoutEntry: async () => 1,
  listWorkoutEntries: async (userId, options) => {
    record('listWorkoutEntries', { userId, options });
    return { entries: [], dailyCalories: [] };
  },
  addSexualActivityEntry: async () => ({ id: 1, created: true }),
  updateSexualActivityEntry: async () => 1,
  deleteSexualActivityEntry: async () => 1,
  listSexualActivityEntries: async () => ({ entries: [], dailyCounts: [] }),
  addSleepEntry: async () => ({ id: 1, created: true }),
  updateSleepEntry: async () => 1,
  deleteSleepEntry: async () => 1,
  listSleepEntries: async (userId, options) => {
    record('listSleepEntries', { userId, options });
    return { entries: [], dailyTotals: [] };
  },
  getAnalysisSnapshot: async (_userId, days, timezone) => {
    record('getAnalysisSnapshot', { days, timezone });
    if (analysisSnapshotOverride) {
      return analysisSnapshotOverride;
    }
    return {
      requestedPeriodDays: 14,
      periodDays: 14,
      targets: { calories: 2000, protein: 160, workouts: 4, sleep_hours: 8 },
      meals: {
        dailyTotals: Array.from({ length: 7 }, (_, i) => ({
          day: `2026-06-${String(i + 1).padStart(2, '0')}`,
          itemCount: 3,
          calories: 1950,
          protein: 155,
          completeness: {
            state: 'complete',
            explicit: true,
            eligibleForNutritionAnalysis: true
          }
        })),
        timing: { totalEntries: 21, lateNightEntries: 1 }
      },
      workouts: { dailyTotals: [{ day: '2026-06-01', sessions: 1, durationHours: 1, caloriesBurned: 400 }] },
      weight: { entries: [], change: 0, target: {} },
      sleep: { dailyTotals: [{ day: '2026-06-01', totalHours: 8, targetHours: 8 }] }
    };
  },
  saveAnalysisReport: async () => ({ id: 1, report: {}, createdAt: new Date().toISOString() }),
  getLatestAnalysisReport: async () => null,
  createApiToken: async () => ({ id: 1, token: 'token' }),
  validateApiToken: async (token) => (token === 'normal-user-api-token'
    ? { ...fakeUser, apiTokenId: 7, apiTokenName: 'DailyMacros iOS', apiTokenExpiresAt: null }
    : null),
  isHealthMetricsAvailable: async () => Boolean(healthMetricsAvailable),
  // true: current structure (every id); 3: the production v3 CHECK; false: no table.
  healthMetricIdsAccepted: async () => require('../src/health-metrics').healthMetricIdsForSchemaVersion(
    healthMetricsAvailable === true ? 4 : Number(healthMetricsAvailable) || 0),
  upsertHealthDailyMetrics: async (userId, items) => {
    record('upsertHealthDailyMetrics', { userId, items });
    for (const item of items) healthMetricRows.set(`${userId}:${item.metric}:${item.date}`, { userId, ...item });
    return items.length;
  },
  listHealthDailyMetrics: async (userId, range) => {
    record('listHealthDailyMetrics', { userId, range });
    return [...healthMetricRows.values()]
      .filter((row) => row.userId === userId && row.date >= range.startDay && row.date <= range.endDay)
      .map((row) => ({ day: row.date, metric: row.metric, value: row.value }));
  },
  getWeeklySummaryRows: async (email, range) => {
    record('getWeeklySummaryRows', { email, range });
    return weeklySummaryRows;
  },
  getCheckinEvidenceRows: async (email, range) => {
    record('getCheckinEvidenceRows', { email, range });
    return checkinEvidenceRows;
  },
  listApiTokens: async (_userId, currentTokenId) => [{
    id: 7,
    kind: 'mobile',
    name: 'DailyMacros iOS',
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
    lastUsedAt: new Date().toISOString(),
    current: currentTokenId === 7
  }],
  deleteApiToken: async () => 1,
  deleteAllApiTokens: async () => 1,
  rotateApiToken: async () => ({
    id: 2,
    name: 'DailyMacros iOS',
    token: 'rotated-token',
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 90 * 86400000).toISOString()
  }),
  revokeAllCredentials: async (userId) => {
    record('revokeAllCredentials', { userId });
    return { webSessionCount: 1, apiTokenCount: 1 };
  },
  getApiTokenPolicy: () => ({ ttlDays: 90, rotateWithinDays: 14 }),
  listCoachDismissals: async () => [],
  upsertCoachDismissals: async () => [],
  deleteCoachDismissals: async () => 0,
  listIntegrationDataPermissions: async (userId, source = null) =>
    [...integrationPermissions.values()].filter((permission) =>
      permission.userId === userId && (!source || permission.source === source)
    ),
  replaceIntegrationDataPermissions: async (userId, source, permissions) => {
    for (const [key, permission] of integrationPermissions) {
      if (permission.userId === userId && permission.source === source) {
        integrationPermissions.delete(key);
      }
    }
    for (const permission of permissions) {
      integrationPermissions.set(
        integrationPermissionKey(userId, source, permission.dataType),
        { userId, source, ...permission }
      );
    }
    record('replaceIntegrationDataPermissions', { userId, source, permissions });
    return permissions;
  },
  deleteIntegrationDataPermissions: async (userId, source) => {
    let count = 0;
    for (const [key, permission] of integrationPermissions) {
      if (permission.userId === userId && permission.source === source) {
        integrationPermissions.delete(key);
        count += 1;
      }
    }
    return count;
  },
  isIntegrationDataAccessEnabled: async (userId, source, dataType, direction) => {
    const permission = integrationPermissions.get(integrationPermissionKey(userId, source, dataType));
    return direction === 'read' ? permission?.readEnabled === true : permission?.writeEnabled === true;
  },
  createOuraOauthState: async () => {},
  consumeOuraOauthState: async () => null,
  getOuraConnection: async () => null,
  getOuraConnectionByProviderUserId: async () => null,
  upsertOuraConnection: async () => null,
  rotateOuraConnectionTokens: async () => null,
  updateOuraConnection: async () => null,
  listActiveOuraConnections: async () => [],
  upsertOuraDocument: async () => null,
  deleteOuraDocument: async () => {},
  reconcileOuraDocuments: async () => 0,
  listOuraDocuments: async () => [],
  upsertOuraWebhookSubscription: async () => null,
  listOuraWebhookSubscriptions: async () => [],
  deleteOuraConnection: async () => {},
  exportUserData: async () => ({}),
  deleteUserAccount: async () => {},
  getPlanLimits: () => ({ dailyParses: 100, mealParsesPerDay: 100, workoutParsesPerDay: 100, analysisPerDay: 100 }),
  getSubscription: async () => ({ plan: 'free' }),
  upsertSubscription: async () => {},
  getSubscriptionByStripeCustomerId: async () => null,
  saveBillingEvent: async () => {},
  consumeDailyUsage: async () => ({ allowed: true, count: 1, limit: 100 })
};

const trackedFakeDb = Object.fromEntries(Object.entries(fakeDb).map(([name, value]) => [
  name,
  typeof value === 'function'
    ? (...args) => { dbInvocations.push(name); return fakeDb[name](...args); }
    : value
]));

const fakeParser = {
  parseMealText: async () => ({ items: [{ itemName: 'Yogurt', quantity: 1, unit: 'serving', calories: 120, protein: 18, carbs: 8, fat: 0 }] }),
  parseWorkoutText: async () => ({ description: 'Run', intensity: 'medium', durationHours: 0.5, caloriesBurned: 300 })
};

let app;
let httpServer;
let baseUrl;

test.before(async () => {
  if (!runtimeDependenciesAvailable) {
    return;
  }

  process.env.NODE_ENV = 'test';
  process.env.LOCAL_AUTH_BYPASS = 'true';
  process.env.LOCAL_DEV_USER_ID = fakeUser.id;
  process.env.LOCAL_DEV_USER_EMAIL = fakeUser.email;
  process.env.LOCAL_DEV_USER_NAME = fakeUser.name;
  process.env.SESSION_SECRET = 'test-session-secret';
  delete process.env.OURA_CLIENT_ID;
  delete process.env.OURA_CLIENT_SECRET;
  delete process.env.OURA_REDIRECT_URI;
  delete process.env.OURA_TOKEN_ENCRYPTION_KEY;
  delete process.env.OURA_WEBHOOK_VERIFICATION_TOKEN;
  delete process.env.OURA_WEBHOOK_URL;
  delete process.env.WEEKLY_SUMMARY_TOKEN_SHA256;
  delete process.env.WEEKLY_SUMMARY_EMAIL;

  Module._load = function patchedLoad(request, parent, isMain) {
    if (request === './db' && parent?.filename === serverPath) {
      return trackedFakeDb;
    }
    if (request === './parser' && parent?.filename === serverPath) {
      return fakeParser;
    }
    return originalLoad.call(this, request, parent, isMain);
  };

  delete require.cache[serverPath];
  app = require(serverPath).app;
  httpServer = await new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => resolve(server));
  });
  const { port } = httpServer.address();
  baseUrl = `http://127.0.0.1:${port}`;
});

test.after(async () => {
  if (httpServer) {
    await new Promise((resolve) => httpServer.close(resolve));
  }
  Module._load = originalLoad;
  delete require.cache[serverPath];
  for (const [key, value] of Object.entries(originalEnv)) {
    if (value == null) delete process.env[key];
    else process.env[key] = value;
  }
});

async function request(pathname, options = {}) {
  const res = await fetch(`${baseUrl}${pathname}`, {
    headers: {
      'Content-Type': 'application/json',
      Origin: 'http://localhost:3000',
      ...(options.headers || {})
    },
    ...options
  });
  const body = await res.json().catch(() => ({}));
  return { res, body };
}

test('public support page serves the App Store contact without a login redirect', routeTestOptions, async () => {
  for (const route of ['/support', '/support.html']) {
    const response = await fetch(`${baseUrl}${route}`, { redirect: 'manual' });
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type') || '', /text\/html/);
    assert.match(await response.text(), /info@macrovana\.com/);
  }
});

test('subscription checkout is unavailable while upgrades are off', routeTestOptions, async () => {
  const { res } = await request('/api/subscription/checkout', { method: 'POST' });
  assert.equal(res.status, 404);
});

test('account preferences route persists validated timezone', routeTestOptions, async () => {
  resetCalls();
  const { res, body } = await request('/api/account/preferences', {
    method: 'PATCH',
    body: JSON.stringify({ timezone: 'America/Chicago' })
  });

  assert.equal(res.status, 200);
  assert.equal(body.user.timezone, 'America/Chicago');
  assert.deepEqual(latestCall('updateUserPreferences').payload, { timezone: 'America/Chicago' });
});

test('weight target clear preserves an effective-date boundary', routeTestOptions, async () => {
  resetCalls();
  const { res, body } = await request('/api/weight-target', {
    method: 'DELETE',
    body: JSON.stringify({
      effectiveDate: '2026-07-29',
      tz: 'America/Los_Angeles'
    })
  });

  assert.equal(res.status, 200);
  assert.equal(body.targetWeight, null);
  assert.equal(body.targetDate, null);
  assert.equal(body.effectiveDate, '2026-07-29');
  assert.deepEqual(latestCall('clearWeightTarget').payload, {
    userId: fakeUser.id,
    payload: {
      effectiveDate: '2026-07-29',
      tz: 'America/Los_Angeles'
    }
  });
});

test('account preferences route ignores the retired diagnostics control older iPhone builds send', routeTestOptions, async () => {
  resetCalls();
  const { res, body } = await request('/api/account/preferences', {
    method: 'PATCH',
    body: JSON.stringify({ optionalDiagnosticsEnabled: false })
  });

  assert.equal(res.status, 200);
  assert.equal(body.user.optionalDiagnosticsEnabled, undefined);
  assert.deepEqual(latestCall('updateUserPreferences').payload, {});
});

test('integration access GET distinguishes missing choices from explicit false values', routeTestOptions, async () => {
  await fakeDb.deleteIntegrationDataPermissions(fakeUser.id, 'healthkit');
  const missing = await request('/api/integrations/access');

  assert.equal(missing.res.status, 200);
  const missingHealthKit = missing.body.sources.find((source) => source.id === 'healthkit');
  assert.equal(missingHealthKit.displayName, 'Apple Health');
  assert.equal(missingHealthKit.connected, true);
  assert.equal(missingHealthKit.available, true);
  assert.equal(missingHealthKit.configurationRequired, true);
  assert.equal(missingHealthKit.dataTypes.length, 6);
  assert.deepEqual(missingHealthKit.dataTypes.filter((dataType) => dataType.optional).map((dataType) => dataType.id),
    ['activity', 'heart']);
  assert.equal(Object.hasOwn(missingHealthKit.dataTypes[0], 'selection'), false);

  const selections = missingHealthKit.dataTypes.map((dataType) => ({
    id: dataType.id,
    readEnabled: false,
    writeEnabled: false
  }));
  const saved = await request('/api/integrations/healthkit/access', {
    method: 'PUT',
    body: JSON.stringify({ dataTypes: selections })
  });

  assert.equal(saved.res.status, 200);
  assert.equal(saved.body.id, 'healthkit');
  assert.equal(saved.body.configurationRequired, false);
  assert.equal(saved.body.dataTypes.every((dataType) =>
    dataType.selection?.readEnabled === false && dataType.selection?.writeEnabled === false
  ), true);
});

test('integration access PUT rejects unsupported writes and incomplete replacements', routeTestOptions, async () => {
  const current = await request('/api/integrations/access');
  const healthKit = current.body.sources.find((source) => source.id === 'healthkit');
  const complete = healthKit.dataTypes.map((dataType) => ({
    id: dataType.id,
    readEnabled: false,
    writeEnabled: false
  }));
  const incomplete = await request('/api/integrations/healthkit/access', {
    method: 'PUT',
    body: JSON.stringify({ dataTypes: complete.slice(1) })
  });
  const disconnectedOura = await request('/api/integrations/oura/access', {
    method: 'PUT',
    body: JSON.stringify({ dataTypes: [] })
  });

  assert.equal(incomplete.res.status, 400);
  assert.match(incomplete.body.error, /Missing healthkit data type selections/);
  assert.equal(disconnectedOura.res.status, 409);
  assert.match(disconnectedOura.body.error, /connect/i);
});

test('a connected but unavailable source accepts only a complete all-off selection', routeTestOptions, async () => {
  const originalSyncSecret = process.env.INTERNAL_SYNC_SECRET;
  delete process.env.INTERNAL_SYNC_SECRET;
  await fakeDb.deleteIntegrationDataPermissions(fakeUser.id, 'workout_planner');
  try {
    const access = await request('/api/integrations/access');
    const planner = access.body.sources.find((source) => source.id === 'workout_planner');
    assert.equal(planner.connected, true);
    assert.equal(planner.available, false);
    assert.equal(planner.configurationRequired, true);

    const completed = await request('/api/integrations/workout_planner/access', {
      method: 'PUT',
      body: JSON.stringify({
        dataTypes: [{ id: 'workouts', readEnabled: false, writeEnabled: false }]
      })
    });
    assert.equal(completed.res.status, 200);
    assert.equal(completed.body.available, false);
    assert.equal(completed.body.configurationRequired, false);
    assert.deepEqual(completed.body.dataTypes[0].selection, {
      readEnabled: false,
      writeEnabled: false
    });

    const rejected = await request('/api/integrations/workout_planner/access', {
      method: 'PUT',
      body: JSON.stringify({
        dataTypes: [{ id: 'workouts', readEnabled: true, writeEnabled: false }]
      })
    });
    assert.equal(rejected.res.status, 409);
    assert.match(rejected.body.error, /not configured|unavailable/i);
  } finally {
    if (originalSyncSecret == null) delete process.env.INTERNAL_SYNC_SECRET;
    else process.env.INTERNAL_SYNC_SECRET = originalSyncSecret;
  }
});

test('HealthKit source imports are default-denied and accepted after read access is enabled', routeTestOptions, async () => {
  await fakeDb.deleteIntegrationDataPermissions(fakeUser.id, 'healthkit');
  const blocked = await request('/api/weights', {
    method: 'POST',
    body: JSON.stringify({
      weight: 180,
      loggedAt: '2026-07-31T08:00:00Z',
      source: 'healthkit',
      externalId: 'healthkit-weight-1'
    })
  });
  assert.equal(blocked.res.status, 403);

  const access = await request('/api/integrations/access');
  const healthKit = access.body.sources.find((source) => source.id === 'healthkit');
  const selections = healthKit.dataTypes.map((dataType) => ({
    id: dataType.id,
    readEnabled: dataType.id === 'weight',
    writeEnabled: false
  }));
  await request('/api/integrations/healthkit/access', {
    method: 'PUT',
    body: JSON.stringify({ dataTypes: selections })
  });
  const allowed = await request('/api/weights', {
    method: 'POST',
    body: JSON.stringify({
      weight: 180,
      loggedAt: '2026-07-31T08:00:00Z',
      source: 'healthkit',
      externalId: 'healthkit-weight-1'
    })
  });

  assert.equal(allowed.res.status, 200);
  assert.equal(allowed.body.created, true);
});

test('Oura status is explicit when server credentials are not configured', routeTestOptions, async () => {
  const { res, body } = await request('/api/oura/status');

  assert.equal(res.status, 200);
  assert.equal(body.configured, false);
  assert.equal(body.connected, false);
  assert.equal(body.state, 'not_configured');
  assert.ok(body.missingConfiguration.includes('OURA_CLIENT_ID'));
});

test('Oura routes reject unavailable authorization and invalid document dates clearly', routeTestOptions, async () => {
  const connect = await request('/api/oura/connect', {
    method: 'POST',
    body: JSON.stringify({ returnTo: 'web' })
  });
  const invalidDate = await request('/api/oura/documents?startDate=2026-02-31');

  assert.equal(connect.res.status, 503);
  assert.match(connect.body.error, /not configured/i);
  assert.equal(invalidDate.res.status, 400);
  assert.match(invalidDate.body.error, /valid date/i);
});

test('dashboard route falls back to saved user timezone', routeTestOptions, async () => {
  resetCalls();
  const { res } = await request('/api/dashboard');

  assert.equal(res.status, 200);
  assert.equal(latestCall('getDashboard').payload.options.timezone, 'America/Los_Angeles');
  assert.equal(latestCall('getDashboard').payload.options.entriesDay, undefined);
});

test('dashboard day entries retain authenticated ownership, timezone and pagination', routeTestOptions, async () => {
  resetCalls();
  const response = await request('/api/dashboard?date=2024-02-29&entriesDay=2024-02-29&limit=2&offset=4&userId=another-user');
  assert.equal(response.res.status, 200);
  assert.deepEqual(latestCall('getDashboard').payload, {
    userId: fakeUser.id,
    date: '2024-02-29',
    options: { entriesDay: '2024-02-29', limit: 2, offset: 4, timezone: 'America/Los_Angeles' }
  });

  const travel = await request('/api/dashboard?entriesDay=2026-11-01&tz=America/New_York');
  assert.equal(travel.res.status, 200);
  assert.equal(latestCall('getDashboard').payload.options.timezone, 'America/New_York');
  assert.equal(latestCall('getDashboard').payload.options.entriesDay, '2026-11-01');
});

test('dashboard rejects invalid or ambiguous day filters before querying history', routeTestOptions, async () => {
  for (const query of [
    'entriesDay=', 'entriesDay=2026-02-29', 'entriesDay=2024-02-30',
    'entriesDay=2026-13-01', 'entriesDay=0000-01-01', 'entriesDay=2026-1-01',
    'entriesDay=2026-10-23T00:00:00Z', 'entriesDay=2026-10-23&entriesDay=2026-10-22',
    'entriesDay[day]=2026-10-23', 'entriesDay=2026-10-23&tz=Not/A_Zone'
  ]) {
    resetCalls();
    const response = await request(`/api/dashboard?${query}`);
    assert.equal(response.res.status, 400, query);
    assert.match(response.body.error, /entriesDay|tz/, query);
    assert.equal(latestCall('getDashboard'), undefined, query);
  }
});

test('day completeness can be marked complete and reopened in the saved timezone', routeTestOptions, async () => {
  resetCalls();
  dayCompletenessByDay.clear();

  const marked = await request('/api/day-completeness/2026-07-26', {
    method: 'PUT',
    body: JSON.stringify({ state: 'complete' })
  });
  assert.equal(marked.res.status, 200);
  assert.equal(marked.body.completeness.state, 'complete');
  assert.equal(marked.body.completeness.eligibleForNutritionAnalysis, true);
  assert.deepEqual(latestCall('setNutritionDayCompleteness').payload, {
    day: '2026-07-26',
    state: 'complete',
    timezone: 'America/Los_Angeles'
  });

  const loaded = await request('/api/day-completeness?day=2026-07-26');
  assert.equal(loaded.res.status, 200);
  assert.equal(loaded.body.completeness.state, 'complete');

  const reopened = await request('/api/day-completeness/2026-07-26', {
    method: 'PUT',
    body: JSON.stringify({ state: 'partial', tz: 'America/Chicago' })
  });
  assert.equal(reopened.res.status, 200);
  assert.equal(reopened.body.completeness.state, 'partial');
  assert.equal(reopened.body.completeness.eligibleForNutritionAnalysis, false);
  assert.equal(latestCall('setNutritionDayCompleteness').payload.timezone, 'America/Chicago');
});

test('Today route aggregates one bounded cross-surface snapshot in the saved timezone', routeTestOptions, async () => {
  resetCalls();
  const { res, body } = await request('/api/today');

  assert.equal(res.status, 200);
  assert.equal(body.summary.empty, true);
  assert.equal(body.summary.recovery.ouraStatus, 'unavailable');
  assert.ok(body.generatedAt);
  assert.deepEqual(Object.keys(body.context).sort(), [
    'dashboard',
    'sleep',
    'weightTarget',
    'weights',
    'workouts'
  ]);
  assert.equal(latestCall('getDashboard').payload.options.limit, 60);
  assert.equal(latestCall('getDashboard').payload.options.timezone, 'America/Los_Angeles');
  assert.equal(latestCall('listWorkoutEntries').payload.options.limit, 30);
  assert.equal(latestCall('listWorkoutEntries').payload.options.timezone, 'America/Los_Angeles');
  assert.equal(latestCall('listWeightEntries').payload.options.scope, 'month');
  assert.equal(latestCall('listSleepEntries').payload.options.scope, 'week');
  assert.equal(latestCall('getWeightTarget').payload.options.timezone, 'America/Los_Angeles');
});

test('bulk entries route preserves source metadata and applies corrections', routeTestOptions, async () => {
  resetCalls();
  const { res, body } = await request('/api/entries/bulk', {
    method: 'POST',
    body: JSON.stringify({
      consumedAt: '2026-06-11T12:00:00.000Z',
      source: 'ai_text',
      sourceDetail: 'route test',
      items: [
        { itemName: 'Yogurt', quantity: 1, unit: 'serving', calories: 120, protein: 18, carbs: 8, fat: 0, confidence: 'medium' }
      ]
    })
  });

  assert.equal(res.status, 200);
  assert.equal(body.ok, true);
  assert.equal(latestCall('applyFoodCorrections').payload[0].source, 'ai_text');
  assert.equal(latestCall('addEntries').payload.rows[0].source, 'ai_text');
  assert.equal(latestCall('addEntries').payload.rows[0].confidence, 0.7);
});

test('dates the app cannot show are refused before anything is stored', routeTestOptions, async () => {
  const item = { itemName: 'Yogurt', quantity: 1, unit: 'serving', calories: 120, protein: 18, carbs: 8, fat: 0 };
  // JavaScript parses all of these; one stored entry with such a date made the dashboard fail.
  for (const consumedAt of ['+275760-09-13T00:00:00.000Z', '-000001-01-01T00:00:00.000Z', '0001-01-01T00:00:00Z', '9999-12-31T23:59:59Z']) {
    resetCalls();
    dbInvocations.length = 0;
    const bulk = await request('/api/entries/bulk', { method: 'POST', body: JSON.stringify({ consumedAt, items: [item] }) });
    assert.equal(bulk.res.status, 400, consumedAt);
    assert.equal(latestCall('addEntries'), undefined);
    const perItem = await request('/api/entries/bulk', { method: 'POST', body: JSON.stringify({ items: [{ ...item, consumedAt }] }) });
    assert.equal(perItem.res.status, 400, consumedAt);
    const quick = await request('/api/quick-add', { method: 'POST', body: JSON.stringify({ savedItemId: 1, multiplier: 1, consumedAt }) });
    assert.equal(quick.res.status, 400, consumedAt);
    assert.equal(dbInvocations.includes('quickAddFromSaved'), false);
  }
  const quick = await request('/api/quick-add', { method: 'POST', body: JSON.stringify({ savedItemId: 1, multiplier: 1, consumedAt: '2026-06-11T12:00:00-04:00' }) });
  assert.equal(quick.res.status, 200);
  const today = await request('/api/quick-add', { method: 'POST', body: JSON.stringify({ savedItemId: 1, multiplier: 1 }) });
  assert.equal(today.res.status, 200);
});

test('a request body that cannot be read is a 400, and a bad timezone on health metrics too', routeTestOptions, async () => {
  for (const body of ['{', 'null', '"text"', '5']) {
    const { res, body: reply } = await request('/api/weights', { method: 'POST', body });
    assert.equal(res.status, 400, body);
    assert.equal(reply.error, 'Request body could not be read.');
  }
  const metrics = await request('/api/health-metrics?tz=Mars/Phobos');
  assert.equal(metrics.res.status, 400);
  assert.equal(metrics.body.error, 'tz must be a valid IANA timezone.');
  assert.equal((await request(`/api/health-metrics?tz=${'x'.repeat(200)}`)).res.status, 400);
});

test('bulk meal saves validate every Quick Add before persisting entries', routeTestOptions, async () => {
  const payload = { consumedAt: '2026-06-11T12:00:00Z', items: [
    { itemName: 'Yogurt', quantity: 1, unit: 'serving', calories: 120, protein: 18, carbs: 8, fat: 0 }
  ] };
  resetCalls();
  const invalid = await request('/api/entries/bulk', {
    method: 'POST', body: JSON.stringify({ ...payload, saveItems: [{ name: 'Valid' }, { name: '' }] })
  });
  assert.equal(invalid.res.status, 400);
  assert.equal(latestCall('addEntries'), undefined, 'invalid Quick Adds must not leave a logged meal behind');

  const saved = await request('/api/entries/bulk', {
    method: 'POST', body: JSON.stringify({ ...payload, saveItems: [{ name: 'Yogurt', calories: 120 }] })
  });
  assert.equal(saved.res.status, 200);
  assert.deepEqual(saved.body.savedIds, [99]);
  assert.equal(latestCall('addEntries').payload.saveItems[0].name, 'Yogurt');
});

test('meal deletes accept separate successful requests while retaining missing-entry errors', routeTestOptions, async () => {
  resetCalls();
  try {
    for (const clientMutationId of ['5327e791-e8bf-4660-8acd-d3a482ac2b73', 'd3cfc90f-ddd2-49f4-8888-fcbd5a2f3337']) {
      const response = await request('/api/v1/entries/5590', {
        method: 'DELETE', headers: { Origin: 'http://localhost:3000', 'X-Client-Mutation-Id': clientMutationId }
      });
      assert.equal(response.res.status, 200);
      assert.equal(response.body.ok, true);
    }
    assert.deepEqual(calls.filter(call => call.name === 'deleteEntry').map(call => call.payload), [
      { userId: fakeUser.id, id: 5590 }, { userId: fakeUser.id, id: 5590 }
    ]);

    entryDeleteResult = 0;
    const missing = await request('/api/v1/entries/5591', { method: 'DELETE' });
    assert.equal(missing.res.status, 404);
    assert.equal(missing.body.error, 'Entry not found.');
    const invalid = await request('/api/v1/entries/-1', { method: 'DELETE' });
    assert.equal(invalid.res.status, 400);
  } finally {
    entryDeleteResult = 1;
  }
});

test('meal combine and scaling reject invalid quantities before writing', routeTestOptions, async () => {
  for (const [path, method, extra] of [
    ['/api/entries/combine', 'POST', { entryIds: [1, 2] }],
    ['/api/meal-group/meal-group-id/scale', 'PUT', {}]
  ]) {
    resetCalls();
    for (const quantity of [-1, 0, 0.0001, 10001, 'Infinity', 'NaN']) {
      const result = await request(path, { method, body: JSON.stringify({ ...extra, quantity }) });
      assert.equal(result.res.status, 400, `${path}: ${quantity}`);
    }
    assert.equal(latestCall('combineEntries'), undefined);
    assert.equal(latestCall('scaleMealGroup'), undefined);
    const valid = await request(path, { method, body: JSON.stringify({ ...extra, quantity: 0.5 }) });
    assert.equal(valid.res.status, 200);
  }
  const legacy = await request('/api/entries/combine', { method: 'POST', body: JSON.stringify({ entryIds: [1, 2] }) });
  assert.equal(legacy.res.status, 200);
  assert.equal(latestCall('combineEntries').payload.quantity, 1);
});

test('client mutation ids make concurrent and repeated writes idempotent', routeTestOptions, async () => {
  resetCalls();
  clientMutations.clear();
  weightAddDelayMs = 75;
  const clientMutationId = '1ebc54be-2d4d-4d04-986b-87226b5523e7';
  const options = {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: 'http://localhost:3000',
      'X-Client-Mutation-Id': clientMutationId
    },
    body: JSON.stringify({
      weight: 181.2,
      loggedAt: '2026-07-27T12:00:00.000Z'
    })
  };

  try {
    const [first, concurrentReplay] = await Promise.all([
      request('/api/v1/weights', options),
      request('/api/v1/weights', options)
    ]);
    const laterReplay = await request('/api/weights', options);

    assert.equal(first.res.status, 200);
    assert.equal(concurrentReplay.res.status, 200);
    assert.equal(laterReplay.res.status, 200);
    assert.equal(calls.filter((call) => call.name === 'addWeightEntry').length, 1);
    assert.ok(
      [first, concurrentReplay].some(
        (result) => result.res.headers.get('x-idempotent-replay') === 'true'
      )
    );
    assert.equal(laterReplay.res.headers.get('x-idempotent-replay'), 'true');

    const mismatch = await request('/api/v1/weights', {
      ...options,
      body: JSON.stringify({
        weight: 199.9,
        loggedAt: '2026-07-27T12:00:00.000Z'
      })
    });
    assert.equal(mismatch.res.status, 409);
    assert.match(mismatch.body.error, /different request/i);
    assert.equal(calls.filter((call) => call.name === 'addWeightEntry').length, 1);
  } finally {
    weightAddDelayMs = 0;
  }
});

test('credential inventory omits secrets and revoke-all covers web and mobile', routeTestOptions, async () => {
  resetCalls();
  const inventory = await request('/api/auth/sessions');

  assert.equal(inventory.res.status, 200);
  assert.equal(inventory.body.sessions.length, 2);
  assert.deepEqual(
    inventory.body.sessions.map((session) => session.kind).sort(),
    ['mobile', 'web']
  );
  assert.equal(JSON.stringify(inventory.body).includes('private-session-id'), false);
  assert.equal(JSON.stringify(inventory.body).includes('token_hash'), false);

  const revoked = await request('/api/auth/tokens', { method: 'DELETE' });
  assert.equal(revoked.res.status, 200);
  assert.equal(revoked.body.webSessionCount, 1);
  assert.equal(revoked.body.apiTokenCount, 1);
  assert.equal(latestCall('revokeAllCredentials').payload.userId, fakeUser.id);
});

test('copy-day and starter quick-add routes call backend primitives', routeTestOptions, async () => {
  resetCalls();
  const copy = await request('/api/entries/copy-day', {
    method: 'POST',
    body: JSON.stringify({ sourceDay: '2026-06-10', targetDay: '2026-06-11' })
  });
  const starter = await request('/api/starter-quick-adds', { method: 'POST' });

  assert.equal(copy.res.status, 200);
  assert.equal(copy.body.copiedCount, 3);
  assert.equal(latestCall('copyEntriesForLocalDay').payload.timezone, 'America/Los_Angeles');
  assert.equal(starter.res.status, 200);
  assert.equal(starter.body.addedCount, 5);
  assert.ok(latestCall('addStarterQuickAdds'));
});

test('copy-to-today route copies either an entry or a meal group', routeTestOptions, async () => {
  resetCalls();
  const entryCopy = await request('/api/entries/copy-to-today', {
    method: 'POST',
    body: JSON.stringify({ entryId: 42, targetDay: '2026-06-11' })
  });
  const mealCopy = await request('/api/entries/copy-to-today', {
    method: 'POST',
    body: JSON.stringify({ mealGroup: 'meal-group-id', targetDay: '2026-06-11' })
  });
  const invalid = await request('/api/entries/copy-to-today', {
    method: 'POST',
    body: JSON.stringify({ entryId: 42, mealGroup: 'meal-group-id' })
  });

  assert.equal(entryCopy.res.status, 200);
  assert.equal(entryCopy.body.copiedCount, 1);
  assert.equal(mealCopy.res.status, 200);
  assert.equal(mealCopy.body.copiedCount, 2);
  assert.equal(invalid.res.status, 400);
  assert.equal(latestCall('copyEntriesToLocalDay').payload.mealGroup, 'meal-group-id');
  assert.equal(latestCall('copyEntriesToLocalDay').payload.timezone, 'America/Los_Angeles');
});

test('workout sync does not count a tombstoned external workout as newly synced', routeTestOptions, async () => {
  resetCalls();
  const originalFetch = global.fetch;
  const originalWorkoutAddResult = workoutAddResult;
  process.env.INTERNAL_SYNC_SECRET = 'route-test-secret';
  process.env.WORKOUT_API_URL = 'http://workout.test';
  await fakeDb.replaceIntegrationDataPermissions(fakeUser.id, 'workout_planner', [{
    dataType: 'workouts',
    readEnabled: true,
    writeEnabled: false
  }]);
  workoutAddResult = { id: 42, created: false };
  global.fetch = async (input, options) => {
    if (String(input) === 'http://workout.test/logs') {
      return new Response(JSON.stringify([{
        id: 'planner-deleted-workout',
        name: 'Deleted Run',
        date: new Date().toISOString().slice(0, 10),
        exerciseItems: []
      }]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    }
    return originalFetch(input, options);
  };

  try {
    const { res, body } = await request('/api/sync-workouts', { method: 'POST' });
    assert.equal(res.status, 200);
    assert.equal(body.syncedCount, 0);
    assert.equal(body.message, 'No new workouts to sync.');
    assert.equal(latestCall('addWorkoutEntry').payload.externalId, 'planner-deleted-workout');
  } finally {
    global.fetch = originalFetch;
    workoutAddResult = originalWorkoutAddResult;
  }
});

test('workout sync imports separate same-day finished sessions and excludes unfinished sessions', routeTestOptions, async () => {
  resetCalls();
  const originalFetch = global.fetch;
  const originalWorkoutAddResult = workoutAddResult;
  process.env.INTERNAL_SYNC_SECRET = 'route-test-secret';
  process.env.WORKOUT_API_URL = 'http://workout.test';
  await fakeDb.replaceIntegrationDataPermissions(fakeUser.id, 'workout_planner', [{
    dataType: 'workouts',
    readEnabled: true,
    writeEnabled: false
  }]);
  workoutAddResult = { id: 42, created: true };
  global.fetch = async (input, options) => {
    if (String(input) === 'http://workout.test/logs') {
      return new Response(JSON.stringify(['finished', 'finished', 'active', 'planning'].map((status, i) => ({
        id: `session-${i}`, name: 'Test session', status,
        date: new Date().toISOString(), exerciseItems: []
      }))), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    }
    return originalFetch(input, options);
  };

  try {
    const { res, body } = await request('/api/sync-workouts', { method: 'POST' });
    assert.equal(res.status, 200);
    assert.equal(body.syncedCount, 2);
    assert.equal(latestCall('addWorkoutEntry').payload.externalId, 'session-1');
  } finally {
    global.fetch = originalFetch;
    workoutAddResult = originalWorkoutAddResult;
  }
});

test('workout sync leaves out a log dated where it cannot be stored and ignores an impossible end time', routeTestOptions, async () => {
  resetCalls();
  const originalFetch = global.fetch;
  const originalWorkoutAddResult = workoutAddResult;
  process.env.INTERNAL_SYNC_SECRET = 'route-test-secret';
  process.env.WORKOUT_API_URL = 'http://workout.test';
  await fakeDb.replaceIntegrationDataPermissions(fakeUser.id, 'workout_planner', [{ dataType: 'workouts', readEnabled: true, writeEnabled: false }]);
  workoutAddResult = { id: 43, created: true };
  const start = new Date().toISOString();
  global.fetch = async (input, options) => {
    if (String(input) === 'http://workout.test/logs') {
      return new Response(JSON.stringify([
        { id: 'far-future', name: 'Mistyped year', status: 'finished', startTime: '2300-01-01T10:00:00Z', exerciseItems: [] },
        { id: 'long-end', name: 'Mistyped end', status: 'finished', startTime: start, endTime: '2300-01-01T10:00:00Z', exerciseItems: [] },
        { id: 'normal', name: 'Lift', status: 'finished', startTime: start, endTime: new Date(Date.parse(start) + 90 * 60000).toISOString(), exerciseItems: [] }
      ]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return originalFetch(input, options);
  };

  try {
    const { res, body } = await request('/api/sync-workouts', { method: 'POST' });
    assert.equal(res.status, 200);
    assert.equal(body.syncedCount, 2);
    const saved = calls.filter((call) => call.name === 'addWorkoutEntry').map((call) => call.payload);
    assert.deepEqual(saved.map((row) => row.externalId), ['long-end', 'normal']);
    assert.equal(saved[0].durationHours, 0.5, 'the parsed duration stands when the end time is not believable');
    assert.equal(saved[1].durationHours, 1.5);
  } finally {
    global.fetch = originalFetch;
    workoutAddResult = originalWorkoutAddResult;
  }
});

test('weekly recap route is wired through real middleware', routeTestOptions, async () => {
  resetCalls();
  const recap = await request('/api/coach/weekly-recap');

  assert.equal(recap.res.status, 200);
  assert.equal(recap.body.recap.periodDays, 7);
  assert.equal(latestCall('getAnalysisSnapshot').payload.timezone, 'America/Los_Angeles');
});

test('weekly recap makes no nutrition shortfall claim from a breakfast-only unknown day', routeTestOptions, async () => {
  analysisSnapshotOverride = {
    requestedPeriodDays: 7,
    periodDays: 7,
    targets: { calories: 2000, protein: 160, workouts: 0, sleep_hours: 8 },
    targetHistory: [],
    meals: {
      dailyTotals: [{
        day: '2026-07-26',
        itemCount: 1,
        calories: 320,
        protein: 22,
        completeness: {
          state: 'unknown',
          explicit: false,
          eligibleForNutritionAnalysis: false
        }
      }],
      timing: { totalEntries: 0, lateNightEntries: 0 }
    },
    workouts: { dailyTotals: [] },
    weight: { entries: [], change: 0, target: {} },
    sleep: { dailyTotals: [] }
  };

  try {
    const { res, body } = await request('/api/coach/weekly-recap');
    const recap = body.recap;
    assert.equal(res.status, 200);
    assert.equal(recap.metrics.completeDays, 0);
    assert.equal(recap.metrics.nutritionSampleDays, 0);
    assert.equal(recap.metrics.avgProtein, null);
    assert.match(recap.summary, /not enough complete days for a protein claim/i);
    assert.doesNotMatch(JSON.stringify(recap), /protein.*below target/i);
  } finally {
    analysisSnapshotOverride = null;
  }
});


test('waist routes validate measurements, isolate users and support replay-safe creates', routeTestOptions, async () => {
  resetCalls();
  const payload = { readings: [33, 33.2], unit: 'in', method: 'navel_relaxed', loggedAt: '2026-09-08T01:00:00Z' };
  const options = { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Client-Mutation-Id': '13457567-2323-4123-8123-123456789abc', Origin: 'http://localhost:3000' }, body: JSON.stringify(payload) };
  const first = await request('/api/waist', options);
  const replay = await request('/api/waist', options);
  assert.equal(first.res.status, 200);
  assert.deepEqual(first.body, replay.body);
  assert.equal(calls.filter(c => c.name === 'saveWaistEntry').length, 1);
  assert.equal(latestCall('saveWaistEntry').payload.userId, fakeUser.id);
  assert.equal((await request('/api/waist', { method: 'POST', body: JSON.stringify({ ...payload, readings: [] }) })).res.status, 400);
  assert.equal((await request('/api/waist/999999', { method: 'PUT', body: JSON.stringify(payload) })).res.status, 404);
  assert.equal((await request('/api/waist/999999', { method: 'DELETE' })).res.status, 404);
  assert.equal((await request('/api/waist/-1', { method: 'DELETE' })).res.status, 400);
  await request('/api/waist?offset=50');
  assert.equal(latestCall('listWaistEntries').payload.options.timezone, fakeUser.timezone);
});


test('meal edits move all items with a validated optional timestamp', routeTestOptions, async () => {
  resetCalls();
  const body = { quantity: 1, unit: 'serving', name: 'Lunch' };
  const moved = await request('/api/meal-group/meal-group-id/scale', {
    method: 'PUT', body: JSON.stringify({ ...body, consumedAt: '2026-09-22T19:30:00-04:00' })
  });
  assert.equal(moved.res.status, 200);
  assert.equal(moved.body.updated, 2);
  assert.equal(latestCall('scaleMealGroup').payload.consumedAt, '2026-09-22T23:30:00.000Z');
  const legacy = await request('/api/meal-group/meal-group-id/scale', {
    method: 'PUT', body: JSON.stringify(body)
  });
  assert.equal(legacy.res.status, 200);
  assert.equal(latestCall('scaleMealGroup').payload.name, 'Lunch');
  assert.equal(latestCall('scaleMealGroup').payload.quantity, 1);
  assert.equal(latestCall('scaleMealGroup').payload.consumedAt, undefined);
  for (const consumedAt of ['', null, 'not-a-date', 123]) {
    const invalid = await request('/api/meal-group/meal-group-id/scale', {
      method: 'PUT', body: JSON.stringify({ ...body, consumedAt })
    });
    assert.equal(invalid.res.status, 400);
  }
  assert.equal(calls.filter(call => call.name === 'scaleMealGroup').length, 2);
  const missing = await request('/api/meal-group/missing/scale', {
    method: 'PUT', body: JSON.stringify({ ...body, consumedAt: '2026-09-22T23:30:00Z' })
  });
  assert.equal(missing.res.status, 404);
});

test('request logs omit OAuth codes, webhook verification tokens and other query values', routeTestOptions, async () => {
  const originalLog = console.log;
  const logs = [];
  console.log = (line) => logs.push(String(line));
  try {
    const response = await fetch(`${baseUrl}/version?code=synthetic-oauth-code&verification_token=synthetic-webhook-secret&notes=synthetic-private-note`);
    assert.equal(response.status, 200);
    await response.text();
    const requestLog = logs.map(line => { try { return JSON.parse(line); } catch { return {}; } })
      .find(line => line.event === 'http_request');
    assert.equal(requestLog.path, '/version');
    assert.doesNotMatch(logs.join('\n'), /synthetic-oauth-code|synthetic-webhook-secret|synthetic-private-note/);
  } finally {
    console.log = originalLog;
  }
});

test('copy to a chosen date replays the same atomic mutation once', routeTestOptions, async () => {
  resetCalls();
  const options = { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Client-Mutation-Id': '23457567-2323-4123-8123-123456789abc', Origin: 'http://localhost:3000' },
    body: JSON.stringify({ mealGroup: 'copy-date-meal', targetDay: '2026-10-24' }) };
  const first = await request('/api/entries/copy-to-today', options);
  const replay = await request('/api/entries/copy-to-today', options);
  assert.equal(first.res.status, 200); assert.equal(replay.res.status, 200);
  assert.equal(replay.res.headers.get('x-idempotent-replay'), 'true');
  assert.equal(calls.filter(call => call.name === 'copyEntriesToLocalDay').length, 1);
});

// ── GET /api/weekly-summary ──

const weeklySummaryToken = 'synthetic-weekly-summary-token';
const weeklySummaryTokenHash = require('node:crypto').createHash('sha256').update(weeklySummaryToken).digest('hex');

function withWeeklySummaryEnv(values, fn) {
  return async () => {
    const saved = {
      WEEKLY_SUMMARY_TOKEN_SHA256: process.env.WEEKLY_SUMMARY_TOKEN_SHA256,
      WEEKLY_SUMMARY_EMAIL: process.env.WEEKLY_SUMMARY_EMAIL
    };
    for (const [key, value] of Object.entries(values)) {
      if (value == null) delete process.env[key];
      else process.env[key] = value;
    }
    try {
      await fn();
    } finally {
      for (const [key, value] of Object.entries(saved)) {
        if (value == null) delete process.env[key];
        else process.env[key] = value;
      }
    }
  };
}

const weeklySummaryEnv = {
  WEEKLY_SUMMARY_TOKEN_SHA256: weeklySummaryTokenHash,
  WEEKLY_SUMMARY_EMAIL: 'Owner@Example.com'
};

async function weeklySummary(query, headers = {}) {
  const res = await fetch(`${baseUrl}/api/weekly-summary${query}`, { headers });
  const text = await res.text();
  let body = null;
  try { body = JSON.parse(text); } catch { body = text; }
  return { res, body };
}

const summaryAuth = { Authorization: `Bearer ${weeklySummaryToken}` };

test('weekly summary is a 404 until both env vars are set, even for a signed-in user', routeTestOptions, async () => {
  for (const env of [
    { WEEKLY_SUMMARY_TOKEN_SHA256: null, WEEKLY_SUMMARY_EMAIL: null },
    { WEEKLY_SUMMARY_TOKEN_SHA256: weeklySummaryTokenHash, WEEKLY_SUMMARY_EMAIL: '' },
    { WEEKLY_SUMMARY_TOKEN_SHA256: '', WEEKLY_SUMMARY_EMAIL: 'owner@example.com' },
    { WEEKLY_SUMMARY_TOKEN_SHA256: 'not-a-sha256', WEEKLY_SUMMARY_EMAIL: 'owner@example.com' }
  ]) {
    await withWeeklySummaryEnv(env, async () => {
      dbInvocations.length = 0;
      // LOCAL_AUTH_BYPASS is on here, so a normal session would otherwise apply.
      const { res, body } = await weeklySummary('?week=2026-11-02', summaryAuth);
      assert.equal(res.status, 404);
      assert.equal(body.error, 'API route not found.');
      assert.deepEqual(dbInvocations, []);
    })();
  }
});

test('weekly summary rejects missing, wrong and normal user tokens with 404', routeTestOptions, withWeeklySummaryEnv(weeklySummaryEnv, async () => {
  for (const headers of [
    {},
    { Authorization: 'Bearer ' },
    { Authorization: 'Bearer wrong-token' },
    { Authorization: weeklySummaryToken },
    { Authorization: `Basic ${weeklySummaryToken}` },
    { Authorization: `Bearer ${weeklySummaryTokenHash}` },
    { Authorization: 'Bearer normal-user-api-token' }
  ]) {
    dbInvocations.length = 0;
    resetCalls();
    const { res, body } = await weeklySummary('?week=2026-11-02', headers);
    assert.equal(res.status, 404, JSON.stringify(headers));
    assert.equal(body.error, 'API route not found.');
    // No api_token validation (it writes last_used_at), no session, no data read.
    assert.deepEqual(dbInvocations.filter((name) => name !== 'consumeRateLimit'), []);
    assert.equal(latestCall('getWeeklySummaryRows'), undefined);
  }
}));

test('weekly summary requires a calendar Monday', routeTestOptions, withWeeklySummaryEnv(weeklySummaryEnv, async () => {
  for (const query of ['', '?week=2026-11-03', '?week=2026-11-08', '?week=2026-02-30', '?week=2026-13-02',
    '?week=11/02/2026', '?week=2026-11-2', '?week=2026-11-02T00:00:00Z', '?week=2026-11-02&week=2026-11-09']) {
    dbInvocations.length = 0;
    const { res, body } = await weeklySummary(query, summaryAuth);
    assert.equal(res.status, 400, query);
    assert.deepEqual(body, { error: 'week must be a Monday (YYYY-MM-DD)' });
    assert.deepEqual(dbInvocations.filter((name) => name !== 'consumeRateLimit'), []);
  }
}));

test('weekly summary returns the collectMacros shape with no writes', routeTestOptions, withWeeklySummaryEnv(weeklySummaryEnv, async () => {
  weeklySummaryRows = {
    user: { id: 'owner-user', timezone: 'America/New_York' },
    totals: [
      { day: '2026-10-27', calories: 1949.6, protein: 110.5, carbs: 290, fat: 90, fiber: 12, fiber_known: 1, entries: 2 },
      { day: '2026-11-03', calories: 2050, protein: 125, carbs: 290, fat: 90, fiber: 12, fiber_known: 2, entries: 2 },
      { day: '2026-11-04', calories: 1800, protein: 120, carbs: 200, fat: 70, fiber: null, fiber_known: 0, entries: 1 }
    ],
    states: { '2026-10-27': 'complete', '2026-11-03': 'complete', '2026-11-04': 'partial', '2026-11-05': 'complete' },
    targets: { calories: 2000, protein: 140, fat: 70 },
    weights: [
      { day: '2026-10-28', weight: 181 },
      { day: '2026-11-03', weight: 179.6 },
      { day: '2026-11-05', weight: 179.2 }
    ],
    waists: [{ day: '2026-11-06', value_cm: 85.725, method: 'navel_relaxed' }],
    sleep: [
      { day: '2026-10-28', hours: 6.5 },
      { day: '2026-11-03', hours: 7.25 },
      { day: '2026-11-04', hours: 7.3 },
      { day: '2026-11-05', hours: 0 }
    ],
    health: [
      { day: '2026-10-28', metric: 'steps', value: 8000 },
      { day: '2026-10-28', metric: 'resting_heart_rate_bpm', value: 58 },
      { day: '2026-10-28', metric: 'hrv_sdnn_ms', value: 40 },
      { day: '2026-11-03', metric: 'steps', value: 10001 },
      { day: '2026-11-03', metric: 'active_energy_kcal', value: 512.4 },
      { day: '2026-11-03', metric: 'exercise_minutes', value: 31 },
      { day: '2026-11-03', metric: 'resting_heart_rate_bpm', value: 55.25 },
      { day: '2026-11-03', metric: 'hrv_sdnn_ms', value: 45.04 },
      { day: '2026-11-03', metric: 'vo2max_ml_kg_min', value: 41.26 },
      { day: '2026-11-04', metric: 'steps', value: 12000 },
      { day: '2026-11-04', metric: 'resting_heart_rate_bpm', value: 56 },
      { day: '2026-11-06', metric: 'vo2max_ml_kg_min', value: 41.84 },
      { day: '2026-10-28', metric: 'walking_running_distance_m', value: 4828 },
      { day: '2026-10-28', metric: 'heart_rate_avg_bpm', value: 75 },
      { day: '2026-11-03', metric: 'walking_running_distance_m', value: 8047 },
      { day: '2026-11-03', metric: 'flights_climbed', value: 10 },
      { day: '2026-11-03', metric: 'walking_speed_mps', value: 1.4 },
      { day: '2026-11-03', metric: 'walking_step_length_m', value: 0.74 },
      { day: '2026-11-03', metric: 'heart_rate_avg_bpm', value: 72 },
      { day: '2026-11-03', metric: 'heart_rate_min_bpm', value: 50 },
      { day: '2026-11-03', metric: 'respiratory_rate_brpm', value: 14.5 },
      { day: '2026-11-03', metric: 'oxygen_saturation_pct', value: 96.6 },
      { day: '2026-11-04', metric: 'walking_running_distance_m', value: 9656 },
      { day: '2026-11-04', metric: 'heart_rate_avg_bpm', value: 70 },
      { day: '2026-11-04', metric: 'heart_rate_min_bpm', value: 48 }
    ]
  };
  dbInvocations.length = 0;
  resetCalls();
  try {
    const { res, body } = await weeklySummary('?week=2026-11-02', {
      ...summaryAuth,
      Cookie: 'macro.sid=s%3Aanything'
    });
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /^application\/json/);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.equal(res.headers.get('set-cookie'), null);
    assert.equal(body.version, 1);
    assert.equal(body.app, 'macros');
    assert.deepEqual(body.week, { start: '2026-11-02', end: '2026-11-08' });
    assert.ok(!Number.isNaN(Date.parse(body.generatedAt)));
    assert.deepEqual(latestCall('getWeeklySummaryRows').payload, {
      email: 'Owner@Example.com',
      range: { startDay: '2026-10-26', endDay: '2026-11-08' }
    });
    // Only the rate limiter counter and the read-only snapshot.
    assert.deepEqual(dbInvocations, ['consumeRateLimit', 'getWeeklySummaryRows']);

    const data = body.data;
    assert.deepEqual(Object.keys(data), ['status', 'targets', 'current', 'previous', 'change']);
    assert.equal(data.status, 'ok');
    assert.deepEqual(data.targets, { calories: 2000, protein: 140, fiber: null, sleepHours: null });
    assert.deepEqual(Object.keys(data.current), ['days', 'loggedDays', 'completeDays', 'avgCalories', 'avgProtein',
      'avgFiber', 'weight', 'waistIn', 'alcohol', 'sleepNights', 'avgSleepHours', 'sleepScore', 'readinessScore', 'avgSteps', 'health']);
    // Oura slots stay null; Apple Health metrics are nested under health.
    assert.equal(data.current.avgSteps, null);
    assert.equal(data.current.readinessScore, null);
    assert.deepEqual(data.current.health, {
      daysWithData: 3,
      avgSteps: 11001,
      avgActiveEnergyKcal: 512,
      avgExerciseMinutes: 31,
      avgRestingHeartRate: 55.6, // (55.25 + 56) / 2 = 55.625
      avgHrvMs: 45,
      latestVo2Max: 41.8,
      avgDistanceMiles: 5.5, // (8047 + 9656) / 2 m
      avgFlightsClimbed: 10,
      avgWalkingSpeedMph: 3.1,
      avgHeartRateBpm: 71,
      avgLowestHeartRateBpm: 49,
      avgRespiratoryRate: 14.5,
      avgOxygenSaturationPct: 97
    });
    assert.deepEqual(data.previous.health, {
      daysWithData: 1,
      avgSteps: 8000,
      avgActiveEnergyKcal: null,
      avgExerciseMinutes: null,
      avgRestingHeartRate: 58,
      avgHrvMs: 40,
      latestVo2Max: null,
      avgDistanceMiles: 3,
      avgFlightsClimbed: null,
      avgWalkingSpeedMph: null,
      avgHeartRateBpm: 75,
      avgLowestHeartRateBpm: null,
      avgRespiratoryRate: null,
      avgOxygenSaturationPct: null
    });
    assert.equal(data.current.days.length, 7);
    assert.deepEqual(data.current.days[0], { date: '2026-11-02', state: 'unlogged', calories: null, protein: null, carbs: null, fat: null, fiber: null, alcoholKcal: null });
    assert.deepEqual(data.current.days[1], { date: '2026-11-03', state: 'complete', calories: 2050, protein: 125, carbs: 290, fat: 90, fiber: 12, alcoholKcal: 0 });
    // Rows from before the alcohol estimate carry no alcohol fields: zero, not an error.
    assert.deepEqual(data.current.alcohol, { days: 0, drinks: 0, kcal: 0 });
    assert.equal(data.current.days[2].state, 'partial');
    assert.equal(data.current.days[2].fiber, null); // fiber shown only with full coverage
    assert.equal(data.current.days[3].state, 'complete'); // explicit state without entries
    assert.equal(data.current.loggedDays, 2);
    assert.equal(data.current.completeDays, 1);
    assert.equal(data.current.avgCalories, 2050);
    assert.equal(data.current.avgFiber, 12);
    assert.deepEqual(data.current.weight, { count: 2, avg: 179.4 });
    assert.deepEqual(data.current.waistIn, { latest: 33.75, method: 'navel_relaxed', day: '2026-11-06' });
    assert.equal(data.current.sleepScore, null);
    assert.equal(data.current.sleepNights, 2); // zero-hour rows are not nights
    assert.equal(data.current.avgSleepHours, 7.3); // 7.275 rounds half up
    assert.equal(data.previous.avgSleepHours, 6.5);
    assert.equal('days' in data.previous, false);
    assert.equal(data.previous.avgCalories, 1950); // 1949.6 rounds half up
    assert.equal(data.previous.avgProtein, 111); // 110.5 rounds half up
    assert.equal(data.previous.avgFiber, null); // 1 of 2 entries had fiber
    assert.equal(data.previous.waistIn, null);
    assert.deepEqual(data.change, {
      avgCalories: 100, avgProtein: 14, weight: -1.6, avgSleepHours: 0.8, alcoholKcal: 0, sleepScore: null,
      health: { avgSteps: 3001, avgRestingHeartRate: -2.4, avgHrvMs: 5, avgDistanceMiles: 2.5, avgHeartRateBpm: -4 }
    });
  } finally {
    weeklySummaryRows = { user: null };
  }
}));

test('weekly summary reports an unknown email as no-account and hides internal errors', routeTestOptions, withWeeklySummaryEnv(weeklySummaryEnv, async () => {
  weeklySummaryRows = { user: null };
  const missing = await weeklySummary('?week=2026-11-02', summaryAuth);
  assert.equal(missing.res.status, 200);
  assert.deepEqual(missing.body.data, { status: 'no-account' });

  const originalRows = fakeDb.getWeeklySummaryRows;
  const originalError = console.error;
  console.error = () => {};
  weeklySummaryRows = null;
  fakeDb.getWeeklySummaryRows = async () => { throw new Error('relation "secret_table" does not exist'); };
  try {
    const failed = await weeklySummary('?week=2026-11-02', summaryAuth);
    assert.equal(failed.res.status, 500);
    assert.deepEqual(failed.body, { error: 'internal' });
  } finally {
    fakeDb.getWeeklySummaryRows = originalRows;
    console.error = originalError;
    weeklySummaryRows = { user: null };
  }
}));

test('weekly summary token is not accepted on other API routes and /api/v1 has no such route', routeTestOptions, withWeeklySummaryEnv(weeklySummaryEnv, async () => {
  dbInvocations.length = 0;
  resetCalls();
  const direct = await fetch(`${baseUrl}/api/v1/weekly-summary?week=2026-11-02`, { headers: summaryAuth });
  assert.equal(direct.status, 404);
  assert.equal(latestCall('getWeeklySummaryRows'), undefined);
  // On the normal API the summary token goes through ordinary api_token
  // validation, which does not know it.
  await fetch(`${baseUrl}/api/me`, { headers: summaryAuth });
  assert.ok(dbInvocations.includes('validateApiToken'));
  assert.equal(latestCall('getWeeklySummaryRows'), undefined);
}));

// ── GET /api/checkin-evidence ──

async function checkinEvidence(query, headers = {}) {
  const res = await fetch(`${baseUrl}/api/checkin-evidence${query}`, { headers });
  const text = await res.text();
  let body = null;
  try { body = JSON.parse(text); } catch { body = text; }
  return { res, body };
}

const evidenceQuery = '?start=2026-11-02&end=2026-11-08';

test('checkin evidence is a 404 until both weekly-summary env vars are set', routeTestOptions, async () => {
  for (const env of [
    { WEEKLY_SUMMARY_TOKEN_SHA256: null, WEEKLY_SUMMARY_EMAIL: null },
    { WEEKLY_SUMMARY_TOKEN_SHA256: weeklySummaryTokenHash, WEEKLY_SUMMARY_EMAIL: '' },
    { WEEKLY_SUMMARY_TOKEN_SHA256: '', WEEKLY_SUMMARY_EMAIL: 'owner@example.com' },
    { WEEKLY_SUMMARY_TOKEN_SHA256: 'not-a-sha256', WEEKLY_SUMMARY_EMAIL: 'owner@example.com' }
  ]) {
    await withWeeklySummaryEnv(env, async () => {
      dbInvocations.length = 0;
      const { res, body } = await checkinEvidence(evidenceQuery, summaryAuth);
      assert.equal(res.status, 404);
      assert.equal(body.error, 'API route not found.');
      assert.deepEqual(dbInvocations, []);
    })();
  }
});

test('checkin evidence rejects missing, wrong and normal user tokens with 404', routeTestOptions, withWeeklySummaryEnv(weeklySummaryEnv, async () => {
  for (const headers of [
    {},
    { Authorization: 'Bearer ' },
    { Authorization: 'Bearer wrong-token' },
    { Authorization: weeklySummaryToken },
    { Authorization: `Basic ${weeklySummaryToken}` },
    { Authorization: `Bearer ${weeklySummaryTokenHash}` },
    { Authorization: 'Bearer normal-user-api-token' }
  ]) {
    dbInvocations.length = 0;
    resetCalls();
    const { res, body } = await checkinEvidence(evidenceQuery, headers);
    assert.equal(res.status, 404, JSON.stringify(headers));
    assert.equal(body.error, 'API route not found.');
    assert.deepEqual(dbInvocations.filter((name) => name !== 'consumeRateLimit'), []);
    assert.equal(latestCall('getCheckinEvidenceRows'), undefined);
  }
}));

test('checkin evidence requires a valid 1-31 day range', routeTestOptions, withWeeklySummaryEnv(weeklySummaryEnv, async () => {
  for (const query of ['', '?start=2026-11-02', '?end=2026-11-08', '?start=2026-11-09&end=2026-11-08',
    '?start=2026-02-30&end=2026-03-02', '?start=2026-11-02&end=2026-13-01', '?start=11/02/2026&end=2026-11-08',
    '?start=2026-11-2&end=2026-11-08', '?start=2026-11-02T00:00:00Z&end=2026-11-08',
    '?start=2026-11-02&start=2026-11-03&end=2026-11-08', '?start=2026-10-01&end=2026-11-01']) {
    dbInvocations.length = 0;
    const { res, body } = await checkinEvidence(query, summaryAuth);
    assert.equal(res.status, 400, query);
    assert.deepEqual(body, { error: 'start and end must be YYYY-MM-DD dates with start <= end, spanning 1-31 days' });
    assert.deepEqual(dbInvocations.filter((name) => name !== 'consumeRateLimit'), []);
  }
  // Boundaries: a single day and exactly 31 days are accepted.
  checkinEvidenceRows = { user: null };
  for (const query of ['?start=2026-11-08&end=2026-11-08', '?start=2026-10-01&end=2026-10-31', '?start=2026-02-15&end=2026-03-17']) {
    const { res } = await checkinEvidence(query, summaryAuth);
    assert.equal(res.status, 200, query);
  }
}));

test('checkin evidence returns the detailed shape with no writes', routeTestOptions, withWeeklySummaryEnv(weeklySummaryEnv, async () => {
  checkinEvidenceRows = {
    user: { id: 'owner-user', timezone: 'America/Chicago' },
    entries: [{
      id: '41', item_name: 'Greek yogurt', quantity: 1, unit: 'cup', calories: 150, protein: 20, carbs: 9,
      fat: 4, fiber: null, consumed_at: new Date('2026-11-03T13:00:00Z'), localDate: '2026-11-03',
      meal_group: 'g-1', meal_name: 'Breakfast', source: 'manual', source_detail: 'internal-only', user_id: 'owner-user'
    }],
    nutritionDays: [{ localDate: '2026-11-03', state: 'complete' }],
    macroTargets: [{ macro: 'protein', target: 180, effective_date: '2026-01-01' }],
    weights: [{ id: '7', weight: 179.4, logged_at: new Date('2026-11-03T12:00:00Z'), localDate: '2026-11-03', source: 'healthkit', external_id: 'x' }],
    waists: [{ id: '3', readings: [33.5, 33.6], unit: 'in', method: 'navel_relaxed', value_cm: 85.2, notes: '', logged_at: new Date('2026-11-04T12:00:00Z'), localDate: '2026-11-04' }],
    checkins: [{ id: 'c-uuid', day: '2026-11-04', notes: 'felt good' }],
    photos: [{ id: 'p-uuid', checkin_id: 'c-uuid', view: 'front', day: '2026-11-04', object_key: 'secret/key.jpg' }],
    weightTargets: [{ target_weight: 172, target_date: '2027-06-01', effective_date: '2026-09-01' }],
    sleep: [{ id: '9', localDate: '2026-11-03', logged_at: new Date('2026-11-04T04:30:00Z'), duration_hours: 7.25, wake_ups: 1, source: 'healthkit', healthkit_metadata: { x: 1 } }]
  };
  dbInvocations.length = 0;
  resetCalls();
  try {
    const { res, body } = await checkinEvidence(evidenceQuery, { ...summaryAuth, Cookie: 'macro.sid=s%3Aanything' });
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /^application\/json/);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.equal(res.headers.get('set-cookie'), null);
    assert.deepEqual(Object.keys(body), ['version', 'app', 'range', 'timezone', 'generatedAt', 'data']);
    assert.equal(body.version, 1);
    assert.equal(body.app, 'macros');
    assert.deepEqual(body.range, { start: '2026-11-02', end: '2026-11-08' });
    assert.equal(body.timezone, 'America/Chicago');
    assert.ok(!Number.isNaN(Date.parse(body.generatedAt)));
    assert.deepEqual(latestCall('getCheckinEvidenceRows').payload, {
      email: 'Owner@Example.com',
      range: { startDay: '2026-11-02', endDay: '2026-11-08' }
    });
    assert.deepEqual(dbInvocations, ['consumeRateLimit', 'getCheckinEvidenceRows']);

    const data = body.data;
    assert.deepEqual(Object.keys(data), ['status', 'entries', 'nutritionDays', 'macroTargets', 'weights', 'waists',
      'checkins', 'photos', 'weightTargets', 'sleep']);
    assert.equal(data.status, 'ok');
    assert.deepEqual(data.entries, [{
      id: 41, item_name: 'Greek yogurt', quantity: 1, unit: 'cup', calories: 150, protein: 20, carbs: 9, fat: 4,
      fiber: null, consumed_at: '2026-11-03T13:00:00.000Z', localDate: '2026-11-03', meal_group: 'g-1', meal_name: 'Breakfast'
    }]);
    assert.deepEqual(data.nutritionDays, [{ localDate: '2026-11-03', state: 'complete' }]);
    assert.deepEqual(data.macroTargets, [{ macro: 'protein', target: 180, effective_date: '2026-01-01' }]);
    assert.deepEqual(data.weights, [{ id: 7, weight: 179.4, logged_at: '2026-11-03T12:00:00.000Z', localDate: '2026-11-03', source: 'healthkit' }]);
    assert.deepEqual(data.waists, [{ id: 3, readings: [33.5, 33.6], unit: 'in', method: 'navel_relaxed', value_cm: 85.2, notes: '', logged_at: '2026-11-04T12:00:00.000Z', localDate: '2026-11-04' }]);
    assert.deepEqual(data.checkins, [{ id: 'c-uuid', day: '2026-11-04', notes: 'felt good' }]);
    // Photo metadata only: object keys never leave the server.
    assert.deepEqual(data.photos, [{ id: 'p-uuid', checkin_id: 'c-uuid', view: 'front', day: '2026-11-04' }]);
    assert.doesNotMatch(JSON.stringify(body), /secret\/key|object_key|internal-only|healthkit_metadata|external_id|user_id/);
    assert.deepEqual(data.weightTargets, [{ target_weight: 172, target_date: '2027-06-01', effective_date: '2026-09-01' }]);
    assert.deepEqual(data.sleep, [{ id: 9, localDate: '2026-11-03', logged_at: '2026-11-04T04:30:00.000Z', durationHours: 7.25, wakeUps: 1, source: 'healthkit' }]);
  } finally {
    checkinEvidenceRows = { user: null };
  }
}));

test('checkin evidence reports no-account, row-limit and internal errors', routeTestOptions, withWeeklySummaryEnv(weeklySummaryEnv, async () => {
  checkinEvidenceRows = { user: null };
  const missing = await checkinEvidence(evidenceQuery, summaryAuth);
  assert.equal(missing.res.status, 200);
  assert.equal(missing.body.timezone, null);
  assert.deepEqual(missing.body.data, { status: 'no-account' });

  const originalRows = fakeDb.getCheckinEvidenceRows;
  const originalError = console.error;
  console.error = () => {};
  try {
    fakeDb.getCheckinEvidenceRows = async () => {
      const error = new Error('checkin evidence entries exceeds 5000 rows');
      error.code = 'checkin_evidence_row_limit';
      throw error;
    };
    const tooMany = await checkinEvidence(evidenceQuery, summaryAuth);
    assert.equal(tooMany.res.status, 500);
    assert.equal(tooMany.res.headers.get('cache-control'), 'no-store');
    assert.deepEqual(tooMany.body, { error: 'too-many-rows' });

    fakeDb.getCheckinEvidenceRows = async () => { throw new Error('relation "secret_table" does not exist'); };
    const failed = await checkinEvidence(evidenceQuery, summaryAuth);
    assert.equal(failed.res.status, 500);
    assert.deepEqual(failed.body, { error: 'internal' });
  } finally {
    fakeDb.getCheckinEvidenceRows = originalRows;
    console.error = originalError;
  }
}));

test('checkin evidence is not mounted under /api/v1', routeTestOptions, withWeeklySummaryEnv(weeklySummaryEnv, async () => {
  resetCalls();
  const direct = await fetch(`${baseUrl}/api/v1/checkin-evidence${evidenceQuery}`, { headers: summaryAuth });
  assert.equal(direct.status, 404);
  assert.equal(latestCall('getCheckinEvidenceRows'), undefined);
}));

// ── Apple Health daily metrics ──

function isoDayOffset(days) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

async function setHealthKitAccess(readById) {
  const access = await request('/api/integrations/access');
  const healthKit = access.body.sources.find((source) => source.id === 'healthkit');
  return request('/api/integrations/healthkit/access', {
    method: 'PUT',
    body: JSON.stringify({
      dataTypes: healthKit.dataTypes.map((dataType) => ({
        id: dataType.id, readEnabled: readById[dataType.id] === true, writeEnabled: false
      }))
    })
  });
}

const legacyHealthKitIds = ['workouts', 'weight', 'sleep', 'sexual_activity'];

test('optional Activity and Heart access is off when missing and survives older-client replacements', routeTestOptions, async () => {
  await fakeDb.deleteIntegrationDataPermissions(fakeUser.id, 'healthkit');
  // Older builds send only the required types; that is a complete selection.
  const legacy = await request('/api/integrations/healthkit/access', {
    method: 'PUT',
    body: JSON.stringify({ dataTypes: legacyHealthKitIds.map((id) => ({
      id, readEnabled: id === 'sleep', writeEnabled: false
    })) })
  });
  assert.equal(legacy.res.status, 200);
  assert.equal(legacy.body.configurationRequired, false);
  const activity = legacy.body.dataTypes.find((dataType) => dataType.id === 'activity');
  const heart = legacy.body.dataTypes.find((dataType) => dataType.id === 'heart');
  assert.equal(activity.optional, true);
  // Unset optional types are sent as an explicit Off: App Store 1.3/1.4 treat a
  // data type without a selection as "needs review" and stop all Apple Health sync.
  assert.deepEqual(activity.selection, { readEnabled: false, writeEnabled: false });
  assert.deepEqual(heart.selection, { readEnabled: false, writeEnabled: false });
  assert.equal(legacy.body.dataTypes.every((dataType) => dataType.selection), true,
    'every data type carries a selection once the required types are chosen');
  assert.equal(activity.write.supported, false);
  assert.match(activity.write.disabledReason, /doesn't write them back/);
  assert.match(heart.detail, /VO₂ max/);
  assert.equal(legacy.body.dataTypes.find((dataType) => dataType.id === 'sleep').optional, false);
  assert.equal(await fakeDb.isIntegrationDataAccessEnabled(fakeUser.id, 'healthkit', 'activity', 'read'), false);

  const enabled = await setHealthKitAccess({ sleep: true, activity: true, heart: false });
  assert.equal(enabled.res.status, 200);
  assert.deepEqual(enabled.body.dataTypes.find((dataType) => dataType.id === 'activity').selection,
    { readEnabled: true, writeEnabled: false });
  assert.deepEqual(enabled.body.dataTypes.find((dataType) => dataType.id === 'heart').selection,
    { readEnabled: false, writeEnabled: false });

  // A later older-client replacement keeps the stored optional choices.
  const replay = await request('/api/integrations/healthkit/access', {
    method: 'PUT',
    body: JSON.stringify({ dataTypes: legacyHealthKitIds.map((id) => ({
      id, readEnabled: false, writeEnabled: false
    })) })
  });
  assert.equal(replay.res.status, 200);
  assert.equal(await fakeDb.isIntegrationDataAccessEnabled(fakeUser.id, 'healthkit', 'activity', 'read'), true);
  assert.equal(await fakeDb.isIntegrationDataAccessEnabled(fakeUser.id, 'healthkit', 'sleep', 'read'), false);

  const writeRejected = await request('/api/integrations/healthkit/access', {
    method: 'PUT',
    body: JSON.stringify({ dataTypes: [
      ...legacyHealthKitIds.map((id) => ({ id, readEnabled: false, writeEnabled: false })),
      { id: 'heart', readEnabled: true, writeEnabled: true }
    ] })
  });
  assert.equal(writeRejected.res.status, 400);
  assert.match(writeRejected.body.error, /heart write access is not supported/);
  await setHealthKitAccess({});
});

test('health metrics import rejects cross-site and source-less cookie requests', routeTestOptions, async () => {
  const body = JSON.stringify({ source: 'healthkit', days: [{ date: isoDayOffset(-1), metric: 'steps', value: 1 }] });
  for (const headers of [{ Origin: 'https://evil.example' }, { Referer: 'https://evil.example/page' }, {}]) {
    const res = await fetch(`${baseUrl}/api/health-metrics`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body });
    assert.equal(res.status, 403, JSON.stringify(headers));
    assert.equal((await res.json()).error, 'Forbidden request origin.');
  }
});

test('health metrics import enforces per-group read access, validates, and upserts', routeTestOptions, async () => {
  healthMetricRows.clear();
  healthMetricsAvailable = true;
  const today = isoDayOffset(0);
  const yesterday = isoDayOffset(-1);
  const post = (body) => request('/api/health-metrics', { method: 'POST', body: JSON.stringify(body) });
  const days = [
    { date: yesterday, metric: 'steps', value: 9000, sampleCount: 120 },
    { date: yesterday, metric: 'resting_heart_rate_bpm', value: 57.5 },
    { date: today, metric: 'steps', value: 4000 }
  ];

  await setHealthKitAccess({});
  const blocked = await post({ source: 'healthkit', days });
  assert.equal(blocked.res.status, 403);
  assert.equal(blocked.body.error, 'Enable Apple Health Activity or Heart read access before importing.');

  await setHealthKitAccess({ activity: true });
  resetCalls();
  const partial = await post({ source: 'healthkit', days });
  assert.equal(partial.res.status, 200);
  assert.deepEqual(partial.body, { upserted: 2, skipped: 1, unsupportedMetrics: [] });
  const upsert = latestCall('upsertHealthDailyMetrics').payload;
  assert.deepEqual(upsert.items.map((item) => item.metric), ['steps', 'steps']);
  assert.equal(upsert.items[0].externalId, `steps:${yesterday}`);
  assert.equal(upsert.items[0].sampleCount, 120);
  const audits = calls.filter((call) => call.name === 'logAudit' && call.payload.entityType === 'health_daily_metrics');
  assert.equal(audits.length, 1);
  assert.deepEqual(audits[0].payload.details, { upserted: 2, skipped: 1, groups: ['activity'] });

  // The device recomputes whole days: the latest value wins.
  await setHealthKitAccess({ activity: true, heart: true });
  const latest = await post({ source: 'healthkit', days: [{ date: yesterday, metric: 'steps', value: 9500 }, ...days.slice(1)] });
  assert.deepEqual(latest.body, { upserted: 3, skipped: 0, unsupportedMetrics: [] });

  const week = await request('/api/health-metrics?scope=week&tz=UTC');
  assert.equal(week.res.status, 200);
  assert.equal(week.body.scope, 'week');
  assert.equal(week.body.enabled, true);
  assert.deepEqual(week.body.days, [
    { ...EMPTY_HEALTH_DAY, day: yesterday, steps: 9500, restingHeartRate: 57.5 },
    { ...EMPTY_HEALTH_DAY, day: today, steps: 4000 }
  ]);
  assert.deepEqual(week.body.summary.current, {
    ...EMPTY_HEALTH_SUMMARY, daysWithData: 2, avgSteps: 6750, avgRestingHeartRate: 57.5
  });
  assert.equal(week.body.summary.previous.daysWithData, 0);
  assert.deepEqual(latestCall('listHealthDailyMetrics').payload.range, { startDay: isoDayOffset(-13), endDay: today });

  for (const invalid of [
    {},
    { source: 'oura', days },
    { source: 'healthkit', days: [] },
    { source: 'healthkit', days: Array.from({ length: 1001 }, () => days[0]) },
    { source: 'healthkit', days: [{ ...days[0], metric: 'daily_activity' }] },
    { source: 'healthkit', days: [{ ...days[0], value: -1 }] },
    { source: 'healthkit', days: [{ ...days[0], value: 250001 }] },
    { source: 'healthkit', days: [{ ...days[0], value: '9000' }] },
    { source: 'healthkit', days: [{ ...days[0], sampleCount: 1.5 }] },
    { source: 'healthkit', days: [{ ...days[0], date: isoDayOffset(2) }] },
    { source: 'healthkit', days: [{ ...days[0], date: isoDayOffset(-401) }] },
    { source: 'healthkit', days: [{ ...days[0], date: '2026-02-30' }] }
  ]) {
    const rejected = await post(invalid);
    assert.equal(rejected.res.status, 400, JSON.stringify(invalid).slice(0, 120));
  }
  const tomorrow = await post({ source: 'healthkit', days: [{ date: isoDayOffset(1), metric: 'steps', value: 10 }] });
  assert.equal(tomorrow.res.status, 200);
  healthMetricRows.clear();
  await setHealthKitAccess({});
});

test('health metrics on the production v3 structure skip newer ids; v4 accepts and reports them', routeTestOptions, async () => {
  healthMetricRows.clear();
  const yesterday = isoDayOffset(-1);
  const post = (days) => request('/api/health-metrics', { method: 'POST', body: JSON.stringify({ source: 'healthkit', days }) });
  const newDays = [
    { date: yesterday, metric: 'walking_running_distance_m', value: 6437.4, sampleCount: 2 },
    { date: yesterday, metric: 'flights_climbed', value: 12 },
    { date: yesterday, metric: 'walking_speed_mps', value: 1.37 },
    { date: yesterday, metric: 'walking_step_length_m', value: 0.74 },
    { date: yesterday, metric: 'heart_rate_avg_bpm', value: 68.4, sampleCount: 900 },
    { date: yesterday, metric: 'heart_rate_min_bpm', value: 47 },
    { date: yesterday, metric: 'respiratory_rate_brpm', value: 14.2 },
    { date: yesterday, metric: 'oxygen_saturation_pct', value: 96.5 }
  ];
  try {
    await setHealthKitAccess({ activity: true, heart: true });
    healthMetricsAvailable = 3;
    resetCalls();
    const legacy = await post([{ date: yesterday, metric: 'steps', value: 8000 }, ...newDays]);
    assert.equal(legacy.res.status, 200);
    assert.deepEqual(legacy.body, {
      upserted: 1,
      skipped: 8,
      unsupportedMetrics: ['flights_climbed', 'heart_rate_avg_bpm', 'heart_rate_min_bpm', 'oxygen_saturation_pct',
        'respiratory_rate_brpm', 'walking_running_distance_m', 'walking_speed_mps', 'walking_step_length_m']
    });
    assert.deepEqual(latestCall('upsertHealthDailyMetrics').payload.items.map((item) => item.metric), ['steps']);
    const audit = calls.filter((call) => call.name === 'logAudit' && call.payload.entityType === 'health_daily_metrics').at(-1);
    assert.equal(audit.payload.details.skipped, 8);
    assert.equal(audit.payload.details.unsupportedMetrics.length, 8);
    // Only newer ids: nothing is written, never a 500.
    resetCalls();
    const onlyNew = await post(newDays);
    assert.equal(onlyNew.res.status, 200);
    assert.deepEqual([onlyNew.body.upserted, onlyNew.body.skipped], [0, 8]);
    assert.equal(latestCall('upsertHealthDailyMetrics'), undefined);
    // Group read access still applies before the schema filter.
    await setHealthKitAccess({ activity: true });
    const heartOff = await post(newDays);
    assert.deepEqual(heartOff.body, { upserted: 0, skipped: 8, unsupportedMetrics: [
      'flights_climbed', 'walking_running_distance_m', 'walking_speed_mps', 'walking_step_length_m'] });

    // After db:migrate:health-metrics-v2.
    await setHealthKitAccess({ activity: true, heart: true });
    healthMetricsAvailable = true;
    const migrated = await post(newDays);
    assert.deepEqual(migrated.body, { upserted: 8, skipped: 0, unsupportedMetrics: [] });
    const week = await request('/api/health-metrics?scope=week&tz=UTC');
    assert.deepEqual(week.body.days, [{
      ...EMPTY_HEALTH_DAY, day: yesterday, steps: 8000, walkingRunningDistanceM: 6437, flightsClimbed: 12,
      walkingSpeedMps: 1.37, walkingStepLengthM: 0.74, heartRateAvgBpm: 68.4, heartRateMinBpm: 47,
      respiratoryRateBrpm: 14.2, oxygenSaturationPct: 96.5
    }]);
    assert.deepEqual(week.body.summary.current, {
      ...EMPTY_HEALTH_SUMMARY, daysWithData: 1, avgSteps: 8000, avgWalkingRunningDistanceM: 6437,
      avgFlightsClimbed: 12, avgWalkingSpeedMps: 1.37, avgWalkingStepLengthM: 0.74, avgHeartRateAvgBpm: 68.4,
      avgHeartRateMinBpm: 47, lowestHeartRateMinBpm: 47, avgRespiratoryRateBrpm: 14.2, avgOxygenSaturationPct: 96.5
    });
    // HealthKit's 0-1 oxygen fraction must be converted on the device.
    const fraction = await post([{ date: yesterday, metric: 'oxygen_saturation_pct', value: 0.97 }]);
    assert.equal(fraction.res.status, 400);
  } finally {
    healthMetricsAvailable = true;
    healthMetricRows.clear();
    await setHealthKitAccess({});
  }
});

test('health metrics stay off until the optional table is migrated', routeTestOptions, async () => {
  healthMetricsAvailable = false;
  try {
    await setHealthKitAccess({ activity: true, heart: true });
    resetCalls();
    const read = await request('/api/v1/health-metrics?scope=month');
    assert.equal(read.res.status, 200);
    assert.equal(read.body.enabled, false);
    assert.equal(read.body.scope, 'month');
    assert.deepEqual(read.body.days, []);
    assert.equal(read.body.summary.current.daysWithData, 0);
    assert.equal(latestCall('listHealthDailyMetrics'), undefined);
    const write = await request('/api/v1/health-metrics', {
      method: 'POST',
      body: JSON.stringify({ source: 'healthkit', days: [{ date: isoDayOffset(0), metric: 'steps', value: 10 }] })
    });
    assert.equal(write.res.status, 503);
    assert.equal(latestCall('upsertHealthDailyMetrics'), undefined);
  } finally {
    healthMetricsAvailable = true;
    await setHealthKitAccess({});
  }
});
