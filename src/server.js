const { fiberValue, scaleFiber } = require('./fiber');
const { buildRecovery } = require('./recovery');
// --- Macro Tracker Server ---
// Last Deployed: 2026-04-03
require('dotenv').config();

const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const compression = require('compression');
const express = require('express');
const session = require('express-session');
const passport = require('passport');
const { Strategy: GoogleStrategy } = require('passport-google-oauth20');
const { createStructuredJson, hasAiApiKey } = require('./ai-client');
const Stripe = require('stripe');
const appleSignin = require('apple-signin-auth');
const heicConvert = require('heic-convert');
const {
  getPool,
  checkDatabaseHealth,
  upsertUser,
  getUserAccountControls,
  listAdminAccounts,
  updateAdminAccountControls,
  updateUserPreferences,
  getProviderUserId,
  logAudit,
  logClientDiagnostic,
  listClientDiagnostics,
  loadWebSession,
  saveWebSession,
  touchWebSession,
  destroyWebSession,
  clearWebSessions,
  countWebSessions,
  listStoredWebSessions,
  listUserWebSessions,
  deleteUserWebSession,
  consumeRateLimit,
  runClientMutation,
  addEntries,
  copyEntriesForLocalDay,
  copyEntriesToLocalDay,
  updateEntry,
  deleteEntry,
  scaleMealGroup,
  combineEntries,
  splitMealGroup,
  removeFromMealGroup,
  addSavedItem,
  updateSavedItem,
  deleteSavedItem,
  listSavedItems,
  addStarterQuickAdds,
  quickAddFromSaved,
  applyFoodCorrections,
  claimLegacyData,
  getDashboard,
  getDailyTotals,
  getNutritionDayCompleteness,
  listNutritionDayCompleteness,
  setNutritionDayCompleteness,
  getMacroTargets,
  getMacroTargetHistory,
  setMacroTarget,
  saveWaistEntry,
  listWaistEntries,
  deleteWaistEntry,
  addWeightEntry,
  updateWeightEntry,
  deleteWeightEntry,
  listWeightEntries,
  getWeightTarget,
  setWeightTarget,
  clearWeightTarget,
  addWorkoutEntry,
  updateWorkoutEntry,
  deleteWorkoutEntry,
  listWorkoutEntries,
  addSexualActivityEntry,
  updateSexualActivityEntry,
  deleteSexualActivityEntry,
  listSexualActivityEntries,
  addSleepEntry,
  updateSleepEntry,
  deleteSleepEntry,
  listSleepEntries,
  getAnalysisSnapshot,
  saveAnalysisReport,
  getLatestAnalysisReport,
  createApiToken,
  validateApiToken,
  listApiTokens,
  deleteApiToken,
  rotateApiToken,
  revokeAllCredentials,
  getApiTokenPolicy,
  listCoachDismissals,
  upsertCoachDismissals,
  deleteCoachDismissals,
  listIntegrationDataPermissions,
  replaceIntegrationDataPermissions,
  deleteIntegrationDataPermissions,
  isIntegrationDataAccessEnabled,
  createOuraOauthState,
  consumeOuraOauthState,
  getOuraConnection,
  getOuraConnectionByProviderUserId,
  upsertOuraConnection,
  rotateOuraConnectionTokens,
  updateOuraConnection,
  listActiveOuraConnections,
  upsertOuraDocument,
  deleteOuraDocument,
  reconcileOuraDocuments,
  listOuraDocuments,
  getOuraAcceptanceEvidence,
  annotateOuraSleep,
  ignoreOuraSleep,
  upsertOuraWebhookSubscription,
  listOuraWebhookSubscriptions,
  deleteOuraConnection,
  exportUserData,
  deleteUserAccount,
  runDataRetentionCleanup,
  receiveWebhookEvent,
  claimWebhookEvents,
  markWebhookEventProcessed,
  markWebhookEventFailed,
  retryWebhookEvent,
  getWebhookOperationsSummary,
  getPlanLimits,
  getSubscription,
  upsertSubscription,
  getSubscriptionByStripeCustomerId,
  applyStripeBillingEvent,
  listStripeSubscriptionsForReconciliation,
  consumeDailyUsage,
  getWeeklySummaryRows,
  getCheckinEvidenceRows,
  isHealthMetricsAvailable,
  healthMetricIdsAccepted,
  upsertHealthDailyMetrics,
  listHealthDailyMetrics
} = require('./db');
const {
  buildHealthMetricsResponse,
  healthMetricsWindow,
  normalizeHealthMetricsPayload
} = require('./health-metrics');
const { parseMealText, parseWorkoutText } = require('./parser');
const { estimateWorkoutCalories } = require('./workout-calories');
const { scaleMealUnitRows } = require('./meal-normalizer');
const { buildTodaySummary } = require('./today-summary');
const {
  isExplicitlyCompleteDay,
  summarizeDayCompleteness
} = require('./day-completeness');
const { createClientMutationMiddleware } = require('./idempotency');
const { PostgresSessionStore } = require('./postgres-session-store');
const { sanitizeClientDiagnostic } = require('./client-diagnostics');
const { requestLogPath } = require('./request-log');
const { DATA_INVENTORY_VERSION, retentionInventory } = require('./data-inventory');
const { createWebhookWorker } = require('./webhook-inbox');
const {
  buildStripeWebhookReceipt,
  createStripeWebhookHandler,
  subscriptionMetadataUserId
} = require('./stripe-webhooks');
const { buildOuraWebhookReceipt, createOuraService } = require('./oura');
const { createWeeklySummaryRoute } = require('./weekly-summary');
const { createCheckinEvidenceRoute } = require('./checkin-evidence');
const {
  SOURCE_IDS,
  buildSourceAccess,
  normalizeAccessSelection
} = require('./integration-access');
const packageJson = require('../package.json');

const app = express();
// Quick Add waits for the page script and the saved items, which shrink to about
// a quarter. Sign-in responses carry tokens, so they stay uncompressed.
app.use(compression({ filter: (req, res) => !req.path.startsWith('/auth') && compression.filter(req, res) }));
const port = Number(process.env.PORT) || 3000;
const BUILD_HASH_DIGITS = 7;
const MAX_MEAL_PARSE_IMAGES = 4;
const MAX_MEAL_PARSE_IMAGE_BYTES = 6 * 1024 * 1024;
const RETENTION_CLEANUP_INTERVAL_MS = 24 * 60 * 60 * 1000;
let retentionCleanupTimer = null;
let retentionCleanupState = {
  ok: null,
  inventoryVersion: DATA_INVENTORY_VERSION,
  lastCompletedAt: null,
  lastDeletedTotal: null,
  lastErrorAt: null,
  policy: Object.fromEntries(
    retentionInventory().map((item) => [item.table, { ...item.retention }])
  )
};

function formatBuildIdentifier(build) {
  const value = String(build || '').trim();
  if (/^[0-9a-f]{8,40}$/i.test(value)) {
    return value.slice(0, BUILD_HASH_DIGITS);
  }
  return value;
}

app.disable('x-powered-by');
app.set('trust proxy', parsePositiveIntegerEnv('TRUST_PROXY_HOPS', 1));
const appBuild = formatBuildIdentifier(process.env.APP_BUILD || process.env.GITHUB_SHA || 'local');
const startedAtIso = new Date().toISOString();

const scriptPath = path.join(process.cwd(), 'public', 'script.js');
const scriptHash = crypto
  .createHash('md5')
  .update(fs.readFileSync(scriptPath))
  .digest('hex')
  .slice(0, 8);
const indexHtmlRaw = fs.readFileSync(path.join(process.cwd(), 'public', 'index.html'), 'utf8');
const indexHtml = indexHtmlRaw.replace('src="/script.js"', `src="/script.js?v=${scriptHash}"`);
const adminScriptPath = path.join(process.cwd(), 'public', 'admin.js');
const adminScriptHash = crypto
  .createHash('md5')
  .update(fs.readFileSync(adminScriptPath))
  .digest('hex')
  .slice(0, 8);
const adminHtmlRaw = fs.readFileSync(path.join(process.cwd(), 'public', 'admin.html'), 'utf8');
const adminHtml = adminHtmlRaw.replace('src="/admin.js"', `src="/admin.js?v=${adminScriptHash}"`);
const isProduction = process.env.NODE_ENV === 'production';

const sessionSecret = process.env.SESSION_SECRET || 'dev-session-secret-change-me';
const googleClientId = process.env.GOOGLE_CLIENT_ID || '';
const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET || '';
const defaultGoogleIOSClientId = '1018348991868-nbg9k2aht11942u6es07t564bgahd0er.apps.googleusercontent.com';
const googleIOSClientId = process.env.GOOGLE_IOS_CLIENT_ID || defaultGoogleIOSClientId;
const oauthCallbackUrl =
  process.env.GOOGLE_CALLBACK_URL || `http://localhost:${port}/auth/google/callback`;

const appleClientId = process.env.APPLE_CLIENT_ID || ''; // Service ID (e.g. com.macroflow.web)
const appleTeamId = process.env.APPLE_TEAM_ID || '';
const appleKeyId = process.env.APPLE_KEY_ID || '';
const applePrivateKey = (process.env.APPLE_PRIVATE_KEY || '').replace(/\\n/g, '\n');
const appleRedirectUri = process.env.APPLE_REDIRECT_URI || `${process.env.APP_BASE_URL || `http://localhost:${port}`}/auth/apple/callback`;
const defaultAppleBundleId = 'com.dailymacros.app';
const appleBundleId = process.env.APPLE_BUNDLE_ID || defaultAppleBundleId; // iOS app bundle ID

function parseBooleanEnv(name, fallbackValue = false) {
  const normalized = String(process.env[name] || '').trim().toLowerCase();
  if (normalized === 'true') return true;
  if (normalized === 'false') return false;
  return fallbackValue;
}

function parseCsvSet(value) {
  return new Set(
    String(value || '')
      .split(',')
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean)
  );
}

const localAuthBypassEnabled = !isProduction && parseBooleanEnv('LOCAL_AUTH_BYPASS', false);
const localDevUser = !isProduction
  ? {
      id: String(process.env.LOCAL_DEV_USER_ID || 'local-dev-user'),
      name: String(process.env.LOCAL_DEV_USER_NAME || 'Local Preview User'),
      email: String(process.env.LOCAL_DEV_USER_EMAIL || 'local-preview@example.com'),
      picture: null,
      provider: 'local-dev'
    }
  : null;
const localAuthBypassUser = localAuthBypassEnabled ? localDevUser : null;
const adminEmails = parseCsvSet(process.env.ADMIN_EMAILS);
const adminUserIds = parseCsvSet(process.env.ADMIN_USER_IDS);

if (isProduction && sessionSecret === 'dev-session-secret-change-me') {
  throw new Error('SESSION_SECRET must be set to a strong value in production.');
}

function parsePositiveIntegerEnv(name, fallbackValue) {
  const raw = Number(process.env[name]);
  if (!Number.isFinite(raw) || raw <= 0) {
    return fallbackValue;
  }
  return Math.floor(raw);
}

function normalizeGoogleTokenBoolean(value) {
  return value === true || String(value).toLowerCase() === 'true';
}

function verifiedTokenEmail(payload) {
  if (!payload?.email || !normalizeGoogleTokenBoolean(payload.email_verified)) {
    return null;
  }
  return String(payload.email);
}

function getAllowedOrigins() {
  const origins = new Set();
  const appBaseUrl = String(process.env.APP_BASE_URL || '').trim();
  if (appBaseUrl) {
    try {
      origins.add(new URL(appBaseUrl).origin);
    } catch (error) {
      // Ignore invalid APP_BASE_URL values.
    }
  }
  if (!isProduction) {
    origins.add(`http://localhost:${port}`);
    origins.add(`http://127.0.0.1:${port}`);
  }
  return origins;
}

const allowedOrigins = getAllowedOrigins();

function createRequestId() {
  return crypto.randomUUID ? crypto.randomUUID() : crypto.randomBytes(16).toString('hex');
}

function logJson(level, event, fields = {}) {
  const payload = {
    level,
    event,
    ...fields
  };
  const line = JSON.stringify(payload);
  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.log(line);
  }
}

function safeErrorMessage(error) {
  return String(error?.message || error || 'Unknown error').slice(0, 500);
}

function logServerError(req, error, context = {}) {
  logJson('error', 'server_error', {
    requestId: req?.requestId,
    method: req?.method,
    path: requestLogPath(req),
    message: safeErrorMessage(error),
    ...context
  });
}

function sendError(req, res, status, message, error) {
  if (status >= 500 && error) {
    logServerError(req, error, { status });
  }
  const body = { error: message };
  if (req?.requestId) {
    body.requestId = req.requestId;
  }
  return res.status(status).json(body);
}

const ouraService = createOuraService({
  db: {
    createOuraOauthState,
    consumeOuraOauthState,
    getOuraConnection,
    getOuraConnectionByProviderUserId,
    upsertOuraConnection,
    rotateOuraConnectionTokens,
    updateOuraConnection,
    listActiveOuraConnections,
    upsertOuraDocument,
    deleteOuraDocument,
    reconcileOuraDocuments,
    listOuraDocuments,
    upsertOuraWebhookSubscription,
    listOuraWebhookSubscriptions,
    deleteOuraConnection,
    listIntegrationDataPermissions,
    deleteIntegrationDataPermissions
  },
  logger: logJson
});

app.use((req, res, next) => {
  const incoming = String(req.get('x-request-id') || '').trim();
  req.requestId = /^[a-zA-Z0-9._:-]{8,128}$/.test(incoming) ? incoming : createRequestId();
  res.setHeader('X-Request-Id', req.requestId);
  next();
});

app.use((req, res, next) => {
  const json = res.json.bind(res);
  res.json = (body) => {
    if (body && typeof body === 'object' && !Array.isArray(body) && body.error && !body.requestId) {
      body.requestId = req.requestId;
    }
    return json(body);
  };
  next();
});

app.use((req, res, next) => {
  const startedAt = Date.now();
  res.on('finish', () => {
    logJson(res.statusCode >= 500 ? 'error' : 'info', 'http_request', {
      requestId: req.requestId,
      method: req.method,
      path: requestLogPath(req),
      status: res.statusCode,
      durationMs: Date.now() - startedAt,
      userId: req.user?.id || null
    });
  });
  next();
});

function securityHeaders(req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: https:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'");
  if (isProduction) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
}

function isAllowedSource(rawSource, req) {
  if (!rawSource) return true;
  try {
    const origin = new URL(rawSource).origin;
    if (allowedOrigins.size > 0 && allowedOrigins.has(origin)) {
      return true;
    }
    const host = req.get('host');
    if (host && origin === `${req.protocol}://${host}`) {
      return true;
    }
    return false;
  } catch (error) {
    return false;
  }
}

function enforceStateChangingSource(req, res, next) {
  const method = String(req.method || '').toUpperCase();
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
    return next();
  }

  if (req.authMode === 'bearer') {
    return next();
  }

  const origin = req.get('origin');
  const referer = req.get('referer');
  const source = origin || referer || '';
  if (!source || !isAllowedSource(source, req)) {
    return sendError(req, res, 403, 'Forbidden request origin.');
  }
  return next();
}

const enforceApiSource = enforceStateChangingSource;

// ── Per-user rate limiting (falls back to IP for unauthenticated requests) ──

function createRateLimiter({ windowMs, maxRequests }) {
  return async (req, res, next) => {
    const identity = req.user && req.user.id ? `user:${req.user.id}` : `ip:${req.ip}`;
    const scope = `${req.baseUrl}${req.path}`;
    const bucketKey = crypto
      .createHash('sha256')
      .update(`${identity}\n${scope}`)
      .digest('hex');

    try {
      const current = await consumeRateLimit(bucketKey, windowMs);
      if (current.count <= maxRequests) {
        return next();
      }

      const retryAfterSeconds = Math.ceil(
        (new Date(current.expiresAt).getTime() - Date.now()) / 1000
      );
      res.setHeader('Retry-After', String(Math.max(retryAfterSeconds, 1)));
      return sendError(req, res, 429, 'Too many requests. Please retry shortly.');
    } catch (error) {
      logServerError(req, error, {
        status: 503,
        category: 'shared_rate_limit',
        scope
      });
      if (req.originalUrl && req.originalUrl.startsWith('/api/')) {
        return sendError(req, res, 503, 'Request controls are temporarily unavailable.');
      }
      return res.status(503).type('text').send('Request controls are temporarily unavailable.');
    }
  };
}

app.use(securityHeaders);



passport.serializeUser((user, done) => done(null, String(user.id)));
passport.deserializeUser(async (userId, done) => {
  try {
    const user = await getUserAccountControls(String(userId || ''));
    return done(null, user || false);
  } catch (error) {
    return done(error);
  }
});

if (googleClientId && googleClientSecret) {
  passport.use(
    new GoogleStrategy(
      {
        clientID: googleClientId,
        clientSecret: googleClientSecret,
        callbackURL: oauthCallbackUrl,
        // Passport chooses its state store at construction, not per request.
        state: true
      },
      (accessToken, refreshToken, profile, done) => {
        const email = profile.emails && profile.emails[0] ? profile.emails[0].value : null;
        const picture = profile.photos && profile.photos[0] ? profile.photos[0].value : null;

        return done(null, {
          id: profile.id,
          providerUserId: profile.id,
          name: profile.displayName,
          email,
          picture,
          provider: 'google'
        });
      }
    )
  );
}

// ── Stripe setup ──
const stripeSecretKey = process.env.STRIPE_SECRET_KEY || '';
const stripeWebhookSecret = process.env.STRIPE_WEBHOOK_SECRET || '';
const stripeRequestTimeoutMs = parsePositiveIntegerEnv('STRIPE_REQUEST_TIMEOUT_MS', 15_000);
const webhookShutdownTimeoutMs = parsePositiveIntegerEnv(
  'WEBHOOK_SHUTDOWN_TIMEOUT_MS',
  30_000
);
const stripe = stripeSecretKey
  ? new Stripe(stripeSecretKey, {
      timeout: stripeRequestTimeoutMs,
      maxNetworkRetries: 1
    })
  : null;
const webhookMaxAttempts = parsePositiveIntegerEnv('WEBHOOK_MAX_ATTEMPTS', 8);
const stripeReconciliationIntervalMs =
  parsePositiveIntegerEnv('STRIPE_RECONCILIATION_INTERVAL_HOURS', 24) * 60 * 60 * 1000;
let stripeReconciliationTimer = null;
let stripeReconciliationRunning = false;
let stripeReconciliationPromise = null;

const stripeWebhookHandler = stripe
  ? createStripeWebhookHandler({
      stripe,
      getSubscriptionByStripeCustomerId,
      getUserAccountControls,
      applyStripeBillingEvent,
      upsertSubscription,
      logAudit
    })
  : null;
const ouraWebhookHandler = ouraService.oauthConfigured
  ? ouraService.processWebhookEvent
  : null;
const webhookWorker = createWebhookWorker({
  claimEvents: claimWebhookEvents,
  markProcessed: markWebhookEventProcessed,
  markFailed: markWebhookEventFailed,
  handlers: {
    ...(stripeWebhookHandler ? { stripe: stripeWebhookHandler } : {}),
    ...(ouraWebhookHandler ? { oura: ouraWebhookHandler } : {})
  },
  leaseMs: parsePositiveIntegerEnv('WEBHOOK_LEASE_MS', 120_000),
  batchSize: parsePositiveIntegerEnv('WEBHOOK_BATCH_SIZE', 10),
  pollIntervalMs: parsePositiveIntegerEnv('WEBHOOK_POLL_INTERVAL_MS', 1_000),
  baseBackoffMs: parsePositiveIntegerEnv('WEBHOOK_BASE_BACKOFF_MS', 1_000),
  maxBackoffMs: parsePositiveIntegerEnv('WEBHOOK_MAX_BACKOFF_MS', 15 * 60 * 1_000),
  logger: logJson
});

// Stripe webhook must be registered BEFORE express.json() — it needs the raw body
if (stripe && stripeWebhookSecret) {
  app.post(
    ['/api/v1/webhooks/stripe', '/api/webhooks/stripe'],
    express.raw({ type: 'application/json', limit: '1mb' }),
    async (req, res) => {
      let event;
      try {
        event = stripe.webhooks.constructEvent(
          req.body,
          req.headers['stripe-signature'],
          stripeWebhookSecret
        );
      } catch (err) {
        logJson('warn', 'stripe_webhook_verification_failed', {
          requestId: req.requestId
        });
        return res.status(400).json({ error: 'Webhook signature verification failed.' });
      }

      try {
        const receipt = buildStripeWebhookReceipt(event, {
          maxAttempts: webhookMaxAttempts
        });
        const stored = await receiveWebhookEvent(receipt);
        return res.json({
          received: true,
          eventId: stored.id,
          status: stored.status
        });
      } catch (error) {
        logServerError(req, error, {
          status: 503,
          category: 'stripe_webhook_receipt'
        });
        return res.status(503).json({
          error: 'Webhook receipt is temporarily unavailable.'
        });
      }
    }
  );
}

// Oura verifies this public callback with a GET challenge, then signs each
// notification over the timestamp plus the exact JSON bytes. Keep POST raw.
app.get('/webhooks/oura', (req, res) => {
  if (!ouraService.verifyChallenge(req.query.verification_token)) {
    return res.status(401).json({ error: 'Invalid Oura webhook verification token.' });
  }
  return res.json({ challenge: String(req.query.challenge || '') });
});

app.post('/webhooks/oura', express.raw({ type: 'application/json', limit: '256kb' }), async (req, res) => {
  const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from('');
  const verified = ouraService.verifyWebhook({
    timestamp: req.get('x-oura-timestamp'),
    signature: req.get('x-oura-signature'),
    rawBody
  });
  if (!verified) {
    return res.status(401).json({ error: 'Invalid Oura webhook signature.' });
  }

  let payload;
  try {
    payload = JSON.parse(rawBody.toString('utf8'));
  } catch (_error) {
    return res.status(400).json({ error: 'Invalid Oura webhook payload.' });
  }

  try {
    const connection = await getOuraConnectionByProviderUserId(String(payload?.user_id || ''));
    const receipt = buildOuraWebhookReceipt(payload, {
      timestamp: req.get('x-oura-timestamp'),
      rawBody,
      userId: connection?.userId || null,
      maxAttempts: webhookMaxAttempts
    });
    const stored = await receiveWebhookEvent(receipt);
    return res.json({
      received: true,
      eventId: stored.id,
      status: stored.status
    });
  } catch (error) {
    if (error?.code === 'invalid_oura_webhook') {
      return res.status(400).json({ error: 'Invalid Oura webhook payload.' });
    }
    logServerError(req, error, {
      status: 503,
      category: 'oura_webhook_receipt'
    });
    return res.status(503).json({
      error: 'Webhook receipt is temporarily unavailable.'
    });
  }
});

// Read-only weekly summary for the weekly-review routine. Registered before
// sessions, passport and the /api mounts: it accepts only the
// WEEKLY_SUMMARY_TOKEN_SHA256 bearer token (never a session or api_token), and
// that token is accepted nowhere else but /api/checkin-evidence below. Unconfigured or unauthorized requests
// get the same 404 as an unknown API route.
app.get('/api/weekly-summary', ...createWeeklySummaryRoute({
  getWeeklySummaryRows,
  rateLimiter: createRateLimiter({ windowMs: 15 * 60 * 1000, maxRequests: 30 }),
  notFound: (req, res) => sendError(req, res, 404, 'API route not found.'),
  logError: (req, error) => logServerError(req, error, { status: 500, category: 'weekly_summary' })
}));

// Read-only detailed check-in evidence for the same routine, same account and
// same WEEKLY_SUMMARY_TOKEN_SHA256 token (accepted only on these two routes),
// registered before sessions and the /api mounts for the same reasons.
app.get('/api/checkin-evidence', ...createCheckinEvidenceRoute({
  getCheckinEvidenceRows,
  rateLimiter: createRateLimiter({ windowMs: 15 * 60 * 1000, maxRequests: 30 }),
  notFound: (req, res) => sendError(req, res, 404, 'API route not found.'),
  logError: (req, error) => logServerError(req, error, { status: 500, category: 'checkin_evidence' })
}));

app.use(express.json({ limit: '40mb' }));

async function listProviderStripeReconciliationTargets() {
  if (!stripe?.subscriptions || typeof stripe.subscriptions.list !== 'function') {
    return [];
  }
  const targets = [];
  let startingAfter = null;
  for (let page = 0; page < 100; page += 1) {
    const params = {
      status: 'all',
      limit: 100
    };
    if (startingAfter) params.starting_after = startingAfter;
    const response = await stripe.subscriptions.list(params);
    const subscriptions = Array.isArray(response?.data) ? response.data : [];
    for (const subscription of subscriptions) {
      const userId = subscriptionMetadataUserId(subscription);
      const customerId = typeof subscription.customer === 'string'
        ? subscription.customer
        : subscription.customer?.id;
      if (!userId || !customerId) continue;
      targets.push({
        userId,
        stripeCustomerId: customerId,
        stripeSubscriptionId: String(subscription.id || '').trim() || null
      });
    }
    if (!response?.has_more || !subscriptions.length) break;
    startingAfter = String(subscriptions[subscriptions.length - 1]?.id || '').trim();
    if (!startingAfter) break;
  }
  return targets;
}

async function enqueueStripeReconciliation({ now = new Date(), userId = null } = {}) {
  if (!stripeWebhookHandler) {
    return { enqueued: 0, configured: false };
  }
  const normalizedNow = now instanceof Date ? now : new Date(now);
  if (Number.isNaN(normalizedNow.getTime())) {
    throw new Error('Stripe reconciliation time is invalid.');
  }

  const requestedUserId = String(userId || '').trim();
  let subscriptions;
  if (requestedUserId) {
    const subscription = await getSubscription(requestedUserId);
    subscriptions = subscription.stripeCustomerId
      ? [{
          userId: requestedUserId,
          stripeCustomerId: subscription.stripeCustomerId,
          stripeSubscriptionId: subscription.stripeSubscriptionId
        }]
      : [];
  } else {
    const targetsByUser = new Map();
    const pageSize = 500;
    let offset = 0;
    while (true) {
      const page = await listStripeSubscriptionsForReconciliation({
        limit: pageSize,
        offset
      });
      for (const subscription of page) {
        targetsByUser.set(subscription.userId, subscription);
      }
      if (page.length < pageSize) break;
      offset += page.length;
    }
    // Provider metadata is the recovery anchor when checkout receipt was
    // missed before the local customer mapping existed.
    for (const subscription of await listProviderStripeReconciliationTargets()) {
      targetsByUser.set(subscription.userId, subscription);
    }
    subscriptions = [...targetsByUser.values()];
  }

  const bucket = Math.floor(normalizedNow.getTime() / stripeReconciliationIntervalMs);
  for (const subscription of subscriptions) {
    const suffix = requestedUserId ? crypto.randomUUID() : String(bucket);
    await receiveWebhookEvent({
      provider: 'stripe',
      providerEventId: `reconcile:${subscription.userId}:${suffix}`,
      eventType: 'reconcile.subscription',
      deliveryKind: 'reconciliation',
      userId: subscription.userId,
      payload: {
        customerId: subscription.stripeCustomerId,
        subscriptionId: subscription.stripeSubscriptionId || null
      },
      occurredAt: normalizedNow,
      maxAttempts: webhookMaxAttempts
    });
  }
  return {
    configured: true,
    enqueued: subscriptions.length
  };
}

function performScheduledStripeReconciliation() {
  if (!stripeWebhookHandler) return Promise.resolve();
  if (stripeReconciliationRunning) return stripeReconciliationPromise;
  stripeReconciliationRunning = true;
  stripeReconciliationPromise = (async () => {
    try {
      const result = await enqueueStripeReconciliation();
      logJson('info', 'stripe_reconciliation_enqueued', {
        enqueued: result.enqueued
      });
    } catch (error) {
      logJson('error', 'stripe_reconciliation_enqueue_failed', {
        failureCode: String(error?.code || 'reconciliation_enqueue_error').slice(0, 80)
      });
    } finally {
      stripeReconciliationRunning = false;
      stripeReconciliationPromise = null;
    }
  })();
  return stripeReconciliationPromise;
}

function scheduleStripeReconciliation() {
  if (!stripeWebhookHandler || stripeReconciliationTimer) return;
  stripeReconciliationTimer = setInterval(
    performScheduledStripeReconciliation,
    stripeReconciliationIntervalMs
  );
  stripeReconciliationTimer.unref?.();
}

async function stopStripeReconciliation({ timeoutMs = webhookShutdownTimeoutMs } = {}) {
  if (stripeReconciliationTimer) {
    clearInterval(stripeReconciliationTimer);
    stripeReconciliationTimer = null;
  }
  if (!stripeReconciliationPromise) return { drained: true };
  let drainTimer;
  const drained = await Promise.race([
    stripeReconciliationPromise.then(() => true),
    new Promise((resolve) => {
      drainTimer = setTimeout(() => resolve(false), timeoutMs);
    })
  ]);
  if (drainTimer) clearTimeout(drainTimer);
  return { drained };
}

const sessionTtlMs =
  1000 * 60 * 60 * 24 * parsePositiveIntegerEnv('SESSION_TTL_DAYS', 30);
const webSessionStore = new PostgresSessionStore({
  loadSession: loadWebSession,
  saveSession: saveWebSession,
  touchSession: touchWebSession,
  destroySession: destroyWebSession,
  clearSessions: clearWebSessions,
  countSessions: countWebSessions,
  listSessions: listStoredWebSessions,
  ttlMs: sessionTtlMs,
  onError: (error) => {
    logServerError(null, error, {
      status: 503,
      category: 'web_session_store'
    });
  }
});
app.use(
  session({
    name: isProduction ? '__Host-macro.sid' : 'macro.sid',
    secret: sessionSecret,
    store: webSessionStore,
    resave: false,
    saveUninitialized: false,
    rolling: true,
    proxy: isProduction,
    cookie: {
      httpOnly: true,
      // Apple Sign-In uses a cross-site form_post callback, which requires
      // the session cookie to be sent on that POST so OAuth state can validate.
      sameSite: isProduction ? 'none' : 'lax',
      secure: isProduction,
      maxAge: sessionTtlMs
    }
  })
);
app.use(passport.initialize());
app.use(passport.session());
app.use((req, res, next) => {
  if (!localAuthBypassUser || (req.user && req.user.id)) {
    return next();
  }

  req.user = { ...localAuthBypassUser };
  return next();
});

async function hydrateAuthenticatedUser(req, res, next) {
  if (!hasAuthenticatedUser(req)) {
    return next();
  }

  try {
    let controls = await getUserAccountControls(userIdFromReq(req));
    if (!controls && localAuthBypassUser && userIdFromReq(req) === String(localAuthBypassUser.id)) {
      controls = await upsertUser(localAuthBypassUser);
    }
    if (controls) {
      req.user = {
        ...req.user,
        ...controls
      };
    } else {
      req.user = {
        ...req.user,
        isDisabled: false,
        sexualActivityEnabled: Boolean(req.user.sexualActivityEnabled)
      };
    }
    req.user.isAdmin = isAdminUser(req.user);
    return next();
  } catch (error) {
    return next(error);
  }
}

function enforceActiveAccount(req, res, next) {
  if (!hasAuthenticatedUser(req) || !req.user?.isDisabled) {
    return next();
  }

  if (req.originalUrl && req.originalUrl.startsWith('/api/')) {
    return sendError(req, res, 403, 'This account has been disabled.');
  }

  return req.logout(() => {
    req.session.destroy(() => {
      res.redirect('/login?error=account_disabled');
    });
  });
}

function requireAdmin(req, res, next) {
  if (hasAuthenticatedUser(req) && isAdminUser(req.user)) {
    return next();
  }

  if (req.originalUrl && req.originalUrl.startsWith('/api/')) {
    return sendError(req, res, 403, 'Admin access is required.');
  }
  return res.status(403).type('text').send('Admin access is required.');
}

function requireSexualActivityAccess(req, res, next) {
  if (req.user?.sexualActivityEnabled) {
    return next();
  }
  return sendError(req, res, 403, 'Sexual activity tracking is not enabled for this account.');
}

function disableConditionalCaching(req, res) {
  delete req.headers['if-none-match'];
  delete req.headers['if-modified-since'];
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.set('Pragma', 'no-cache');
  res.set('Expires', '0');
}

app.use(hydrateAuthenticatedUser);

function todayIsoString() {
  return new Date().toISOString();
}

function parseImageDataUrl(imageDataUrl) {
  const match = String(imageDataUrl || '').match(/^data:([^;,]+)((?:;[^,]*)*),(.*)$/s);
  if (!match) {
    return null;
  }
  const mimeType = String(match[1] || '').toLowerCase();
  const flags = String(match[2] || '').toLowerCase();
  if (!flags.includes(';base64')) {
    return null;
  }
  return {
    mimeType,
    base64Payload: String(match[3] || '').replace(/\s+/g, '')
  };
}

function normalizeAiImageMimeType(mimeType) {
  const value = String(mimeType || '').toLowerCase();
  if (value === 'image/jpg') {
    return 'image/jpeg';
  }
  return value;
}

function isHeicMimeType(mimeType) {
  const value = String(mimeType || '').toLowerCase();
  return value === 'image/heic' || value === 'image/heif' || value === 'image/heic-sequence' || value === 'image/heif-sequence';
}

async function convertHeicDataUrlToJpegDataUrl(imageDataUrl) {
  const parsed = parseImageDataUrl(imageDataUrl);
  if (!parsed) {
    throw new Error('Invalid image format. Use an image file.');
  }
  const inputBuffer = Buffer.from(parsed.base64Payload, 'base64');
  const output = await heicConvert({
    buffer: inputBuffer,
    format: 'JPEG',
    quality: 0.9
  });
  const outputBuffer = Buffer.isBuffer(output) ? output : Buffer.from(output);
  return 'data:image/jpeg;base64,' + outputBuffer.toString('base64');
}

function rawMealImageDataUrlsFromBody(body) {
  const values = [];
  if (Array.isArray(body.imageDataUrls)) {
    values.push(...body.imageDataUrls);
  } else if (body.imageDataUrls !== undefined) {
    throw new Error('imageDataUrls must be an array.');
  }

  if (typeof body.imageDataUrl === 'string') {
    values.push(body.imageDataUrl);
  }

  const imageDataUrls = values
    .map((value) => (typeof value === 'string' ? value.trim() : ''))
    .filter(Boolean);

  if (imageDataUrls.length > MAX_MEAL_PARSE_IMAGES) {
    throw new Error(`A meal parse can include at most ${MAX_MEAL_PARSE_IMAGES} photos or screenshots.`);
  }

  return imageDataUrls;
}

async function normalizeMealImageDataUrl(rawImageDataUrl) {
  const parsedImage = parseImageDataUrl(rawImageDataUrl);
  if (!parsedImage) {
    throw new Error('Invalid image format. Use an image file.');
  }
  const mimeType = normalizeAiImageMimeType(parsedImage.mimeType);
  const allowedMimeTypes = new Set([
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
    'image/heic',
    'image/heif',
    'image/heic-sequence',
    'image/heif-sequence'
  ]);
  if (!allowedMimeTypes.has(mimeType)) {
    throw new Error('Unsupported image type. Use JPEG, PNG, WEBP, GIF, or HEIC.');
  }

  const estimatedBytes = Math.floor((parsedImage.base64Payload.length * 3) / 4);
  if (estimatedBytes > MAX_MEAL_PARSE_IMAGE_BYTES) {
    throw new Error('Image is too large. Please use an image under 6MB.');
  }

  const imageDataUrl = isHeicMimeType(mimeType)
    ? await convertHeicDataUrlToJpegDataUrl(rawImageDataUrl)
    : `data:${mimeType};base64,${parsedImage.base64Payload}`;

  const normalizedImage = parseImageDataUrl(imageDataUrl);
  const normalizedEstimatedBytes = Math.floor((String(normalizedImage?.base64Payload || '').length * 3) / 4);
  if (!normalizedImage || normalizedEstimatedBytes > MAX_MEAL_PARSE_IMAGE_BYTES) {
    throw new Error('Image is too large after processing. Please use a smaller photo.');
  }

  return imageDataUrl;
}

function userIdFromReq(req) {
  return req.user && req.user.id ? String(req.user.id) : '';
}

function hasAuthenticatedUser(req) {
  return Boolean(req.user && req.user.id);
}

function userHasProvider(user, provider) {
  return String(user?.provider || '')
    .split(',')
    .map((value) => value.trim())
    .includes(provider);
}

function isAdminUser(user) {
  if (!user || !user.id) {
    return false;
  }
  const userId = String(user.id || '').trim().toLowerCase();
  const email = String(user.email || '').trim().toLowerCase();
  if (!isProduction && localAuthBypassUser && userId === String(localAuthBypassUser.id).toLowerCase()) {
    return true;
  }
  return (email && adminEmails.has(email)) || (userId && adminUserIds.has(userId));
}

function clientUserPayload(user) {
  if (!user) {
    return null;
  }
  return {
    id: user.id,
    email: user.email || null,
    name: user.name || null,
    picture: user.picture || null,
    provider: user.provider || 'google',
    timezone: user.timezone || 'America/New_York',
    optionalDiagnosticsEnabled: user.optionalDiagnosticsEnabled !== false,
    isAdmin: isAdminUser(user),
    setupTutorialResetAt: user.setupTutorialResetAt || null,
    features: {
      sexualActivity: Boolean(user.sexualActivityEnabled)
    }
  };
}

function isAuthConfigured() {
  return Boolean(googleClientId && googleClientSecret) || isAppleAuthConfigured();
}

function isAppleAuthConfigured() {
  return Boolean(appleClientId && appleTeamId && appleKeyId && applePrivateKey);
}

function getAppleClientSecret() {
  return appleSignin.getClientSecret({
    clientID: appleClientId,
    teamID: appleTeamId,
    keyIdentifier: appleKeyId,
    privateKey: applePrivateKey
  });
}

// ── Bearer token auth middleware ──
// Checks Authorization header for Bearer tokens before falling back to session auth.

async function bearerTokenAuth(req, res, next) {
  const authHeader = req.get('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next();
  }

  const token = authHeader.slice(7);
  if (!token) {
    return next();
  }

  try {
    const validatedCredential = await validateApiToken(token);
    if (validatedCredential) {
      const {
        apiTokenId,
        apiTokenName,
        apiTokenExpiresAt,
        ...user
      } = validatedCredential;
      req.user = {
        ...user,
        isAdmin: isAdminUser(user)
      };
      req.authMode = 'bearer';
      req.authCredential = {
        id: apiTokenId,
        name: apiTokenName,
        expiresAt: apiTokenExpiresAt
      };
    }
  } catch (_error) {
    // Token validation failed; fall through to session auth
  }

  return next();
}

function requireAuth(req, res, next) {
  if (hasAuthenticatedUser(req)) {
    return next();
  }

  if (req.originalUrl && req.originalUrl.startsWith('/api/')) {
    return sendError(req, res, 401, 'Unauthorized. Please sign in first.');
  }

  return res.redirect('/login');
}

function normalizeAnalysisDays(daysInput) {
  const parsed = Number(daysInput);
  if (!Number.isFinite(parsed)) {
    return 90;
  }
  return Math.max(14, Math.min(180, Math.round(parsed)));
}

function toFinite(value, fallback = 0) {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function requirePlainObject(value, fieldName = 'body') {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${fieldName} must be an object.`);
  }
  return value;
}

function normalizeString(value, fieldName, { maxLength = 255, fallback = '', required = false } = {}) {
  if (value == null || value === '') {
    if (required) {
      throw new Error(`${fieldName} is required.`);
    }
    return fallback;
  }
  if (typeof value !== 'string') {
    throw new Error(`${fieldName} must be a string.`);
  }
  const normalized = value.trim();
  if (required && !normalized) {
    throw new Error(`${fieldName} is required.`);
  }
  if (normalized.length > maxLength) {
    throw new Error(`${fieldName} must be ${maxLength} characters or less.`);
  }
  return normalized || fallback;
}

function normalizeIsoDay(value, fieldName = 'date') {
  const normalized = normalizeString(value, fieldName, { maxLength: 10, required: true });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(normalized)) {
    throw new Error(`${fieldName} must use YYYY-MM-DD.`);
  }
  const parsed = new Date(`${normalized}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== normalized) {
    throw new Error(`${fieldName} must be a valid date.`);
  }
  return normalized;
}

function normalizeNumber(value, fieldName, { min = 0, max = Number.MAX_SAFE_INTEGER, fallback = 0, required = false } = {}) {
  if (value == null || value === '') {
    if (required) {
      throw new Error(`${fieldName} is required.`);
    }
    return fallback;
  }
  const number = Number(value);
  if (!Number.isFinite(number)) {
    throw new Error(`${fieldName} must be a number.`);
  }
  if (number < min || number > max) {
    throw new Error(`${fieldName} must be between ${min} and ${max}.`);
  }
  return number;
}

const CONFIDENCE_LABEL_SCORES = {
  high: 0.9,
  medium: 0.7,
  low: 0.4
};

function normalizeConfidence(value, fieldName) {
  if (value == null || value === '') {
    return undefined;
  }
  if (typeof value === 'string') {
    const label = value.trim().toLowerCase();
    if (Object.prototype.hasOwnProperty.call(CONFIDENCE_LABEL_SCORES, label)) {
      return CONFIDENCE_LABEL_SCORES[label];
    }
  }
  return normalizeNumber(value, fieldName, { min: 0, max: 1 });
}

function normalizeIsoDateTime(value, fieldName, fallback = todayIsoString()) {
  const raw = value || fallback;
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) {
    throw new Error(`${fieldName} must be a valid date/time.`);
  }
  return date.toISOString();
}

function normalizeIdParam(value, fieldName = 'id') {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) {
    throw new Error(`Invalid ${fieldName}.`);
  }
  return id;
}

function normalizeScope(scopeInput) {
  const scope = String(scopeInput || 'week').toLowerCase();
  return ['week', 'month', 'year'].includes(scope) ? scope : 'week';
}

function normalizeTimezone(tzInput) {
  const timezone = normalizeString(tzInput || 'America/New_York', 'tz', {
    maxLength: 64,
    fallback: 'America/New_York'
  });
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone }).format(new Date());
    return timezone;
  } catch (_error) {
    throw new Error('tz must be a valid IANA timezone.');
  }
}

function requestTimezone(req) {
  return normalizeTimezone(req?.query?.tz || req?.body?.tz || req?.user?.timezone || 'America/New_York');
}

function normalizeLimit(value, fallback = undefined) {
  if (value == null || value === '') {
    return fallback;
  }
  return Math.min(Math.max(1, Math.floor(normalizeNumber(value, 'limit', { min: 1, max: 500 }))), 500);
}

function normalizeOffset(value) {
  if (value == null || value === '') {
    return undefined;
  }
  return Math.max(0, Math.floor(normalizeNumber(value, 'offset', { min: 0, max: 100000 })));
}

function avg(values) {
  if (!Array.isArray(values) || !values.length) return 0;
  return values.reduce((sum, item) => sum + toFinite(item), 0) / values.length;
}

function stddev(values) {
  if (!Array.isArray(values) || values.length < 2) return 0;
  const mean = avg(values);
  const variance = values.reduce((sum, item) => {
    const delta = toFinite(item) - mean;
    return sum + delta * delta;
  }, 0) / values.length;
  return Math.sqrt(Math.max(variance, 0));
}

function shiftIsoDay(isoDay, deltaDays) {
  const date = new Date(`${isoDay}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) {
    return isoDay;
  }
  date.setUTCDate(date.getUTCDate() + deltaDays);
  return date.toISOString().slice(0, 10);
}

function normalizeAnalysisContext(snapshot) {
  const plannedFromTargets = toFinite(snapshot?.targets?.workouts, 5);
  const plannedWorkoutsPerWeek = Math.max(0, Math.min(14, Math.round(plannedFromTargets)));
  return {
    plannedWorkoutsPerWeek
  };
}

function inferGoalFromWeightTarget(snapshot) {
  const entries = Array.isArray(snapshot?.weight?.entries) ? snapshot.weight.entries : [];
  const latestWeight = entries.length ? toFinite(entries[entries.length - 1]?.weight) : 0;
  const targetWeight = toFinite(snapshot?.weight?.target?.weight);
  if (latestWeight > 0 && targetWeight > 0) {
    const delta = targetWeight - latestWeight;
    if (Math.abs(delta) <= 0.25) {
      return 'maintain';
    }
    return delta < 0 ? 'lose' : 'gain';
  }
  return 'maintain';
}

function buildAnalysisMetrics(snapshot, context) {
  const periodDays = Math.max(1, toFinite(snapshot?.periodDays, snapshot?.requestedPeriodDays || 90));
  const allMealDays = Array.isArray(snapshot?.meals?.dailyTotals) ? snapshot.meals.dailyTotals : [];
  const mealDays = allMealDays.filter(isExplicitlyCompleteDay);
  const completenessCoverage = summarizeDayCompleteness(allMealDays, periodDays);
  const workoutDays = Array.isArray(snapshot?.workouts?.dailyTotals) ? snapshot.workouts.dailyTotals : [];
  const weightEntries = Array.isArray(snapshot?.weight?.entries) ? snapshot.weight.entries : [];
  const mealTiming = snapshot?.meals?.timing || {};

  const mealLoggedDays = allMealDays.filter((row) => toFinite(row.itemCount) > 0).length;
  const totalLoggedItems = allMealDays.reduce((sum, row) => sum + toFinite(row.itemCount), 0);
  // Count distinct days with at least one workout (not total sessions).
  // e.g. target=5 means 5 separate days must have workouts; 2 workouts on one day still counts as 1.
  const workoutSessions = workoutDays.length;
  const totalWorkoutHours = workoutDays.reduce((sum, row) => sum + toFinite(row.durationHours), 0);
  const totalWorkoutCalories = workoutDays.reduce((sum, row) => sum + toFinite(row.caloriesBurned), 0);
  const weightChange = toFinite(snapshot?.weight?.change);
  const sleepDays = Array.isArray(snapshot?.sleep?.dailyTotals) ? snapshot.sleep.dailyTotals : [];
  const sleepHoursArr = sleepDays.map((row) => toFinite(row.totalHours));
  const avgSleepHours = sleepHoursArr.length ? sleepHoursArr.reduce((a, b) => a + b, 0) / sleepHoursArr.length : 0;
  const sleepQualityArr = sleepDays
    .map((row) => toFinite(row.avgQuality, NaN))
    .filter((value) => Number.isFinite(value) && value > 0);
  const avgSleepQuality = sleepQualityArr.length ? sleepQualityArr.reduce((a, b) => a + b, 0) / sleepQualityArr.length : 0;
  const dailyCalories = mealDays.map((row) => toFinite(row.calories));
  const dailyProtein = mealDays.map((row) => toFinite(row.protein));

  const avgCalories = avg(dailyCalories);
  const avgProtein = avg(dailyProtein);
  const calorieComparisons = mealDays
    .map((row) => ({
      value: toFinite(row.calories),
      target: toFinite(row.targets?.calories, toFinite(snapshot?.targets?.calories))
    }))
    .filter((row) => row.target > 0);
  const proteinComparisons = mealDays
    .map((row) => ({
      value: toFinite(row.protein),
      target: toFinite(row.targets?.protein, toFinite(snapshot?.targets?.protein))
    }))
    .filter((row) => row.target > 0);
  const calorieTargetDelta = calorieComparisons.length
    ? avg(calorieComparisons.map((row) => row.value - row.target))
    : null;
  const proteinTargetDelta = proteinComparisons.length
    ? avg(proteinComparisons.map((row) => row.value - row.target))
    : null;
  const calorieTargetDeltaPct = calorieComparisons.length
    ? avg(calorieComparisons.map((row) => ((row.value - row.target) / row.target) * 100))
    : null;
  const proteinTargetDeltaPct = proteinComparisons.length
    ? avg(proteinComparisons.map((row) => ((row.value - row.target) / row.target) * 100))
    : null;

  const expectedPlannedSessions = Math.max(
    0,
    Math.round((toFinite(context.plannedWorkoutsPerWeek, 3) * periodDays) / 7)
  );

  const proteinMean = avg(dailyProtein);
  const proteinCv = proteinMean > 0 ? stddev(dailyProtein) / proteinMean : 0;
  const calorieVolatility = stddev(dailyCalories);

  let weekendCalories = [];
  let weekdayCalories = [];
  for (const row of mealDays) {
    const date = new Date(`${row.day}T00:00:00Z`);
    const day = date.getUTCDay();
    if (day === 0 || day === 6) weekendCalories.push(toFinite(row.calories));
    else weekdayCalories.push(toFinite(row.calories));
  }
  const weekendDrift = weekendCalories.length && weekdayCalories.length
    ? avg(weekendCalories) - avg(weekdayCalories)
    : null;
  const lateNightPct = toFinite(mealTiming.totalEntries) > 0
    ? (toFinite(mealTiming.lateNightEntries) / toFinite(mealTiming.totalEntries)) * 100
    : 0;

  const last7Meals = mealDays.slice(-7);
  const prev7Meals = mealDays.slice(-14, -7);
  const last7Workouts = workoutDays.slice(-7);
  const prev7Workouts = workoutDays.slice(-14, -7);
  const last7AvgCalories = avg(last7Meals.map((row) => toFinite(row.calories)));
  const prev7AvgCalories = avg(prev7Meals.map((row) => toFinite(row.calories)));
  const last7AvgProtein = avg(last7Meals.map((row) => toFinite(row.protein)));
  const prev7AvgProtein = avg(prev7Meals.map((row) => toFinite(row.protein)));
  const avgCaloriesDelta = last7Meals.length && prev7Meals.length
    ? last7AvgCalories - prev7AvgCalories
    : null;
  const avgProteinDelta = last7Meals.length && prev7Meals.length
    ? last7AvgProtein - prev7AvgProtein
    : null;
  const last7WorkoutHours = last7Workouts.reduce((sum, row) => sum + toFinite(row.durationHours), 0);
  const prev7WorkoutHours = prev7Workouts.reduce((sum, row) => sum + toFinite(row.durationHours), 0);

  const recentWeights = weightEntries.slice(-8).map((row) => toFinite(row.weight)).filter((value) => value > 0);
  const priorWeights = weightEntries.slice(-16, -8).map((row) => toFinite(row.weight)).filter((value) => value > 0);
  const recentWeightChange = recentWeights.length >= 2 ? recentWeights[recentWeights.length - 1] - recentWeights[0] : 0;
  const priorWeightChange = priorWeights.length >= 2 ? priorWeights[priorWeights.length - 1] - priorWeights[0] : 0;
  const weightDeltaWoW = recentWeightChange - priorWeightChange;

  const weeklyRate = periodDays > 0 ? (weightChange * 7) / periodDays : 0;
  const goal = inferGoalFromWeightTarget(snapshot);
  const latestWeight = weightEntries.length ? toFinite(weightEntries[weightEntries.length - 1]?.weight) : 0;
  const targetWeight = toFinite(snapshot?.weight?.target?.weight);
  const targetDate = String(snapshot?.weight?.target?.date || '').trim();
  const targetDaysRemaining = toFinite(snapshot?.weight?.target?.daysRemaining, NaN);
  const hasUsableTarget = latestWeight > 0 && targetWeight > 0;
  const hasFutureTargetDate = Number.isFinite(targetDaysRemaining) && targetDaysRemaining > 0;
  const requiredWeeklyRate = hasUsableTarget && hasFutureTargetDate
    ? ((targetWeight - latestWeight) * 7) / targetDaysRemaining
    : NaN;

  let goalScore = 50;
  let goalStatus = 'partially_on_track';
  let goalReason = 'Insufficient weight trend data to strongly evaluate goal alignment.';
  if (weightEntries.length >= 3) {
    if (Number.isFinite(requiredWeeklyRate)) {
      const deltaRate = Math.abs(weeklyRate - requiredWeeklyRate);
      const tolerance = goal === 'maintain' ? 0.2 : 0.25;
      goalScore = Math.max(0, 100 - Math.min(100, deltaRate * 180));
      goalStatus = deltaRate <= tolerance ? 'on_track' : deltaRate <= tolerance * 2 ? 'partially_on_track' : 'off_track';
      goalReason = `Weight is changing at ${weeklyRate.toFixed(2)} per week; target requires ${requiredWeeklyRate.toFixed(2)} per week by ${targetDate}.`;
    } else if (goal === 'lose') {
      goalScore = Math.max(0, 100 - Math.min(100, Math.abs(weeklyRate + 0.6) * 130));
      goalStatus = weeklyRate < -0.25 ? 'on_track' : 'off_track';
      goalReason = 'Inferred fat-loss direction from target weight. ' +
        `Weight is changing at ${weeklyRate.toFixed(2)} per week vs fat-loss pace.`;
    } else if (goal === 'gain') {
      goalScore = Math.max(0, 100 - Math.min(100, Math.abs(weeklyRate - 0.35) * 170));
      goalStatus = weeklyRate > 0.1 ? 'on_track' : 'off_track';
      goalReason = 'Inferred gain direction from target weight. ' +
        `Weight is changing at ${weeklyRate.toFixed(2)} per week vs lean-gain pace.`;
    } else {
      goalScore = Math.max(0, 100 - Math.min(100, Math.abs(weeklyRate) * 230));
      goalStatus = Math.abs(weeklyRate) <= 0.2 ? 'on_track' : 'off_track';
      goalReason = hasUsableTarget
        ? `Target is near current weight; maintenance inferred. Current rate is ${weeklyRate.toFixed(2)} per week.`
        : `Weight is changing at ${weeklyRate.toFixed(2)} per week; maintenance expects near zero.`;
    }
  }

  const mealCoveragePct = completenessCoverage.coveragePct;
  const workoutCoverage = expectedPlannedSessions > 0 ? workoutSessions / expectedPlannedSessions : 0;
  const weightCoverage = Math.min(1, weightEntries.length / Math.max(2, Math.round(periodDays / 7)));
  const confidenceScore = Math.round(
    Math.max(0, Math.min(100, mealCoveragePct * 0.5 + Math.min(100, workoutCoverage * 100) * 0.3 + weightCoverage * 100 * 0.2))
  );

  return {
    stats: {
      periodDays,
      mealLoggedDays,
      completeNutritionDays: completenessCoverage.completeDays,
      partialNutritionDays: completenessCoverage.partialDays,
      unknownNutritionDays: completenessCoverage.unknownDays,
      totalLoggedItems,
      workoutSessions,
      totalWorkoutHours: Number(totalWorkoutHours.toFixed(2)),
      totalWorkoutCalories: Number(totalWorkoutCalories.toFixed(1)),
      weightEntryCount: weightEntries.length,
      weightChange: Number(weightChange.toFixed(2)),
      sleepDaysLogged: sleepDays.length,
      avgSleepHours: Number(avgSleepHours.toFixed(2)),
      avgSleepQuality: Number(avgSleepQuality.toFixed(2))
    },
    goalAlignment: {
      goal,
      status: goalStatus,
      score: Math.round(goalScore),
      reason: goalReason
    },
    adherence: {
      mealLoggingPct: mealCoveragePct,
      completeDayCoveragePct: completenessCoverage.coveragePct,
      completeDayCount: completenessCoverage.completeDays,
      partialDayCount: completenessCoverage.partialDays,
      unknownDayCount: completenessCoverage.unknownDays,
      nutritionSampleCount: completenessCoverage.eligibleSampleDays,
      calorieTargetSet: calorieComparisons.length > 0,
      calorieTargetDelta: calorieTargetDelta == null ? null : Number(calorieTargetDelta.toFixed(1)),
      calorieTargetDeltaPct: calorieTargetDeltaPct == null ? null : Number(calorieTargetDeltaPct.toFixed(1)),
      proteinTargetSet: proteinComparisons.length > 0,
      proteinTargetDelta: proteinTargetDelta == null ? null : Number(proteinTargetDelta.toFixed(1)),
      proteinTargetDeltaPct: proteinTargetDeltaPct == null ? null : Number(proteinTargetDeltaPct.toFixed(1)),
      plannedWorkoutCount: expectedPlannedSessions,
      completedWorkoutCount: workoutSessions
    },
    weekOverWeek: {
      weightChangeDelta: Number(weightDeltaWoW.toFixed(2)),
      avgCaloriesDelta: avgCaloriesDelta == null ? null : Number(avgCaloriesDelta.toFixed(1)),
      avgProteinDelta: avgProteinDelta == null ? null : Number(avgProteinDelta.toFixed(1)),
      workoutHoursDelta: Number((last7WorkoutHours - prev7WorkoutHours).toFixed(2))
    },
    nutritionSignals: {
      proteinConsistency: mealDays.length < 2
        ? 'insufficient_data'
        : proteinCv <= 0.2 ? 'high' : proteinCv <= 0.35 ? 'medium' : 'low',
      calorieVolatility: mealDays.length < 2 ? null : Number(calorieVolatility.toFixed(1)),
      lateNightEatingPct: Math.round(lateNightPct),
      weekendCalorieDrift: weekendDrift == null ? null : Number(weekendDrift.toFixed(1))
    },
    dataConfidence: {
      score: confidenceScore,
      notes: `${completenessCoverage.completeDays} explicitly complete nutrition day${
        completenessCoverage.completeDays === 1 ? '' : 's'
      } used; ${completenessCoverage.partialDays} partial and ${
        completenessCoverage.unknownDays
      } unknown day${completenessCoverage.unknownDays === 1 ? '' : 's'} excluded from nutrition comparisons.`
    }
  };
}

function buildFallbackAnalysis(snapshot, context) {
  const metrics = buildAnalysisMetrics(snapshot, context);
  const stats = metrics.stats;
  const adherence = metrics.adherence;
  const summary = [
    `Analyzed ${stats.periodDays} days.`,
    `Nutrition comparisons use ${adherence.completeDayCount} explicitly complete day${adherence.completeDayCount === 1 ? '' : 's'}; ${adherence.partialDayCount} partial and ${adherence.unknownDayCount} unknown days were excluded.`,
    `Workout days: ${stats.workoutSessions} days with workouts vs ${adherence.plannedWorkoutCount} planned workout days.`,
    `Goal alignment score ${metrics.goalAlignment.score}/100 (${metrics.goalAlignment.status.replace('_', ' ')}).`
  ].join(' ');

  const progress = [
    `Weight change: ${stats.weightChange > 0 ? '+' : ''}${stats.weightChange.toFixed(1)} over the analysis window.`,
    `Workout volume: ${stats.totalWorkoutHours.toFixed(1)} hours total.`
  ];
  if (adherence.proteinTargetSet && adherence.proteinTargetDelta != null) {
    progress.splice(
      1,
      0,
      `Across ${adherence.nutritionSampleCount} complete day${adherence.nutritionSampleCount === 1 ? '' : 's'}, average protein is ${adherence.proteinTargetDelta > 0 ? '+' : ''}${adherence.proteinTargetDelta.toFixed(1)}g (${adherence.proteinTargetDeltaPct > 0 ? '+' : ''}${adherence.proteinTargetDeltaPct.toFixed(1)}%) vs the historical target.`
    );
  }

  const needsImprovement = [];
  const nextWeekPlan = [
    `Complete ${Math.max(3, context.plannedWorkoutsPerWeek)} workouts next week.`,
    'Log morning weight on at least 4 days with similar conditions.'
  ];
  if (adherence.nutritionSampleCount < 4) {
    needsImprovement.push('More explicitly complete nutrition days are needed before evaluating calorie or protein adherence.');
    nextWeekPlan.push('Mark at least 4 nutrition days complete after you are confident each log is finished.');
  } else {
    if (
      adherence.proteinTargetSet &&
      adherence.proteinTargetDelta != null &&
      adherence.proteinTargetDelta < 0
    ) {
      needsImprovement.push(
        `Protein averaged ${Math.abs(adherence.proteinTargetDelta).toFixed(1)}g below the historical target across ${adherence.nutritionSampleCount} complete days.`
      );
      nextWeekPlan.push('Plan one protein-first meal on 5 days next week.');
    }
    if (metrics.nutritionSignals.calorieVolatility != null) {
      needsImprovement.push(
        `Review calorie consistency across the ${adherence.nutritionSampleCount} complete nutrition days.`
      );
    }
  }
  if (!needsImprovement.length) {
    needsImprovement.push('No nutrition shortfall claim was made without enough explicitly complete days.');
  }
  if (nextWeekPlan.length < 3) {
    nextWeekPlan.push('Review the explicitly complete nutrition sample before changing calorie or protein targets.');
  }

  return {
    summary,
    progress,
    needsImprovement,
    nextWeekPlan,
    confidence: metrics.dataConfidence.score >= 75 ? 'high' : metrics.dataConfidence.score >= 50 ? 'medium' : 'low',
    ...metrics
  };
}

function buildWeeklyRecap(snapshot) {
  const metrics = buildAnalysisMetrics(snapshot, normalizeAnalysisContext(snapshot));
  const meals = Array.isArray(snapshot?.meals?.dailyTotals) ? snapshot.meals.dailyTotals : [];
  const workouts = Array.isArray(snapshot?.workouts?.dailyTotals) ? snapshot.workouts.dailyTotals : [];
  const sleep = Array.isArray(snapshot?.sleep?.dailyTotals) ? snapshot.sleep.dailyTotals : [];
  const availableDays = [
    ...(Array.isArray(snapshot?.targetHistory) ? snapshot.targetHistory.map((row) => row.day) : []),
    ...meals.map((row) => row.day),
    ...workouts.map((row) => row.day),
    ...sleep.map((row) => row.day)
  ].filter(Boolean).sort();
  const endDay = availableDays[availableDays.length - 1] || new Date().toISOString().slice(0, 10);
  const startDay = shiftIsoDay(endDay, -6);
  const previousStartDay = shiftIsoDay(endDay, -13);
  const previousEndDay = shiftIsoDay(endDay, -7);
  const last7MealRows = meals.filter((row) => row.day >= startDay && row.day <= endDay);
  const last7Meals = last7MealRows.filter(isExplicitlyCompleteDay);
  const prev7Meals = meals.filter(
    (row) => row.day >= previousStartDay &&
      row.day <= previousEndDay &&
      isExplicitlyCompleteDay(row)
  );
  const last7Workouts = workouts.filter((row) => row.day >= startDay && row.day <= endDay);
  const prev7Workouts = workouts.filter((row) => row.day >= previousStartDay && row.day <= previousEndDay);
  const last7Sleep = sleep.filter((row) => row.day >= startDay && row.day <= endDay);
  const nutritionCoverage = summarizeDayCompleteness(last7MealRows, 7);
  const avgCalories = avg(last7Meals.map((row) => toFinite(row.calories)));
  const avgProtein = avg(last7Meals.map((row) => toFinite(row.protein)));
  const avgSleep = avg(last7Sleep.map((row) => toFinite(row.totalHours)));
  const workoutDays = last7Workouts.length;
  const prevWorkoutDays = prev7Workouts.length;
  const sleepTarget = toFinite(snapshot?.targets?.sleep_hours, 8);
  const workoutTarget = Math.max(0, Math.round(toFinite(snapshot?.targets?.workouts, 5)));
  const proteinComparisons = last7Meals
    .map((row) => ({
      value: toFinite(row.protein),
      target: toFinite(row.targets?.protein, toFinite(snapshot?.targets?.protein))
    }))
    .filter((row) => row.target > 0);
  const calorieComparisons = last7Meals
    .map((row) => ({
      value: toFinite(row.calories),
      target: toFinite(row.targets?.calories, toFinite(snapshot?.targets?.calories))
    }))
    .filter((row) => row.target > 0);

  const wins = [];
  const focus = [];
  const nextActions = [];

  if (nutritionCoverage.completeDays >= 5) {
    wins.push(`${nutritionCoverage.completeDays} of the last 7 nutrition days were marked complete.`);
  } else {
    focus.push(
      `${nutritionCoverage.completeDays}/7 nutrition days were marked complete; ${nutritionCoverage.partialDays} partial and ${nutritionCoverage.unknownDays} unknown days were excluded from adherence comparisons.`
    );
    nextActions.push('Mark a day complete after you are confident its nutrition log is finished.');
  }

  if (proteinComparisons.length >= 4) {
    const proteinDelta = avg(proteinComparisons.map((row) => row.value - row.target));
    const avgProteinTarget = avg(proteinComparisons.map((row) => row.target));
    if (avgProtein >= avgProteinTarget * 0.95) {
      wins.push(`Average protein was ${fmtSignedNumber(proteinDelta, 0)}g vs target across ${proteinComparisons.length} complete days.`);
    } else {
      focus.push(`Average protein was ${Math.round(Math.abs(proteinDelta))}g below target across ${proteinComparisons.length} complete days.`);
      nextActions.push('Plan one protein-first meal before dinner each day.');
    }
  }

  if (calorieComparisons.length >= 4) {
    const calorieDeltaPct = avg(
      calorieComparisons.map((row) => ((row.value - row.target) / row.target) * 100)
    );
    if (Math.abs(calorieDeltaPct) <= 8) {
      wins.push(`Average calories stayed near target across ${calorieComparisons.length} complete days.`);
    } else {
      focus.push(`Average calories were ${Math.abs(Math.round(calorieDeltaPct))}% ${calorieDeltaPct > 0 ? 'above' : 'below'} target across ${calorieComparisons.length} complete days.`);
      nextActions.push('Pre-log one anchor meal on high-variance days.');
    }
  }

  if (workoutTarget > 0) {
    if (workoutDays >= workoutTarget) {
      wins.push(`Hit ${workoutDays}/${workoutTarget} workout days.`);
    } else {
      focus.push(`Workout days were ${workoutDays}/${workoutTarget}.`);
      nextActions.push(`Schedule ${Math.max(1, workoutTarget - workoutDays)} more workout day${workoutTarget - workoutDays === 1 ? '' : 's'} next week.`);
    }
  } else if (workoutDays > prevWorkoutDays) {
    wins.push(`Workout days increased from ${prevWorkoutDays} to ${workoutDays}.`);
  }

  if (last7Sleep.length >= 3 && sleepTarget > 0) {
    if (avgSleep >= sleepTarget * 0.95) {
      wins.push(`Average sleep was ${avgSleep.toFixed(1)} hours.`);
    } else {
      focus.push(`Average sleep was ${avgSleep.toFixed(1)} hours vs ${sleepTarget.toFixed(1)} target.`);
      nextActions.push('Pick two nights for an earlier wind-down.');
    }
  }

  if (!nextActions.length) {
    nextActions.push('Keep the current logging rhythm and review targets again next week.');
  }

  return {
    generatedAt: new Date().toISOString(),
    periodDays: 7,
    confidence: metrics.dataConfidence.score >= 75 ? 'high' : metrics.dataConfidence.score >= 50 ? 'medium' : 'low',
    summary: `Last 7 days: ${nutritionCoverage.completeDays}/7 explicitly complete nutrition days, ${workoutDays} workout days, ${proteinComparisons.length >= 4 ? `${Math.round(avgProtein)}g avg protein across eligible days` : 'not enough complete days for a protein claim'}.`,
    wins: wins.slice(0, 4),
    focus: focus.slice(0, 4),
    nextActions: nextActions.slice(0, 4),
    metrics: {
      mealDays: nutritionCoverage.completeDays,
      completeDays: nutritionCoverage.completeDays,
      partialDays: nutritionCoverage.partialDays,
      unknownDays: nutritionCoverage.unknownDays,
      nutritionSampleDays: last7Meals.length,
      avgCalories: last7Meals.length ? Number(avgCalories.toFixed(1)) : null,
      avgProtein: last7Meals.length ? Number(avgProtein.toFixed(1)) : null,
      workoutDays,
      avgSleepHours: Number(avgSleep.toFixed(2)),
      dataConfidenceScore: metrics.dataConfidence.score
    }
  };
}

function fmtSignedNumber(value, places = 1) {
  const number = toFinite(value);
  const fixed = number.toFixed(places).replace(/\.0$/, '');
  return `${number >= 0 ? '+' : ''}${fixed}`;
}

function buildAnalysisEligibleSnapshot(snapshot) {
  const dailyTotals = Array.isArray(snapshot?.meals?.dailyTotals)
    ? snapshot.meals.dailyTotals.filter(isExplicitlyCompleteDay)
    : [];
  return {
    ...snapshot,
    meals: {
      ...(snapshot?.meals || {}),
      dailyTotals
    }
  };
}

const ANALYSIS_SYSTEM_PROMPT = [
  'You are a direct fitness and nutrition coach writing a user\'s periodic check-in for a macro-tracking app. Be honest, specific, neutral, and practical, and use only the data provided.',
  '',
  'The data:',
  '- baseline holds metrics the app has already calculated (adherence, target deltas, week-over-week changes, nutrition signals). The app shows these same numbers on screen, so quote them as given rather than recalculating them, or your text will contradict the dashboard.',
  '- Nutrition dailyTotals counts only days the user explicitly marked complete. Never infer calorie or protein adherence from partial or unknown days, and never describe an unmarked day as a failure; the user may simply not have marked it.',
  '- completedWorkoutCount and plannedWorkoutCount count distinct days with at least one workout, not sessions. Two workouts on one day is one workout day.',
  '- Compare against the prior week only when the data actually covers it. With 7 days or fewer, or no entries in the prior week, a week-over-week delta is just comparison against nothing; do not report it.',
  '- If sleep data is present, connect it to recovery, appetite, and training. If it is absent, mention that at most once.',
  '',
  'What to write:',
  '- summary: 3-5 sentences. State the nutrition sample size here once (e.g. "across 11 complete days"); do not repeat it in every bullet.',
  '- progress: 1-6 things that are going well, each one sentence with the supporting number.',
  '- needsImprovement: 1-6 gaps, each one sentence with the number. Do not create punitive streaks around completeness.',
  '- nextWeekPlan: 3-7 actions, each with a numeric, measurable target.',
  '- confidence: high, medium, or low, based on how much complete data there is.',
  'Lead with what matters most for the user\'s goal. Prefer fewer, sharper bullets over padding with weak observations.',
  'Write for the user, not for the app: give every number its unit (kcal, g, lb, hours), and describe metrics in plain words instead of quoting internal scores or field names such as goal alignment score or calorie volatility.'
].join('\n');

async function generateAiAnalysis(snapshot, context) {
  if (!hasAiApiKey()) {
    return buildFallbackAnalysis(snapshot, context);
  }

  const baseline = buildAnalysisMetrics(snapshot, context);
  const eligibleSnapshot = buildAnalysisEligibleSnapshot(snapshot);

  let parsed = {};
  try {
    parsed = await createStructuredJson({
      system: ANALYSIS_SYSTEM_PROMPT,
      content:
        'Write this user\'s check-in from the data below.\n' +
        JSON.stringify({ snapshot: eligibleSnapshot, context, baseline }),
      effort: 'high',
      schema: {
        type: 'object',
        additionalProperties: false,
        required: ['summary', 'progress', 'needsImprovement', 'nextWeekPlan', 'confidence'],
        properties: {
          summary: { type: 'string' },
          progress: { type: 'array', items: { type: 'string' } },
          needsImprovement: { type: 'array', items: { type: 'string' } },
          nextWeekPlan: { type: 'array', items: { type: 'string' } },
          confidence: { type: 'string', enum: ['high', 'medium', 'low'] }
        }
      }
    });
  } catch (error) {
    if (!(error instanceof SyntaxError)) {
      throw error;
    }
    parsed = {};
  }

  const fallback = buildFallbackAnalysis(snapshot, context);
  const hasEnoughNutritionEvidence = baseline.adherence.nutritionSampleCount >= 4;
  return {
    summary: hasEnoughNutritionEvidence
      ? String(parsed.summary || fallback.summary)
      : fallback.summary,
    progress:
      hasEnoughNutritionEvidence && Array.isArray(parsed.progress) && parsed.progress.length
        ? parsed.progress.slice(0, 6)
        : fallback.progress,
    needsImprovement:
      hasEnoughNutritionEvidence &&
      Array.isArray(parsed.needsImprovement) &&
      parsed.needsImprovement.length
        ? parsed.needsImprovement.slice(0, 6)
        : fallback.needsImprovement,
    nextWeekPlan:
      hasEnoughNutritionEvidence &&
      Array.isArray(parsed.nextWeekPlan) &&
      parsed.nextWeekPlan.length
        ? parsed.nextWeekPlan.slice(0, 7)
        : fallback.nextWeekPlan,
    confidence: ['high', 'medium', 'low'].includes(parsed.confidence) ? parsed.confidence : fallback.confidence,
    goalAlignment: fallback.goalAlignment,
    adherence: fallback.adherence,
    weekOverWeek: fallback.weekOverWeek,
    nutritionSignals: fallback.nutritionSignals,
    dataConfidence: fallback.dataConfidence,
    stats: fallback.stats
  };
}

function validateItems(items, consumedAt) {
  if (!Array.isArray(items) || items.length === 0) {
    return [];
  }

  if (items.length > 50) {
    throw new Error('A meal can include at most 50 items.');
  }

  return items.map((rawItem, index) => {
    const item = requirePlainObject(rawItem, `items[${index}]`);
    return {
      itemName: normalizeString(item.itemName, `items[${index}].itemName`, { maxLength: 160, required: true }),
      quantity: normalizeNumber(item.quantity, `items[${index}].quantity`, { min: 0.001, max: 10000, required: true }),
      unit: normalizeString(item.unit, `items[${index}].unit`, { maxLength: 32, fallback: 'serving' }),
      calories: normalizeNumber(item.calories, `items[${index}].calories`, { min: 0, max: 20000, required: true }),
      protein: normalizeNumber(item.protein, `items[${index}].protein`, { min: 0, max: 5000, required: true }),
      carbs: normalizeNumber(item.carbs, `items[${index}].carbs`, { min: 0, max: 5000, required: true }),
      ...(Object.hasOwn(item, 'fiber') ? { fiber: fiberValue(item.fiber) } : {}),
      fat: normalizeNumber(item.fat, `items[${index}].fat`, { min: 0, max: 5000, required: true }),
      consumedAt: normalizeIsoDateTime(item.consumedAt || consumedAt, `items[${index}].consumedAt`),
      source: normalizeString(item.source, `items[${index}].source`, { maxLength: 40, fallback: '' }) || undefined,
      sourceDetail: normalizeString(item.sourceDetail || item.source_detail, `items[${index}].sourceDetail`, { maxLength: 255, fallback: '' }) || undefined,
      confidence: normalizeConfidence(item.confidence, `items[${index}].confidence`),
      needsReview: item.needsReview == null && item.needs_review == null ? undefined : Boolean(item.needsReview ?? item.needs_review)
    };
  });
}

function validateEntryBody(body) {
  const payload = requirePlainObject(body || {}, 'entry');
  const itemName = normalizeString(payload.itemName, 'itemName', { maxLength: 160, required: true });

  return {
    itemName,
    quantity: normalizeNumber(payload.quantity, 'quantity', { min: 0.001, max: 10000, required: true }),
    unit: normalizeString(payload.unit, 'unit', { maxLength: 32, fallback: 'serving' }),
    calories: normalizeNumber(payload.calories, 'calories', { min: 0, max: 20000, required: true }),
    protein: normalizeNumber(payload.protein, 'protein', { min: 0, max: 5000, required: true }),
    carbs: normalizeNumber(payload.carbs, 'carbs', { min: 0, max: 5000, required: true }),
    ...(Object.hasOwn(payload, 'fiber') ? { fiber: fiberValue(payload.fiber) } : {}),
    fat: normalizeNumber(payload.fat, 'fat', { min: 0, max: 5000, required: true }),
    consumedAt: normalizeIsoDateTime(payload.consumedAt, 'consumedAt')
  };
}

function validateSavedItemBody(body) {
  const payload = requirePlainObject(body || {}, 'saved item');
  const name = normalizeString(payload.name, 'name', { maxLength: 160, required: true });

  const normalized = {
    name,
    quantity: normalizeNumber(payload.quantity, 'quantity', { min: 0.001, max: 10000, fallback: 1 }),
    unit: normalizeString(payload.unit, 'unit', { maxLength: 32, fallback: 'serving' }),
    calories: normalizeNumber(payload.calories, 'calories', { min: 0, max: 20000 }),
    protein: normalizeNumber(payload.protein, 'protein', { min: 0, max: 5000 }),
    carbs: normalizeNumber(payload.carbs, 'carbs', { min: 0, max: 5000 }),
    ...(Object.hasOwn(payload, 'fiber') ? { fiber: fiberValue(payload.fiber) } : {}),
    fat: normalizeNumber(payload.fat, 'fat', { min: 0, max: 5000 })
  };

  if (Object.prototype.hasOwnProperty.call(payload, 'source')) {
    normalized.source = normalizeString(payload.source, 'source', { maxLength: 40, fallback: 'manual' });
  }
  if (Object.prototype.hasOwnProperty.call(payload, 'sourceDetail') || Object.prototype.hasOwnProperty.call(payload, 'source_detail')) {
    normalized.sourceDetail = normalizeString(payload.sourceDetail || payload.source_detail, 'sourceDetail', { maxLength: 255, fallback: '' });
  }

  if (Object.prototype.hasOwnProperty.call(payload, 'components')) {
    normalized.components = validateSavedItemComponents(payload.components);
  }

  return normalized;
}

function validateSavedItemComponents(rawComponents) {
  if (rawComponents == null) {
    return null;
  }
  if (!Array.isArray(rawComponents)) {
    throw new Error('components must be an array.');
  }
  if (rawComponents.length > 50) {
    throw new Error('components can include at most 50 items.');
  }

  const components = rawComponents.map((rawItem, index) => {
    const item = requirePlainObject(rawItem, `components[${index}]`);
    return {
      itemName: normalizeString(item.itemName || item.name, `components[${index}].itemName`, { maxLength: 160, required: true }),
      quantity: normalizeNumber(item.quantity, `components[${index}].quantity`, { min: 0.001, max: 10000, required: true }),
      unit: normalizeString(item.unit, `components[${index}].unit`, { maxLength: 32, fallback: 'serving' }),
      calories: normalizeNumber(item.calories, `components[${index}].calories`, { min: 0, max: 20000, required: true }),
      protein: normalizeNumber(item.protein, `components[${index}].protein`, { min: 0, max: 5000, required: true }),
      carbs: normalizeNumber(item.carbs, `components[${index}].carbs`, { min: 0, max: 5000, required: true }),
      ...(Object.hasOwn(item, 'fiber') ? { fiber: fiberValue(item.fiber) } : {}),
      fat: normalizeNumber(item.fat, `components[${index}].fat`, { min: 0, max: 5000, required: true })
    };
  });

  return components.length ? components : null;
}

const barcodeLookupCache = new Map();
const BARCODE_LOOKUP_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const BARCODE_LOOKUP_CACHE_MAX = 500;

function normalizeBarcode(value) {
  const barcode = String(value || '').replace(/\D/g, '');
  if (!/^\d{6,18}$/.test(barcode)) {
    throw new Error('Barcode must be 6 to 18 digits.');
  }
  return barcode;
}

function barcodeCacheGet(barcode) {
  const cached = barcodeLookupCache.get(barcode);
  if (!cached) return null;
  if (Date.now() > cached.expiresAt) {
    barcodeLookupCache.delete(barcode);
    return null;
  }
  return cached.value;
}

function barcodeCacheSet(barcode, value) {
  if (barcodeLookupCache.size >= BARCODE_LOOKUP_CACHE_MAX) {
    const oldestKey = barcodeLookupCache.keys().next().value;
    if (oldestKey) barcodeLookupCache.delete(oldestKey);
  }
  barcodeLookupCache.set(barcode, {
    value,
    expiresAt: Date.now() + BARCODE_LOOKUP_CACHE_TTL_MS
  });
}

function firstNonEmptyString(...values) {
  for (const value of values) {
    const normalized = String(value || '').trim();
    if (normalized) return normalized;
  }
  return '';
}

function firstFiniteNumber(...values) {
  for (const value of values) {
    const number = Number(value);
    if (Number.isFinite(number)) return number;
  }
  return null;
}

function servingGramsFromText(value) {
  const text = String(value || '');
  const match = text.match(/(\d+(?:[.,]\d+)?)\s*g\b/i);
  if (!match) return null;
  const grams = Number(match[1].replace(',', '.'));
  return Number.isFinite(grams) && grams > 0 ? grams : null;
}

function roundMacro(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  return Math.round(number * 10) / 10;
}

function barcodeItemFromOpenFoodFactsProduct(barcode, product) {
  const nutriments = product?.nutriments || {};
  const productName = firstNonEmptyString(product?.product_name_en, product?.product_name, product?.generic_name_en, product?.generic_name);
  const brand = firstNonEmptyString(product?.brands);
  const itemName = firstNonEmptyString(
    brand && productName && !productName.toLowerCase().includes(brand.toLowerCase()) ? `${brand} ${productName}` : productName,
    brand,
    `Barcode ${barcode}`
  ).slice(0, 160);
  const servingSize = firstNonEmptyString(product?.serving_size);
  const servingGrams = servingGramsFromText(servingSize);

  const servingCalories = firstFiniteNumber(nutriments['energy-kcal_serving'], nutriments.energy_kcal_serving);
  const servingProtein = firstFiniteNumber(nutriments.proteins_serving, nutriments.protein_serving);
  const servingCarbs = firstFiniteNumber(nutriments.carbohydrates_serving, nutriments.carbs_serving);
  const servingFat = firstFiniteNumber(nutriments.fat_serving);
  if ([servingCalories, servingProtein, servingCarbs, servingFat].every((value) => value != null)) {
    return {
      itemName,
      quantity: 1,
      unit: 'serving',
      calories: roundMacro(servingCalories),
      protein: roundMacro(servingProtein),
      carbs: roundMacro(servingCarbs),
      fiber: fiberValue(nutriments.fiber_serving),
      fat: roundMacro(servingFat)
    };
  }

  const calories100g = firstFiniteNumber(nutriments['energy-kcal_100g'], nutriments.energy_kcal_100g, nutriments['energy-kcal'], nutriments.energy_kcal);
  const protein100g = firstFiniteNumber(nutriments.proteins_100g, nutriments.protein_100g, nutriments.proteins, nutriments.protein);
  const carbs100g = firstFiniteNumber(nutriments.carbohydrates_100g, nutriments.carbs_100g, nutriments.carbohydrates, nutriments.carbs);
  const fat100g = firstFiniteNumber(nutriments.fat_100g, nutriments.fat);
  if ([calories100g, protein100g, carbs100g, fat100g].every((value) => value != null)) {
    const multiplier = servingGrams ? servingGrams / 100 : 1;
    return {
      itemName,
      quantity: servingGrams ? 1 : 100,
      unit: servingGrams ? 'serving' : 'g',
      calories: roundMacro(calories100g * multiplier),
      protein: roundMacro(protein100g * multiplier),
      carbs: roundMacro(carbs100g * multiplier),
      fiber: scaleFiber(nutriments.fiber_100g ?? nutriments.fiber, multiplier),
      fat: roundMacro(fat100g * multiplier)
    };
  }

  return null;
}

async function lookupOpenFoodFactsBarcode(barcode) {
  const cached = barcodeCacheGet(barcode);
  if (cached) return cached;

  const fields = [
    'code',
    'product_name',
    'product_name_en',
    'generic_name',
    'generic_name_en',
    'brands',
    'serving_size',
    'nutriments'
  ].join(',');
  const url = `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(barcode)}.json?fields=${fields}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7000);

  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'User-Agent': process.env.OPEN_FOOD_FACTS_USER_AGENT || 'Macrovana/1.0 (https://macrovana.com)'
      },
      signal: controller.signal
    });
    if (!response.ok) {
      throw new Error(`Open Food Facts returned ${response.status}.`);
    }

    const payload = await response.json();
    if (Number(payload.status) !== 1 || !payload.product) {
      const value = {
        barcode,
        found: false,
        source: 'openfoodfacts',
        message: 'Barcode was not found in Open Food Facts.'
      };
      barcodeCacheSet(barcode, value);
      return value;
    }

    const product = payload.product;
    const productName = firstNonEmptyString(product.product_name_en, product.product_name, product.generic_name_en, product.generic_name);
    const result = {
      barcode,
      found: true,
      source: 'openfoodfacts',
      productName: productName || null,
      brand: firstNonEmptyString(product.brands) || null,
      servingSize: firstNonEmptyString(product.serving_size) || null,
      item: barcodeItemFromOpenFoodFactsProduct(barcode, product),
      message: ''
    };
    if (!result.item) {
      result.message = 'Product was found, but nutrition data was incomplete.';
    }
    barcodeCacheSet(barcode, result);
    return result;
  } finally {
    clearTimeout(timeout);
  }
}

// ── Non-API routes (login, auth, health) ──

const loginHtmlRaw = fs.readFileSync(path.join(process.cwd(), 'public', 'login.html'), 'utf8');
const privacyHtmlRaw = fs.readFileSync(path.join(process.cwd(), 'public', 'privacy.html'), 'utf8');
const supportHtmlRaw = fs.readFileSync(path.join(process.cwd(), 'public', 'support.html'), 'utf8');
const termsHtmlRaw = fs.readFileSync(path.join(process.cwd(), 'public', 'terms.html'), 'utf8');
const publicBrandAssetPaths = new Map([
  ['/favicon.svg', path.join(process.cwd(), 'public', 'favicon.svg')],
  ['/logo-mark.svg', path.join(process.cwd(), 'public', 'logo-mark.svg')]
]);

app.get('/login', (req, res) => {
  if (hasAuthenticatedUser(req)) {
    return res.redirect('/');
  }

  let html = loginHtmlRaw;

  // Hide Apple button + divider when Apple Sign-In is not configured
  if (!isAppleAuthConfigured()) {
    html = html
      .replace(/<div class="login-divider">or<\/div>/, '')
      .replace(/<button id="apple-login-btn"[^]*?<\/button>/, '');
  }

  // Hide Google button when Google OAuth is not configured
  if (!googleClientId || !googleClientSecret) {
    html = html
      .replace(/<button id="google-login-btn"[^]*?<\/button>/, '');
    // Also remove divider if it's still there
    if (isAppleAuthConfigured()) {
      html = html.replace(/<div class="login-divider">or<\/div>/, '');
    }
  }

  res.type('html').send(html);
});

app.get('/login.js', (req, res) => {
  res.sendFile(path.join(process.cwd(), 'public', 'login.js'));
});

app.get(['/privacy', '/privacy.html'], (req, res) => {
  res.set('Cache-Control', isProduction ? 'public, max-age=3600' : 'no-cache');
  res.type('html').send(privacyHtmlRaw);
});

app.get(['/support', '/support.html'], (req, res) => {
  res.set('Cache-Control', isProduction ? 'public, max-age=3600' : 'no-cache');
  res.type('html').send(supportHtmlRaw);
});

app.get(['/terms', '/terms.html'], (req, res) => {
  res.set('Cache-Control', isProduction ? 'public, max-age=3600' : 'no-cache');
  res.type('html').send(termsHtmlRaw);
});

app.get(['/favicon.svg', '/logo-mark.svg'], (req, res) => {
  const assetPath = publicBrandAssetPaths.get(req.path);
  if (!assetPath) {
    return res.status(404).type('text').send('Not found.');
  }

  res.set('Cache-Control', isProduction ? 'public, max-age=3600' : 'no-cache');
  return res.sendFile(assetPath);
});

app.use('/auth', createRateLimiter({ windowMs: 15 * 60 * 1000, maxRequests: 30 }));

function redirectAfterOuraAuthorization(res, returnTo, result) {
  const params = new URLSearchParams(result);
  if (returnTo === 'ios') {
    return res.redirect(`dailymacros://oura/callback?${params.toString()}`);
  }
  return res.redirect(`/?${params.toString()}`);
}

app.get('/auth/oura/callback', async (req, res) => {
  try {
    const result = await ouraService.completeAuthorization({
      code: req.query.code,
      state: req.query.state,
      error: req.query.error,
      scope: req.query.scope
    });
    await logAudit(result.userId, 'connect', 'oura_connection', null, {
      scopes: result.grantedScopes
    });

    if (result.shouldInitialize) {
      setImmediate(() => {
        ouraService.initializeConnection(result.userId).catch((error) => {
          logJson('error', 'oura_initial_sync_failed', {
            userId: result.userId,
            message: safeErrorMessage(error)
          });
        });
      });
    }
    return redirectAfterOuraAuthorization(res, result.returnTo, {
      oura: 'connected',
      ...(result.configurationRequired ? { access: 'required' } : {})
    });
  } catch (error) {
    logJson('warn', 'oura_authorization_failed', { message: safeErrorMessage(error) });
    return redirectAfterOuraAuthorization(res, error.returnTo, {
      oura: 'error',
      message: safeErrorMessage(error)
    });
  }
});

app.get('/auth/google', async (req, res, next) => {
  if (localAuthBypassUser) {
    // Web auth bypass can also satisfy the legacy mobile Google redirect path.
    if (req.query.mobile === '1') {
      try {
        const persistedUser = await upsertUser(localAuthBypassUser);
        if (persistedUser.isDisabled) {
          return res.redirect('dailymacros://auth/callback?error=account_disabled');
        }
        const tokenResult = await createApiToken(persistedUser.id, 'DailyMacros iOS', null);
        const params = new URLSearchParams({
          token: tokenResult.token,
          name: persistedUser.name || '',
          email: persistedUser.email || '',
          id: persistedUser.id
        });
        return res.redirect(`dailymacros://auth/callback?${params.toString()}`);
      } catch (error) {
        return res.redirect('dailymacros://auth/callback?error=token_creation_failed');
      }
    }
    return res.redirect('/');
  }

  if (!googleClientId || !googleClientSecret) {
    return res.status(500).send('Google OAuth is not configured. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.');
  }

  // Store mobile flag in session so callback knows to return a token
  if (req.query.mobile === '1') {
    req.session.mobileAuth = true;
  }

  return passport.authenticate('google', { scope: ['profile', 'email'], state: true })(req, res, next);
});

app.get(
  '/auth/google/callback',
  (req, res, next) => {
    if (localAuthBypassUser) {
      return res.redirect('/');
    }

    if (!googleClientId || !googleClientSecret) {
      return res.status(500).send('Google OAuth is not configured.');
    }
    return next();
  },
  passport.authenticate('google', { failureRedirect: '/login?error=google_auth_failed' }),
  async (req, res) => {
    // Upsert user into the users table on every login
    let signedInUser = req.user;
    if (req.user && req.user.id) {
      try {
        signedInUser = await upsertUser(req.user);
        if (signedInUser.isDisabled) {
          return req.logout(() => {
            req.session.destroy(() => {
              res.redirect('/login?error=account_disabled');
            });
          });
        }
        await new Promise((resolve, reject) => {
          req.login(signedInUser, (loginErr) => (loginErr ? reject(loginErr) : resolve()));
        });
      } catch (_error) {
        // Don't block login if upsert fails
      }
    }

    // Mobile auth: create API token and redirect to app URL scheme
    if (req.session.mobileAuth) {
      delete req.session.mobileAuth;
      try {
        const tokenResult = await createApiToken(signedInUser.id, 'DailyMacros iOS', null);
        const params = new URLSearchParams({
          token: tokenResult.token,
          name: signedInUser.name || '',
          email: signedInUser.email || '',
          id: signedInUser.id
        });
        return res.redirect(`dailymacros://auth/callback?${params.toString()}`);
      } catch (error) {
        return res.redirect('dailymacros://auth/callback?error=token_creation_failed');
      }
    }

    res.redirect('/');
  }
);

// ── Google Sign-In (mobile / native OAuth code exchange) ──
// The iOS app uses its iOS OAuth client and redirects directly back to the app,
// then sends the authorization code here for a backend-issued API token.

app.post('/auth/google/mobile', express.json(), async (req, res) => {
  const { code, codeVerifier, redirectUri } = req.body || {};

  if (!googleIOSClientId) {
    return res.status(500).json({ error: 'Google iOS Sign-In is not configured on the server.' });
  }
  if (!code || !codeVerifier || !redirectUri) {
    return res.status(400).json({ error: 'code, codeVerifier, and redirectUri are required.' });
  }

  try {
    const tokenParams = new URLSearchParams({
      code,
      client_id: googleIOSClientId,
      code_verifier: codeVerifier,
      grant_type: 'authorization_code',
      redirect_uri: redirectUri
    });

    const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: tokenParams
    });
    const tokenPayload = await tokenResponse.json().catch(() => ({}));

    if (!tokenResponse.ok || !tokenPayload.id_token) {
      return res.status(401).json({ error: 'Unable to exchange Google authorization code.' });
    }

    const tokenInfoResponse = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(tokenPayload.id_token)}`
    );
    const tokenInfo = await tokenInfoResponse.json().catch(() => ({}));

    if (!tokenInfoResponse.ok || tokenInfo.aud !== googleIOSClientId || !tokenInfo.sub) {
      return res.status(401).json({ error: 'Invalid Google identity token.' });
    }

    if (tokenInfo.email && !normalizeGoogleTokenBoolean(tokenInfo.email_verified)) {
      return res.status(401).json({ error: 'Google email is not verified.' });
    }

    const user = {
      id: tokenInfo.sub,
      providerUserId: tokenInfo.sub,
      name: tokenInfo.name || tokenInfo.email || null,
      email: tokenInfo.email || null,
      picture: tokenInfo.picture || null,
      provider: 'google'
    };

    const persistedUser = await upsertUser(user);
    if (persistedUser.isDisabled) {
      return res.status(403).json({ error: 'This account has been disabled.' });
    }
    const tokenResult = await createApiToken(persistedUser.id, 'DailyMacros iOS', null);

    return res.json({
      ok: true,
      token: tokenResult.token,
      user: { id: persistedUser.id, name: persistedUser.name, email: persistedUser.email }
    });
  } catch (error) {
    return res.status(500).json({ error: 'Google mobile sign-in failed.' });
  }
});

// ── Apple Sign-In (web flow) ──

app.get('/auth/apple', (req, res) => {
  if (localAuthBypassUser) {
    return res.redirect('/');
  }

  if (!isAppleAuthConfigured()) {
    return res.redirect('/login?error=apple_not_configured');
  }

  const state = crypto.randomBytes(16).toString('hex');
  req.session.appleAuthState = state;

  const authUrl = appleSignin.getAuthorizationUrl({
    clientID: appleClientId,
    redirectUri: appleRedirectUri,
    scope: 'name email',
    responseMode: 'form_post',
    state
  });

  return res.redirect(authUrl);
});

// Apple posts form data to the callback (responseMode: form_post)
app.post('/auth/apple/callback', express.urlencoded({ extended: false }), async (req, res) => {
  if (localAuthBypassUser) {
    return res.redirect('/');
  }

  if (!isAppleAuthConfigured()) {
    return res.redirect('/login?error=apple_auth_failed');
  }

  const expectedState = req.session?.appleAuthState;
  if (req.session) {
    delete req.session.appleAuthState;
  }
  if (!expectedState || String(req.body?.state || '') !== String(expectedState)) {
    return res.redirect('/login?error=apple_auth_failed');
  }

  try {
    const { id_token: idToken, user: userJson } = req.body;

    if (!req.body.code) {
      return res.redirect('/login?error=apple_auth_failed');
    }

    const clientSecret = getAppleClientSecret();
    const tokenResponse = await appleSignin.getAuthorizationToken(req.body.code, {
      clientID: appleClientId,
      clientSecret,
      redirectUri: appleRedirectUri
    });

    const verifyToken = tokenResponse.id_token || idToken;
    const payload = await appleSignin.verifyIdToken(verifyToken, {
      audience: appleClientId,
      ignoreExpiration: false
    });

    // Apple only sends user info on first sign-in; parse it if present
    let userName = null;
    const userEmail = verifiedTokenEmail(payload);
    if (userJson) {
      try {
        const parsed = typeof userJson === 'string' ? JSON.parse(userJson) : userJson;
        if (parsed.name) {
          const parts = [parsed.name.firstName, parsed.name.lastName].filter(Boolean);
          userName = parts.join(' ') || null;
        }
      } catch (_e) { /* ignore parse errors */ }
    }

    const user = {
      id: `apple_${payload.sub}`,
      providerUserId: payload.sub,
      name: userName,
      email: userEmail,
      picture: null,
      provider: 'apple'
    };

    try {
      const persistedUser = await upsertUser(user);
      if (persistedUser.isDisabled) {
        return res.redirect('/login?error=account_disabled');
      }
      return req.login(persistedUser, (loginErr) => {
        if (loginErr) {
          return res.redirect('/login?error=apple_auth_failed');
        }
        return res.redirect('/');
      });
    } catch (_error) {
      return res.redirect('/login?error=apple_auth_failed');
    }
  } catch (error) {
    return res.redirect('/login?error=apple_auth_failed');
  }
});

// ── Apple Sign-In (mobile / token exchange) ──
// iOS app sends the Apple identity token; we verify and return an API token

app.post('/auth/apple/mobile', express.json(), async (req, res) => {
  const { identityToken, fullName } = req.body;

  if (!identityToken) {
    return res.status(400).json({ error: 'identityToken is required.' });
  }

  // Accept either the web Service ID or iOS Bundle ID as valid audiences
  const validAudiences = [appleClientId, appleBundleId].filter(Boolean);
  if (validAudiences.length === 0) {
    return res.status(500).json({ error: 'Apple Sign-In is not configured on the server.' });
  }

  try {
    const payload = await appleSignin.verifyIdToken(identityToken, {
      audience: validAudiences,
      ignoreExpiration: false
    });

    let userName = null;
    if (fullName) {
      const parts = [fullName.givenName, fullName.familyName].filter(Boolean);
      userName = parts.join(' ') || null;
    }

    const user = {
      id: `apple_${payload.sub}`,
      providerUserId: payload.sub,
      name: userName,
      email: verifiedTokenEmail(payload),
      picture: null,
      provider: 'apple'
    };

    const persistedUser = await upsertUser(user);
    if (persistedUser.isDisabled) {
      return res.status(403).json({ error: 'This account has been disabled.' });
    }

    // Create a long-lived API token for the mobile app
    const tokenResult = await createApiToken(persistedUser.id, 'DailyMacros iOS', null);

    return res.json({
      ok: true,
      token: tokenResult.token,
      user: { id: persistedUser.id, name: persistedUser.name, email: persistedUser.email }
    });
  } catch (error) {
    return res.status(401).json({ error: 'Invalid Apple identity token.' });
  }
});

app.post('/auth/dev/mobile', async (req, res) => {
  if (!localDevUser) {
    return res.status(404).json({ error: 'Dev auth bypass is not enabled.' });
  }

  try {
    const persistedUser = await upsertUser(localDevUser);
    if (persistedUser.isDisabled) {
      return res.status(403).json({ error: 'This account has been disabled.' });
    }
    const tokenResult = await createApiToken(persistedUser.id, 'DailyMacros iOS Dev', null);
    return res.json({
      ok: true,
      token: tokenResult.token,
      user: {
        id: persistedUser.id,
        name: persistedUser.name || null,
        email: persistedUser.email || null
      }
    });
  } catch (error) {
    return res.status(500).json({ error: 'Unable to create dev auth token.' });
  }
});

app.post('/auth/logout', enforceStateChangingSource, (req, res) => {
  req.logout(() => {
    req.session.destroy(() => {
      res.json({ ok: true });
    });
  });
});

function getVersionPayload() {
  return {
    appBuild,
    packageVersion: packageJson.version,
    nodeVersion: process.version,
    startedAt: startedAtIso,
    heicServerConversion: true
  };
}

async function performDataRetentionCleanup() {
  try {
    const result = await runDataRetentionCleanup();
    retentionCleanupState = {
      ...retentionCleanupState,
      ok: true,
      inventoryVersion: result.inventoryVersion,
      lastCompletedAt: result.completedAt,
      lastDeletedTotal: result.deletedTotal,
      lastErrorAt: null
    };
    logJson('info', 'data_retention_cleanup', {
      inventoryVersion: result.inventoryVersion,
      deletedTotal: result.deletedTotal,
      tables: result.tables
    });
    return result;
  } catch (error) {
    retentionCleanupState = {
      ...retentionCleanupState,
      ok: false,
      lastErrorAt: new Date().toISOString()
    };
    logJson('error', 'data_retention_cleanup_failed', {
      inventoryVersion: DATA_INVENTORY_VERSION,
      message: safeErrorMessage(error)
    });
    return null;
  }
}

function scheduleDataRetentionCleanup() {
  if (retentionCleanupTimer) {
    return retentionCleanupTimer;
  }
  retentionCleanupTimer = setInterval(() => {
    performDataRetentionCleanup().catch(() => {});
  }, RETENTION_CLEANUP_INTERVAL_MS);
  retentionCleanupTimer.unref?.();
  return retentionCleanupTimer;
}

function stopDataRetentionCleanup() {
  if (retentionCleanupTimer) {
    clearInterval(retentionCleanupTimer);
    retentionCleanupTimer = null;
  }
}

app.get('/version', (req, res) => {
  res.json(getVersionPayload());
});

app.get('/healthz', async (req, res) => {
  try {
    const database = await checkDatabaseHealth();
    return res.json({
      ok: true,
      app: 'ok',
      database,
      retention: retentionCleanupState,
      startedAt: startedAtIso
    });
  } catch (error) {
    logServerError(req, error, { status: 503, path: '/healthz' });
    return res.status(503).json({
      ok: false,
      app: 'degraded',
      database: {
        ok: false,
        error: 'Database health check failed.'
      },
      retention: retentionCleanupState,
      requestId: req.requestId,
      startedAt: startedAtIso
    });
  }
});

// ── API Router (mounted at /api/v1 and /api for backward compat) ──

const apiRouter = express.Router();

apiRouter.use(createClientMutationMiddleware({
  runClientMutation,
  userIdFromRequest: userIdFromReq
}));

// ── Durable plan-based feature gating for AI endpoints ──
function limitFromEnv(name, fallbackValue) {
  const parsed = Number(process.env[name]);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return fallbackValue;
  }
  return Math.floor(parsed);
}

function featureLabel(feature) {
  return String(feature || '')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

async function enforceDailyUsage(req, res, feature, limitKey, envName) {
  const userId = userIdFromReq(req);
  if (!userId) {
    return null;
  }

  const sub = await getSubscription(userId);
  const limits = getPlanLimits(sub.plan);
  const maxDaily = limitFromEnv(envName, limits[limitKey] || limits.dailyParses || 5);
  const usage = await consumeDailyUsage(userId, feature, maxDaily);
  if (usage.allowed) {
    return null;
  }

  return sendError(
    req,
    res,
    429,
    `Daily ${featureLabel(feature).toLowerCase()} limit reached (${usage.count}/${usage.limit}).`
  );
}

// Rate limiters on specific paths
apiRouter.use('/parse-meal', createRateLimiter({ windowMs: 60 * 1000, maxRequests: 15 }));
apiRouter.use('/parse-workout', createRateLimiter({ windowMs: 60 * 1000, maxRequests: 30 }));
apiRouter.use('/analysis', createRateLimiter({ windowMs: 10 * 60 * 1000, maxRequests: 5 }));
apiRouter.use('/barcode', createRateLimiter({ windowMs: 60 * 1000, maxRequests: 30 }));
apiRouter.use('/oura/sync', createRateLimiter({ windowMs: 5 * 60 * 1000, maxRequests: 5 }));


apiRouter.get('/me', (req, res) => {
  disableConditionalCaching(req, res);
  const tokenPolicy = getApiTokenPolicy();
  res.json({
    user: clientUserPayload(req.user),
    credential: req.authMode === 'bearer'
      ? {
          kind: 'mobile',
          expiresAt: req.authCredential?.expiresAt || null,
          rotateWithinDays: tokenPolicy.rotateWithinDays
        }
      : {
          kind: 'web',
          expiresAt: req.session?.cookie?.expires || null,
          rotateWithinDays: null
        }
  });
});

apiRouter.patch('/account/preferences', async (req, res) => {
  try {
    const body = requirePlainObject(req.body || {}, 'account preferences');
    const preferences = {};
    if (Object.prototype.hasOwnProperty.call(body, 'timezone')) {
      preferences.timezone = normalizeTimezone(body.timezone);
    }
    if (Object.prototype.hasOwnProperty.call(body, 'optionalDiagnosticsEnabled')) {
      if (typeof body.optionalDiagnosticsEnabled !== 'boolean') {
        return sendError(req, res, 400, 'optionalDiagnosticsEnabled must be a boolean.');
      }
      preferences.optionalDiagnosticsEnabled = body.optionalDiagnosticsEnabled;
    }

    const user = await updateUserPreferences(userIdFromReq(req), preferences);
    req.user = {
      ...req.user,
      ...user
    };
    logAudit(userIdFromReq(req), 'update', 'account_preferences', null, preferences);
    return res.json({ ok: true, user: clientUserPayload(req.user) });
  } catch (error) {
    return sendError(req, res, 400, error.message || 'Unable to update account preferences.');
  }
});

// ── Provider-neutral integration access ──

function permissionsForSource(permissions, source) {
  return permissions.filter((permission) => permission.source === source);
}

async function integrationAccessSources(req) {
  const userId = userIdFromReq(req);
  const [permissions, ouraStatus] = await Promise.all([
    listIntegrationDataPermissions(userId),
    ouraService.getStatus(userId)
  ]);
  const hasWorkoutPlannerIdentity = userHasProvider(req.user, 'google') || userHasProvider(req.user, 'local-dev');
  const workoutPlannerConfigured = Boolean(String(process.env.INTERNAL_SYNC_SECRET || '').trim());
  const ouraWorkoutsEnabled = ouraStatus.requestedScopes.includes('workout')
    && (!ouraStatus.connected || ouraStatus.grantedScopes.includes('workout'));

  return [
    buildSourceAccess({
      id: SOURCE_IDS.HEALTHKIT,
      displayName: 'Apple Health',
      // Apple Health authorization is device-owned and cannot be observed by
      // the server. Treat the built-in integration as connected here; Apple's
      // native authorization remains an additional gate on every iOS operation.
      connected: true,
      available: true,
      permissions: permissionsForSource(permissions, SOURCE_IDS.HEALTHKIT),
      sexualActivityEnabled: Boolean(req.user?.sexualActivityEnabled)
    }),
    buildSourceAccess({
      id: SOURCE_IDS.OURA,
      displayName: 'Oura Ring',
      connected: ouraStatus.connected,
      available: ouraStatus.configured,
      unavailableReason: ouraStatus.configured
        ? undefined
        : 'Oura is not configured on this server.',
      permissions: permissionsForSource(permissions, SOURCE_IDS.OURA),
      ouraWorkoutsEnabled
    }),
    buildSourceAccess({
      id: SOURCE_IDS.WORKOUT_PLANNER,
      displayName: 'Workout Planner',
      connected: hasWorkoutPlannerIdentity,
      available: hasWorkoutPlannerIdentity && workoutPlannerConfigured,
      unavailableReason: !hasWorkoutPlannerIdentity
        ? 'Workout Planner requires a linked Google account.'
        : !workoutPlannerConfigured
          ? 'Workout Planner sync is not configured on this server.'
          : undefined,
      permissions: permissionsForSource(permissions, SOURCE_IDS.WORKOUT_PLANNER)
    })
  ];
}

async function healthKitImportIsDisabled(req, dataType) {
  if (String(req.body?.source || '').trim().toLowerCase() !== SOURCE_IDS.HEALTHKIT) return false;
  return !(await isIntegrationDataAccessEnabled(
    userIdFromReq(req),
    SOURCE_IDS.HEALTHKIT,
    dataType,
    'read'
  ));
}

apiRouter.get('/integrations/access', async (req, res) => {
  try {
    disableConditionalCaching(req, res);
    return res.json({ sources: await integrationAccessSources(req) });
  } catch (error) {
    return sendError(req, res, 500, 'Unable to load integration access settings.', error);
  }
});

apiRouter.put('/integrations/:source/access', async (req, res) => {
  try {
    const userId = userIdFromReq(req);
    const sourceId = String(req.params.source || '').trim().toLowerCase();
    const sources = await integrationAccessSources(req);
    const current = sources.find((source) => source.id === sourceId);
    if (!current) return sendError(req, res, 404, 'Integration source not found.');
    if (sourceId !== SOURCE_IDS.HEALTHKIT && !current.connected) {
      return sendError(req, res, 409, 'Connect this integration before choosing data access.');
    }

    const selections = normalizeAccessSelection(sourceId, req.body, {
      sexualActivityEnabled: Boolean(req.user?.sexualActivityEnabled),
      ouraWorkoutsEnabled: current.dataTypes.some((dataType) => dataType.id === 'workouts')
    });
    if (!current.available && selections.some((selection) =>
      selection.readEnabled || selection.writeEnabled
    )) {
      return sendError(req, res, 409, current.unavailableReason || 'Integration source is unavailable.');
    }
    // Older app builds omit optional data types; keep the stored choice for
    // those instead of letting the replacement delete it.
    for (const dataType of current.dataTypes) {
      if (!dataType.optional || !dataType.selection) continue;
      if (selections.some((selection) => selection.dataType === dataType.id)) continue;
      selections.push({ dataType: dataType.id, ...dataType.selection });
    }
    await replaceIntegrationDataPermissions(userId, sourceId, selections);
    await logAudit(userId, 'update', 'integration_data_access', sourceId, {
      dataTypes: selections
    });

    if (sourceId === SOURCE_IDS.OURA && current.available) {
      setImmediate(() => {
        ouraService.initializeConnection(userId).catch((error) => {
          logJson('error', 'oura_access_sync_failed', {
            userId,
            message: safeErrorMessage(error)
          });
        });
      });
    }

    const updatedSources = await integrationAccessSources(req);
    return res.json(updatedSources.find((source) => source.id === sourceId));
  } catch (error) {
    return sendError(req, res, 400, error.message || 'Unable to save integration access settings.');
  }
});

// ── Oura Cloud connection and normalized data ──

apiRouter.get('/oura/status', async (req, res) => {
  try {
    disableConditionalCaching(req, res);
    return res.json(await ouraService.getStatus(userIdFromReq(req)));
  } catch (error) {
    return sendError(req, res, 500, 'Unable to load Oura connection status.', error);
  }
});

apiRouter.post('/oura/connect', async (req, res) => {
  try {
    const returnTo = req.body?.returnTo === 'ios' ? 'ios' : 'web';
    const result = await ouraService.createAuthorization(userIdFromReq(req), returnTo);
    await logAudit(userIdFromReq(req), 'authorize', 'oura_connection', null, { returnTo });
    return res.json(result);
  } catch (error) {
    const status = /not configured/i.test(error.message || '') ? 503 : 400;
    return sendError(req, res, status, error.message || 'Unable to start Oura authorization.', error);
  }
});

apiRouter.post('/oura/sync', async (req, res) => {
  try {
    const days = Math.min(Math.max(Number(req.body?.days) || 14, 1), 90);
    const result = await ouraService.syncUser(userIdFromReq(req), { days });
    await logAudit(userIdFromReq(req), 'sync', 'oura_connection', null, { days });
    return res.json({ ok: true, ...result });
  } catch (error) {
    const status = error?.code === 'integration_access_required' ? 409 : 400;
    return sendError(req, res, status, error.message || 'Unable to sync Oura data.');
  }
});

apiRouter.get('/oura/evidence', async (req, res) => {
  try {
    disableConditionalCaching(req, res);
    const [evidence, status] = await Promise.all([getOuraAcceptanceEvidence(userIdFromReq(req)), ouraService.getStatus(userIdFromReq(req))]);
    return res.json({ ...evidence, connection: { state: status.state, lastSyncedAt: status.lastSyncedAt,
      lastWebhookAt: status.lastWebhookAt, grantedScopes: status.grantedScopes, updateMode: status.updateMode,
      webhookSubscriptions: status.webhookSubscriptions, expectedWebhookSubscriptions: status.expectedWebhookSubscriptions } });
  } catch (error) { return sendError(req, res, 400, 'Unable to load sync evidence.'); }
});

apiRouter.get('/oura/recovery', async (req, res) => {
  try {
    disableConditionalCaching(req, res);
    const userId = userIdFromReq(req);
    const timezone = requestTimezone(req);
    const days = req.query.scope === 'month' ? 30 : req.query.scope === 'year' ? 365 : 7;
    const [documents, status, targets, sleep] = await Promise.all([
      ouraService.listDocuments(userId, { limit: 2000 }), ouraService.getStatus(userId),
      getMacroTargets(userId, undefined, { timezone }), listSleepEntries(userId, { limit: 500, scope: req.query.scope, timezone })
    ]);
    return res.json(buildRecovery({ documents, status, targetHours: Number(targets.sleep_hours) || 8, timezone, days, appEntries: sleep.entries }));
  } catch (error) { return sendError(req, res, 400, error.message || 'Unable to load recovery.'); }
});
apiRouter.put('/oura/sleep/:id/annotations', async (req, res) => {
  try {
    if (!await annotateOuraSleep(userIdFromReq(req), req.params.id, req.body || {})) return sendError(req, res, 404, 'Sleep record not found.');
    return res.json({ ok: true });
  } catch (error) { return sendError(req, res, 400, error.message); }
});
apiRouter.delete('/oura/sleep/:id', async (req, res) => {
  try {
    if (!await ignoreOuraSleep(userIdFromReq(req), req.params.id)) return sendError(req, res, 404, 'Sleep record not found.');
    return res.json({ ok: true });
  } catch (error) { return sendError(req, res, 400, error.message); }
});

apiRouter.get('/oura/documents', async (req, res) => {
  try {
    const options = {
      dataType: req.query.dataType ? normalizeString(req.query.dataType, 'dataType', { maxLength: 64 }) : null,
      startDate: req.query.startDate ? normalizeIsoDay(req.query.startDate, 'startDate') : null,
      endDate: req.query.endDate ? normalizeIsoDay(req.query.endDate, 'endDate') : null,
      limit: Math.min(normalizeLimit(req.query.limit, 500), 2000)
    };
    if (options.startDate && options.endDate && options.startDate > options.endDate) {
      return sendError(req, res, 400, 'startDate must be on or before endDate.');
    }
    disableConditionalCaching(req, res);
    const documents = await ouraService.listDocuments(userIdFromReq(req), options);
    return res.json({ documents });
  } catch (error) {
    return sendError(req, res, 400, error.message || 'Unable to load Oura data.');
  }
});

apiRouter.delete('/oura/connection', async (req, res) => {
  try {
    const result = await ouraService.disconnectUser(userIdFromReq(req));
    await logAudit(userIdFromReq(req), 'disconnect', 'oura_connection', null, { deleteData: true });
    return res.json(result);
  } catch (error) {
    return sendError(req, res, 400, error.message || 'Unable to disconnect Oura.');
  }
});

apiRouter.get('/version', (req, res) => {
  res.json(getVersionPayload());
});

apiRouter.get('/admin/accounts', requireAdmin, async (req, res) => {
  try {
    disableConditionalCaching(req, res);
    const limit = Math.min(normalizeLimit(req.query.limit, 25), 100);
    const offset = req.query.offset != null
      ? normalizeOffset(req.query.offset) || 0
      : (Math.max(1, Math.floor(normalizeNumber(req.query.page, 'page', { min: 1, max: 100000, fallback: 1 }))) - 1) * limit;
    const search = normalizeString(req.query.search || '', 'search', { maxLength: 320, fallback: '' });
    const result = await listAdminAccounts({ search, limit, offset });
    return res.json(result);
  } catch (error) {
    return sendError(req, res, 400, error.message || 'Unable to load accounts.');
  }
});

apiRouter.patch('/admin/accounts/:userId', requireAdmin, async (req, res) => {
  try {
    const targetUserId = normalizeString(req.params.userId, 'userId', { maxLength: 255, required: true });
    const body = requirePlainObject(req.body || {}, 'admin account update');
    const controls = {};

    if (Object.prototype.hasOwnProperty.call(body, 'isDisabled')) {
      if (typeof body.isDisabled !== 'boolean') {
        return sendError(req, res, 400, 'isDisabled must be a boolean.');
      }
      if (body.isDisabled && targetUserId === userIdFromReq(req)) {
        return sendError(req, res, 400, 'You cannot disable your own admin account.');
      }
      controls.isDisabled = body.isDisabled;
    }

    if (Object.prototype.hasOwnProperty.call(body, 'sexualActivityEnabled')) {
      if (typeof body.sexualActivityEnabled !== 'boolean') {
        return sendError(req, res, 400, 'sexualActivityEnabled must be a boolean.');
      }
      controls.sexualActivityEnabled = body.sexualActivityEnabled;
    }

    if (Object.prototype.hasOwnProperty.call(body, 'resetSetupTutorial')) {
      if (body.resetSetupTutorial !== true) {
        return sendError(req, res, 400, 'resetSetupTutorial must be true.');
      }
      controls.resetSetupTutorial = true;
    }

    const account = await updateAdminAccountControls(targetUserId, controls);
    logAudit(userIdFromReq(req), 'admin_update', 'user', targetUserId, controls);
    return res.json({ ok: true, account });
  } catch (error) {
    const message = error.message === 'Account not found.' ? error.message : (error.message || 'Unable to update account.');
    return sendError(req, res, error.message === 'Account not found.' ? 404 : 400, message);
  }
});

apiRouter.get('/admin/accounts/:userId/diagnostics', requireAdmin, async (req, res) => {
  try {
    const targetUserId = normalizeString(req.params.userId, 'userId', { maxLength: 255, required: true });
    const limit = Math.min(normalizeLimit(req.query.limit, 25), 100);
    const diagnostics = await listClientDiagnostics(targetUserId, { limit });
    return res.json({ diagnostics });
  } catch (error) {
    return sendError(req, res, 400, error.message || 'Unable to load diagnostics.');
  }
});

apiRouter.get('/admin/webhooks', requireAdmin, async (req, res) => {
  try {
    disableConditionalCaching(req, res);
    const failureLimit = Math.min(normalizeLimit(req.query.failureLimit, 50), 100);
    return res.json(await getWebhookOperationsSummary({ failureLimit }));
  } catch (error) {
    return sendError(req, res, 503, 'Unable to load provider event operations.', error);
  }
});

apiRouter.post('/admin/webhooks/:eventId/retry', requireAdmin, async (req, res) => {
  try {
    const eventId = normalizeNumber(req.params.eventId, 'eventId', {
      min: 1,
      max: Number.MAX_SAFE_INTEGER
    });
    const event = await retryWebhookEvent(eventId);
    if (!event) {
      return sendError(req, res, 409, 'Only failed provider events can be retried.');
    }
    await logAudit(userIdFromReq(req), 'retry', 'webhook_event', String(event.id), {
      provider: event.provider,
      eventType: event.eventType
    });
    return res.status(202).json({
      ok: true,
      event: {
        id: event.id,
        provider: event.provider,
        eventType: event.eventType,
        status: event.status,
        nextAttemptAt: event.nextAttemptAt
      }
    });
  } catch (error) {
    return sendError(req, res, 400, error.message || 'Unable to retry provider event.');
  }
});

apiRouter.post('/admin/webhooks/stripe/reconcile/:userId', requireAdmin, async (req, res) => {
  try {
    const targetUserId = normalizeString(req.params.userId, 'userId', {
      maxLength: 255,
      required: true
    });
    const result = await enqueueStripeReconciliation({ userId: targetUserId });
    if (!result.configured) {
      return sendError(req, res, 503, 'Stripe reconciliation is not configured.');
    }
    if (!result.enqueued) {
      return sendError(req, res, 404, 'No Stripe billing account was found.');
    }
    await logAudit(userIdFromReq(req), 'reconcile', 'subscription', targetUserId, {
      provider: 'stripe'
    });
    return res.status(202).json({ ok: true, enqueued: result.enqueued });
  } catch (error) {
    return sendError(req, res, 400, error.message || 'Unable to enqueue Stripe reconciliation.');
  }
});

apiRouter.post('/parse-meal', async (req, res) => {
  let hasImage = false;
  try {
    const body = requirePlainObject(req.body || {}, 'parse meal request');
    const consumedAt = normalizeIsoDateTime(body.consumedAt, 'consumedAt');
    const text = normalizeString(body.text, 'text', { maxLength: 4000, fallback: '' });
    const rawImageDataUrls = rawMealImageDataUrlsFromBody(body);
    hasImage = rawImageDataUrls.length > 0;

    if (!text.trim() && !hasImage) {
      return sendError(req, res, 400, 'Add a description, a photo, or both.');
    }

    const imageDataUrls = [];
    for (const rawImageDataUrl of rawImageDataUrls) {
      imageDataUrls.push(await normalizeMealImageDataUrl(rawImageDataUrl));
    }

    const mealLimitResponse = await enforceDailyUsage(
      req,
      res,
      'meal_parse',
      'mealParsesPerDay',
      'AI_DAILY_MEAL_PARSE_LIMIT'
    );
    if (mealLimitResponse) return mealLimitResponse;

    if (hasImage) {
      const photoLimitResponse = await enforceDailyUsage(
        req,
        res,
        'photo_parse',
        'photoParsesPerDay',
        'AI_DAILY_PHOTO_PARSE_LIMIT'
      );
      if (photoLimitResponse) return photoLimitResponse;
    }

    const parsed = await parseMealText({
      text,
      consumedAt,
      imageDataUrls
    });
    if (Array.isArray(parsed.items) && parsed.items.length) {
      const source = hasImage ? 'ai_photo' : 'ai_text';
      parsed.items = await applyFoodCorrections(
        userIdFromReq(req),
        parsed.items.map((item) => ({
          ...item,
          source,
          sourceDetail: hasImage ? 'Claude meal photo parse' : 'Claude meal text parse',
          needsReview: true
        }))
      );
      parsed.review = {
        needed: parsed.items.some((item) => item.needsReview !== false),
        source
      };
    }

    res.json(parsed);
  } catch (error) {
    const message = String(error?.message || 'Request failed');
    if (hasImage && message.includes('did not match the expected pattern')) {
      return sendError(req, res, 400, 'Photo format was not accepted. Please retry with a JPEG/PNG image or add a short description.');
    }
    return sendError(req, res, 400, error.message || 'Unable to parse meal.');
  }
});

apiRouter.get('/barcode/:barcode', async (req, res) => {
  let barcode = '';
  try {
    barcode = normalizeBarcode(req.params.barcode);
    const result = await lookupOpenFoodFactsBarcode(barcode);
    if (!result.found) {
      return sendError(req, res, 404, result.message || 'Barcode was not found.');
    }
    return res.json(result);
  } catch (error) {
    const message = error?.name === 'AbortError'
      ? 'Barcode lookup timed out. Please try again.'
      : (error.message || 'Unable to look up barcode.');
    const status = barcode ? 502 : 400;
    return sendError(req, res, status, message, error);
  }
});

apiRouter.post('/parse-workout', async (req, res) => {
  try {
    const body = requirePlainObject(req.body || {}, 'parse workout request');
    const text = normalizeString(body.text, 'text', { maxLength: 4000, fallback: '' });
    if (!text.trim()) {
      return sendError(req, res, 400, 'Add a workout description first.');
    }

    const limitResponse = await enforceDailyUsage(
      req,
      res,
      'workout_parse',
      'workoutParsesPerDay',
      'AI_DAILY_WORKOUT_PARSE_LIMIT'
    );
    if (limitResponse) return limitResponse;

    const parsed = await parseWorkoutText({ text });
    return res.json(parsed);
  } catch (error) {
    return sendError(req, res, 400, error.message || 'Unable to parse workout.');
  }
});

apiRouter.post('/sync-workouts', async (req, res) => {
  if (!req.user || (!userHasProvider(req.user, 'google') && !userHasProvider(req.user, 'local-dev'))) {
    return sendError(req, res, 403, 'Syncing requires a Google account.');
  }

  try {
    const userId = req.user.id;
    if (!(await isIntegrationDataAccessEnabled(
      userId,
      SOURCE_IDS.WORKOUT_PLANNER,
      'workouts',
      'read'
    ))) {
      return sendError(req, res, 403, 'Enable Workout Planner workout read access before syncing.');
    }
    const workoutPlannerUserId = userHasProvider(req.user, 'google')
      ? (await getProviderUserId(userId, 'google')) || userId
      : userId;
    const internalSecret = process.env.INTERNAL_SYNC_SECRET;
    const workoutApiUrl = process.env.WORKOUT_API_URL || 'http://workout_api:3001';

    if (!internalSecret) {
      logJson('warn', 'internal_sync_not_configured', { requestId: req.requestId });
      return sendError(req, res, 500, 'Internal sync is not configured on the server.');
    }

    // Fetch logs from Workout Planner API
    const response = await fetch(`${workoutApiUrl}/logs`, {
      headers: {
        'X-Internal-Sync-Secret': internalSecret,
        'X-Internal-User-Id': workoutPlannerUserId,
        'Accept': 'application/json'
      }
    });

    if (!response.ok) {
      const errorText = await response.text();
      logJson('error', 'workout_api_error', {
        requestId: req.requestId,
        status: response.status,
        message: errorText.slice(0, 500)
      });
      return sendError(req, res, 500, 'Failed to fetch workouts from Workout Planner service.');
    }

    const logs = await response.json();

    if (!Array.isArray(logs) || logs.length === 0) {
      return res.json({ message: 'No workouts found in Workout Planner.', syncedCount: 0 });
    }

    // Past 30 days filter
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    const filteredLogs = logs.filter(l =>
      (!l.status || l.status === 'finished') && (l.id || l._id || l.uuid)
      && new Date(l.startTime || l.date) >= thirtyDaysAgo);

    if (filteredLogs.length === 0) {
      return res.json({ message: 'No workouts found from the last 30 days.', syncedCount: 0 });
    }

    // addWorkoutEntry deduplicates by source/external ID, including user-deleted tombstones.
    // A calendar day can legitimately contain multiple sessions.
    let syncedCount = 0;
    for (const log of filteredLogs) {
      // Format log for the AI workout parser
      const items = log.exerciseItems || log.items || [];
      const exerciseSummary = items.map(item => {
        const setsSummary = (item.sets || []).map(s => `${s.reps || 0} reps @ ${s.weight || 0} lbs`).join(', ');
        return `${item.name || 'Exercise'}: ${setsSummary}`;
      }).join('. ');

      const text = `Workout: ${log.name || 'Unspecified'}. Exercises: ${exerciseSummary}. Notes: ${log.notes || ''}`;
      
      // Categorize with the AI workout parser
      const parsed = await parseWorkoutText({ text });

      // Calculate duration from logs if available
      let durationHours = parsed.durationHours;
      if (log.startTime && log.endTime) {
        const start = new Date(log.startTime);
        const end = new Date(log.endTime);
        const diffMs = end - start;
        if (diffMs > 0) {
          durationHours = Number((diffMs / (1000 * 60 * 60)).toFixed(2));
          // If we have a real duration, re-estimate calories based on it if the AI inferred a very different duration
          if (Math.abs(durationHours - parsed.durationHours) > 0.2) {
             parsed.caloriesBurned = estimateWorkoutCalories(`${text} ${parsed.description}`, durationHours, parsed.intensity);
          }
        }
      }
      
      // Save to PG
      const result = await addWorkoutEntry(userId, {
        description: parsed.description,
        intensity: parsed.intensity,
        durationHours: durationHours,
        caloriesBurned: parsed.caloriesBurned,
        loggedAt: log.startTime || (log.date ? `${log.date}T09:00:00` : new Date().toISOString()),
        source: 'workout_planner',
        externalId: log.id || log._id || log.uuid || null
      });

      if (result.created !== false) {
        syncedCount++;
      }
    }

    return res.json({
      message: syncedCount > 0 ? `Successfully synced ${syncedCount} workout(s).` : 'No new workouts to sync.',
      syncedCount
    });
  } catch (error) {
    return sendError(req, res, 500, 'Failed to sync workouts from Workout Planner.', error);
  }
});

apiRouter.post('/entries/bulk', async (req, res) => {
  try {
    const body = requirePlainObject(req.body || {}, 'bulk entries request');
    const consumedAt = normalizeIsoDateTime(body.consumedAt, 'consumedAt');
    let rows = validateItems(body.items, consumedAt);
    const defaultSource = normalizeString(body.source, 'source', { maxLength: 40, fallback: '' }) || null;

    if (!rows.length) {
      return sendError(req, res, 400, 'At least one item is required.');
    }

    if (defaultSource) {
      rows = rows.map((row) => ({
        ...row,
        source: row.source || defaultSource,
        sourceDetail: row.sourceDetail || body.sourceDetail || body.source_detail || null
      }));
    }
    rows = await applyFoodCorrections(userIdFromReq(req), rows);

    const mealName = normalizeString(body.mealName, 'mealName', { maxLength: 160, fallback: '' }) || null;
    const mealGroup = rows.length > 1 && mealName ? crypto.randomUUID() : null;
    const mealQuantity = normalizeNumber(body.mealQuantity, 'mealQuantity', {
      min: 0.001,
      max: 10000,
      fallback: 1
    });
    const mealUnit = normalizeString(body.mealUnit, 'mealUnit', { maxLength: 32, fallback: 'serving' });
    const itemsAreMealUnit = body.itemsAreMealUnit === true;
    if (mealGroup && itemsAreMealUnit) {
      rows = scaleMealUnitRows(rows, mealQuantity);
    }
    for (const row of rows) {
      row.mealGroup = mealGroup;
      row.mealName = mealName;
      row.mealQuantity = mealQuantity;
      row.mealUnit = mealUnit;
    }

    const saveItems = (Array.isArray(body.saveItems) ? body.saveItems.slice(0, 50) : [])
      .map(validateSavedItemBody);
    const userId = userIdFromReq(req);
    const savedIds = await addEntries(userId, rows, saveItems);

    logAudit(userId, 'create', 'entries', null, { count: rows.length });
    return res.json({ ok: true, savedIds });
  } catch (error) {
    return sendError(req, res, 400, error.message);
  }
});

apiRouter.put('/entries/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid entry id.' });
    }

    const payload = validateEntryBody(req.body || {});
    const userId = userIdFromReq(req);
    const changes = await updateEntry(userId, id, payload);

    if (!changes) {
      return res.status(404).json({ error: 'Entry not found.' });
    }

    logAudit(userId, 'update', 'entry', String(id));
    return res.json({ ok: true });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

apiRouter.delete('/entries/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid entry id.' });
    }

    const userId = userIdFromReq(req);
    const changes = await deleteEntry(userId, id);
    if (!changes) {
      return res.status(404).json({ error: 'Entry not found.' });
    }

    logAudit(userId, 'delete', 'entry', String(id));
    return res.json({ ok: true });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

apiRouter.put('/meal-group/:mealGroup/scale', async (req, res) => {
  try {
    const { mealGroup } = req.params;
    if (!mealGroup) {
      return res.status(400).json({ error: 'mealGroup is required.' });
    }
    const quantity = normalizeNumber(req.body.quantity, 'quantity', { min: 0.001, max: 10000, required: true });
    const unit = String(req.body.unit || 'serving').trim();
    const name = req.body.name ? String(req.body.name).trim() : null;
    let consumedAt;
    if (Object.prototype.hasOwnProperty.call(req.body, 'consumedAt')) {
      if (typeof req.body.consumedAt !== 'string' || !req.body.consumedAt.trim()) {
        return res.status(400).json({ error: 'consumedAt must be a valid date/time.' });
      }
      consumedAt = normalizeIsoDateTime(req.body.consumedAt, 'consumedAt');
    }
    const updated = await scaleMealGroup(userIdFromReq(req), mealGroup, quantity, unit, name, consumedAt);
    if (!updated) {
      return res.status(404).json({ error: 'Meal group not found.' });
    }
    return res.json({ ok: true, updated });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

apiRouter.post('/entries/combine', async (req, res) => {
  try {
    const userId = userIdFromReq(req);
    const { entryIds, mealName } = req.body;
    if (!Array.isArray(entryIds) || entryIds.length < 2) {
      return res.status(400).json({ error: 'At least two entry IDs are required.' });
    }
    const ids = entryIds.map(Number).filter(Number.isFinite);
    if (ids.length < 2) {
      return res.status(400).json({ error: 'At least two valid entry IDs are required.' });
    }
    const quantity = normalizeNumber(req.body.quantity, 'quantity', { min: 0.001, max: 10000, fallback: 1 });
    const unit = req.body.unit ? String(req.body.unit).trim() : 'serving';
    const mealGroup = await combineEntries(userId, ids, mealName ? String(mealName).trim() : null, quantity, unit);
    logAudit(userId, 'combine', 'entries', mealGroup);
    return res.json({ ok: true, mealGroup });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

apiRouter.post('/meal-group/:mealGroup/split', async (req, res) => {
  try {
    const { mealGroup } = req.params;
    if (!mealGroup) {
      return res.status(400).json({ error: 'mealGroup is required.' });
    }
    const count = await splitMealGroup(userIdFromReq(req), mealGroup);
    if (!count) {
      return res.status(404).json({ error: 'Meal group not found.' });
    }
    logAudit(userIdFromReq(req), 'split', 'meal_group', mealGroup);
    return res.json({ ok: true, count });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

apiRouter.post('/entries/:id/remove-from-group', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Entry ID is required.' });
    }
    await removeFromMealGroup(userIdFromReq(req), id);
    logAudit(userIdFromReq(req), 'remove_from_group', 'entry', String(id));
    return res.json({ ok: true });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

apiRouter.get('/saved-items', async (req, res) => {
  try {
    const items = await listSavedItems(userIdFromReq(req));
    res.json(items);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

apiRouter.post('/saved-items', async (req, res) => {
  try {
    const userId = userIdFromReq(req);
    const id = await addSavedItem(userId, validateSavedItemBody(req.body || {}));
    logAudit(userId, 'create', 'saved_item', String(id));
    res.json({ id });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

apiRouter.put('/saved-items/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid saved item id.' });
    }

    const userId = userIdFromReq(req);
    const payload = validateSavedItemBody(req.body || {});
    const changes = await updateSavedItem(userId, id, payload);

    if (!changes) {
      return res.status(404).json({ error: 'Saved item not found.' });
    }

    logAudit(userId, 'update', 'saved_item', String(id));
    return res.json({ ok: true });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

apiRouter.delete('/saved-items/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid saved item id.' });
    }

    const userId = userIdFromReq(req);
    const changes = await deleteSavedItem(userId, id);
    if (!changes) {
      return res.status(404).json({ error: 'Saved item not found.' });
    }

    logAudit(userId, 'delete', 'saved_item', String(id));
    return res.json({ ok: true });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

apiRouter.post('/quick-add', async (req, res) => {
  try {
    const consumedAt = req.body.consumedAt || todayIsoString();
    const entry = await quickAddFromSaved(
      userIdFromReq(req),
      req.body.savedItemId,
      req.body.multiplier,
      consumedAt
    );

    if (!entry) {
      return res.status(404).json({ error: 'Saved item not found.' });
    }

    return res.json({ ok: true, entry });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

apiRouter.post('/starter-quick-adds', async (req, res) => {
  try {
    const userId = userIdFromReq(req);
    const result = await addStarterQuickAdds(userId);
    logAudit(userId, 'create', 'starter_quick_adds', null, { addedCount: result.addedCount });
    return res.json({ ok: true, ...result });
  } catch (error) {
    return sendError(req, res, 400, error.message || 'Unable to add starter quick adds.');
  }
});

apiRouter.post('/entries/copy-day', async (req, res) => {
  try {
    const body = requirePlainObject(req.body || {}, 'copy day request');
    const sourceDay = normalizeString(body.sourceDay, 'sourceDay', { maxLength: 10, required: true });
    const targetDay = normalizeString(body.targetDay, 'targetDay', { maxLength: 10, required: true });
    const timezone = requestTimezone(req);
    const result = await copyEntriesForLocalDay(userIdFromReq(req), sourceDay, targetDay, timezone);
    logAudit(userIdFromReq(req), 'copy', 'entries', null, { sourceDay, targetDay, copiedCount: result.copiedCount });
    return res.json({ ok: true, ...result });
  } catch (error) {
    return sendError(req, res, 400, error.message || 'Unable to copy entries.');
  }
});

apiRouter.post('/entries/copy-to-today', async (req, res) => {
  try {
    const body = requirePlainObject(req.body || {}, 'copy entry request');
    const timezone = requestTimezone(req);
    const hasEntryId = body.entryId != null && body.entryId !== '';
    const entryId = hasEntryId ? Number(body.entryId) : null;
    const mealGroup = normalizeString(body.mealGroup, 'mealGroup', { maxLength: 160, fallback: '' }) || null;
    const targetDay = normalizeString(body.targetDay, 'targetDay', { maxLength: 10, fallback: '' }) || undefined;

    if (hasEntryId && mealGroup) {
      return sendError(req, res, 400, 'Choose either entryId or mealGroup, not both.');
    }
    if (!hasEntryId && !mealGroup) {
      return sendError(req, res, 400, 'entryId or mealGroup is required.');
    }
    if (hasEntryId && (!Number.isInteger(entryId) || entryId <= 0)) {
      return sendError(req, res, 400, 'Invalid entry id.');
    }

    const result = await copyEntriesToLocalDay(userIdFromReq(req), {
      entryId,
      mealGroup,
      targetDay,
      timezone
    });
    logAudit(userIdFromReq(req), 'copy', mealGroup ? 'meal_group' : 'entry', mealGroup || String(entryId), {
      targetDay: targetDay || null,
      copiedCount: result.copiedCount
    });
    return res.json({ ok: true, ...result });
  } catch (error) {
    return sendError(req, res, 400, error.message || 'Unable to copy entry to today.');
  }
});

apiRouter.post('/claim-legacy-data', async (req, res) => {
  try {
    const result = await claimLegacyData(userIdFromReq(req));
    return res.json({ ok: true, ...result });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

apiRouter.put('/macro-targets/:macro', async (req, res) => {
  try {
    const macro = String(req.params.macro || '').toLowerCase();
    const target = Number(req.body?.target);
    const effectiveDate = req.body?.effectiveDate || req.body?.effective_date;
    const timezone = requestTimezone(req);
    const updated = await setMacroTarget(userIdFromReq(req), macro, target, { effectiveDate, timezone });
    return res.json({ ok: true, ...updated });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});



const checkinService = require('./checkins').createCheckinService(getPool());
apiRouter.get('/checkins', async (req,res) => {
  try { res.set('Cache-Control','no-store').json(await checkinService.list(userIdFromReq(req), requestTimezone(req), req.query.offset)); }
  catch { res.status(400).json({ error: 'Unable to load check-ins.' }); }
});
apiRouter.post('/checkins', async (req,res) => {
  try { res.json(await checkinService.save(userIdFromReq(req), req.body, requestTimezone(req))); }
  catch (error) { res.status(400).json({ error: error.message }); }
});
apiRouter.put('/checkins/:id/photos/:view', async (req,res) => {
  try { res.json(await checkinService.putPhoto(userIdFromReq(req), req.params.id, req.params.view, req.body.base64)); }
  catch { res.status(400).json({ error: 'Unable to save photo. Use a supported image under 9 MB and check storage configuration.' }); }
});
apiRouter.get('/checkin-photos/:id', async (req,res) => {
  try { res.set('Cache-Control','no-store').json(await checkinService.photoURL(userIdFromReq(req), req.params.id)); }
  catch { res.status(404).json({ error: 'Photo unavailable.' }); }
});
apiRouter.delete('/checkin-photos/:id', async (req,res) => {
  try { await checkinService.deletePhoto(userIdFromReq(req),req.params.id); res.json({ok:true}); }
  catch { res.status(400).json({error:'Unable to delete photo. Please retry.'}); }
});
apiRouter.delete('/checkins/:id', async (req,res) => {
  try { await checkinService.delete(userIdFromReq(req),req.params.id); res.json({ok:true}); }
  catch { res.status(400).json({error:'Unable to delete check-in. Please retry.'}); }
});

apiRouter.get('/waist', async (req, res) => {
  try { res.json(await listWaistEntries(userIdFromReq(req), { timezone: requestTimezone(req), offset: normalizeOffset(req.query.offset), unlinked: req.query.unlinked === 'true' })); }
  catch (error) { res.status(400).json({ error: error.message }); }
});
for (const method of ['post', 'put', 'delete']) {
  apiRouter[method](method === 'post' ? '/waist' : '/waist/:id', async (req, res) => {
    try {
      const id = method === 'post' ? null : Number(req.params.id);
      if (method !== 'post' && (!Number.isSafeInteger(id) || id <= 0)) return res.status(400).json({ error: 'Invalid waist measurement id.' });
      const userId = userIdFromReq(req);
      const result = method === 'delete' ? await deleteWaistEntry(userId, id) : await saveWaistEntry(userId, req.body || {}, id);
      if (!result) return res.status(404).json({ error: 'Waist measurement not found.' });
      logAudit(userId, method === 'post' ? 'create' : method === 'put' ? 'update' : 'delete', 'waist_entry', String(id || result.id));
      res.json({ ok: true, ...(method === 'delete' ? {} : result) });
    } catch (error) { res.status(400).json({ error: error.message }); }
  });
}

apiRouter.get('/weights', async (req, res) => {
  try {
    const limit = normalizeLimit(req.query.limit);
    const offset = normalizeOffset(req.query.offset);
    const scope = normalizeScope(req.query.scope);
    const tz = requestTimezone(req);
    const data = await listWeightEntries(userIdFromReq(req), { limit, offset, scope, timezone: tz });
    res.json(data);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

apiRouter.get('/weight-target', async (req, res) => {
  try {
    const tz = requestTimezone(req);
    const target = await getWeightTarget(userIdFromReq(req), undefined, { timezone: tz });
    res.json(target);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

apiRouter.put('/weight-target', async (req, res) => {
  try {
    const timezone = requestTimezone(req);
    const target = await setWeightTarget(userIdFromReq(req), { ...(req.body || {}), tz: timezone });
    res.json({ ok: true, ...target });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

apiRouter.delete('/weight-target', async (req, res) => {
  try {
    const timezone = requestTimezone(req);
    const target = await clearWeightTarget(userIdFromReq(req), { ...(req.body || {}), tz: timezone });
    res.json({ ok: true, ...target });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

apiRouter.post('/weights', async (req, res) => {
  try {
    if (await healthKitImportIsDisabled(req, 'weight')) {
      return sendError(req, res, 403, 'Enable Apple Health weight read access before importing.');
    }
    const userId = userIdFromReq(req);
    const result = await addWeightEntry(userId, req.body || {});
    if (result.created !== false) {
      logAudit(userId, 'create', 'weight_entry', result.id ? String(result.id) : undefined);
    }
    res.json({ ok: true, ...result });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

apiRouter.put('/weights/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid weight entry id.' });
    }

    const userId = userIdFromReq(req);
    const changes = await updateWeightEntry(userId, id, req.body || {});
    if (!changes) {
      return res.status(404).json({ error: 'Weight entry not found.' });
    }

    logAudit(userId, 'update', 'weight_entry', String(id));
    return res.json({ ok: true });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

apiRouter.delete('/weights/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid weight entry id.' });
    }

    const userId = userIdFromReq(req);
    const changes = await deleteWeightEntry(userId, id);
    if (!changes) {
      return res.status(404).json({ error: 'Weight entry not found.' });
    }

    logAudit(userId, 'delete', 'weight_entry', String(id));
    return res.json({ ok: true });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

// Legacy compat: POST-based delete (kept for existing frontend)
apiRouter.post('/weights/:id/delete', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid weight entry id.' });
    }

    const userId = userIdFromReq(req);
    const changes = await deleteWeightEntry(userId, id);
    if (!changes) {
      return res.status(404).json({ error: 'Weight entry not found.' });
    }

    logAudit(userId, 'delete', 'weight_entry', String(id));
    return res.json({ ok: true });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

apiRouter.post('/weights/delete', async (req, res) => {
  try {
    const id = Number(req.body?.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid weight entry id.' });
    }

    const userId = userIdFromReq(req);
    const changes = await deleteWeightEntry(userId, id);
    if (!changes) {
      return res.status(404).json({ error: 'Weight entry not found.' });
    }

    logAudit(userId, 'delete', 'weight_entry', String(id));
    return res.json({ ok: true });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

apiRouter.get('/workouts', async (req, res) => {
  try {
    const limit = normalizeLimit(req.query.limit);
    const offset = normalizeOffset(req.query.offset);
    const scope = normalizeScope(req.query.scope);
    const tz = requestTimezone(req);
    const data = await listWorkoutEntries(userIdFromReq(req), { limit, offset, scope, timezone: tz });
    res.json(data);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

apiRouter.post('/workouts', async (req, res) => {
  try {
    if (await healthKitImportIsDisabled(req, 'workouts')) {
      return sendError(req, res, 403, 'Enable Apple Health workout read access before importing.');
    }
    const userId = userIdFromReq(req);
    const result = await addWorkoutEntry(userId, req.body || {});
    if (result.created !== false) {
      logAudit(userId, 'create', 'workout_entry', result.id ? String(result.id) : undefined);
    }
    res.json({ ok: true, ...result });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

apiRouter.put('/workouts/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid workout entry id.' });
    }

    const userId = userIdFromReq(req);
    const changes = await updateWorkoutEntry(userId, id, req.body || {});
    if (!changes) {
      return res.status(404).json({ error: 'Workout entry not found.' });
    }

    logAudit(userId, 'update', 'workout_entry', String(id));
    return res.json({ ok: true });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

apiRouter.delete('/workouts/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid workout entry id.' });
    }

    const userId = userIdFromReq(req);
    const changes = await deleteWorkoutEntry(userId, id);
    if (!changes) {
      return res.status(404).json({ error: 'Workout entry not found.' });
    }

    logAudit(userId, 'delete', 'workout_entry', String(id));
    return res.json({ ok: true });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

// Legacy compat: POST-based update (kept for existing frontend)
apiRouter.post('/workouts/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid workout entry id.' });
    }

    const userId = userIdFromReq(req);
    const changes = await updateWorkoutEntry(userId, id, req.body || {});
    if (!changes) {
      return res.status(404).json({ error: 'Workout entry not found.' });
    }

    logAudit(userId, 'update', 'workout_entry', String(id));
    return res.json({ ok: true });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

// ── Sexual Activity (Health) endpoints ──

apiRouter.use('/sexual-activity', requireSexualActivityAccess);

apiRouter.get('/sexual-activity', async (req, res) => {
  try {
    const limit = normalizeLimit(req.query.limit);
    const offset = normalizeOffset(req.query.offset);
    const scope = normalizeScope(req.query.scope);
    const tz = requestTimezone(req);
    const data = await listSexualActivityEntries(userIdFromReq(req), { limit, offset, scope, timezone: tz });
    res.json(data);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

apiRouter.post('/sexual-activity', async (req, res) => {
  try {
    if (await healthKitImportIsDisabled(req, 'sexual_activity')) {
      return sendError(req, res, 403, 'Enable Apple Health sexual activity read access before importing.');
    }
    const userId = userIdFromReq(req);
    const result = await addSexualActivityEntry(userId, req.body || {});
    if (result.created !== false) {
      logAudit(userId, 'create', 'sexual_activity_entry', result.id ? String(result.id) : undefined);
    }
    res.json({ ok: true, ...result });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

apiRouter.put('/sexual-activity/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid entry id.' });
    }
    const userId = userIdFromReq(req);
    const changes = await updateSexualActivityEntry(userId, id, req.body || {});
    if (!changes) {
      return res.status(404).json({ error: 'Entry not found.' });
    }
    logAudit(userId, 'update', 'sexual_activity_entry', String(id));
    return res.json({ ok: true });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

apiRouter.delete('/sexual-activity/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid entry id.' });
    }
    const userId = userIdFromReq(req);
    const changes = await deleteSexualActivityEntry(userId, id);
    if (!changes) {
      return res.status(404).json({ error: 'Entry not found.' });
    }
    logAudit(userId, 'delete', 'sexual_activity_entry', String(id));
    return res.json({ ok: true });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

// ── Sleep endpoints ──

// ── Apple Health daily metrics (steps, energy, exercise, heart) ──

apiRouter.get('/health-metrics', async (req, res) => {
  try {
    const scope = normalizeScope(req.query.scope);
    const window = healthMetricsWindow(scope, requestTimezone(req));
    if (!(await isHealthMetricsAvailable())) {
      return res.json(buildHealthMetricsResponse(scope, [], window, { enabled: false }));
    }
    const rows = await listHealthDailyMetrics(userIdFromReq(req), {
      startDay: window.previous.start,
      endDay: window.current.end
    });
    return res.json(buildHealthMetricsResponse(scope, rows, window));
  } catch (error) {
    return sendError(req, res, 500, 'Unable to load Apple Health metrics.', error);
  }
});

apiRouter.post('/health-metrics', async (req, res) => {
  let payload;
  try {
    payload = normalizeHealthMetricsPayload(req.body);
  } catch (error) {
    return sendError(req, res, 400, error.message);
  }
  try {
    const userId = userIdFromReq(req);
    const enabledGroups = new Set();
    for (const group of new Set(payload.items.map((item) => item.group))) {
      if (await isIntegrationDataAccessEnabled(userId, SOURCE_IDS.HEALTHKIT, group, 'read')) {
        enabledGroups.add(group);
      }
    }
    const items = payload.items.filter((item) => enabledGroups.has(item.group));
    const skipped = payload.items.length - items.length;
    if (!items.length) {
      return sendError(req, res, 403, 'Enable Apple Health Activity or Heart read access before importing.');
    }
    if (!(await isHealthMetricsAvailable())) {
      return sendError(req, res, 503, 'Apple Health activity and heart metrics are not available on this server yet.');
    }
    // Until the owner runs db:migrate:health-metrics-v2, the table's CHECK
    // only accepts the original metrics: newer ones are skipped (and named, so
    // the device keeps its backfill pending) instead of failing the batch.
    const accepted = new Set(await healthMetricIdsAccepted());
    const writable = items.filter((item) => accepted.has(item.metric));
    const unsupportedMetrics = [...new Set(items.filter((item) => !accepted.has(item.metric)).map((item) => item.metric))].sort();
    const totalSkipped = skipped + items.length - writable.length;
    const upserted = writable.length ? await upsertHealthDailyMetrics(userId, writable) : 0;
    await logAudit(userId, 'import', 'health_daily_metrics', SOURCE_IDS.HEALTHKIT, {
      upserted,
      skipped: totalSkipped,
      groups: [...enabledGroups].sort(),
      ...(unsupportedMetrics.length ? { unsupportedMetrics } : {})
    });
    return res.json({ upserted, skipped: totalSkipped, unsupportedMetrics });
  } catch (error) {
    return sendError(req, res, 500, 'Unable to import Apple Health metrics.', error);
  }
});

apiRouter.get('/sleep', async (req, res) => {
  try {
    const limit = normalizeLimit(req.query.limit);
    const offset = normalizeOffset(req.query.offset);
    const scope = normalizeScope(req.query.scope);
    const tz = requestTimezone(req);
    const data = await listSleepEntries(userIdFromReq(req), { limit, offset, scope, timezone: tz });
    res.json(data);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

apiRouter.post('/sleep', async (req, res) => {
  try {
    if (await healthKitImportIsDisabled(req, 'sleep')) {
      return sendError(req, res, 403, 'Enable Apple Health sleep read access before importing.');
    }
    const userId = userIdFromReq(req);
    const result = await addSleepEntry(userId, req.body || {});
    if (result.created !== false) {
      logAudit(userId, 'create', 'sleep_entry', result.id ? String(result.id) : undefined);
    }
    res.json({ ok: true, ...result });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

apiRouter.put('/sleep/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid entry id.' });
    }
    const userId = userIdFromReq(req);
    const changes = await updateSleepEntry(userId, id, req.body || {});
    if (!changes) {
      return res.status(404).json({ error: 'Entry not found.' });
    }
    logAudit(userId, 'update', 'sleep_entry', String(id));
    return res.json({ ok: true });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

apiRouter.delete('/sleep/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid entry id.' });
    }
    const userId = userIdFromReq(req);
    const changes = await deleteSleepEntry(userId, id);
    if (!changes) {
      return res.status(404).json({ error: 'Entry not found.' });
    }
    logAudit(userId, 'delete', 'sleep_entry', String(id));
    return res.json({ ok: true });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

apiRouter.get('/analysis/latest', async (req, res) => {
  try {
    const latest = await getLatestAnalysisReport(userIdFromReq(req));
    return res.json({ report: latest });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

apiRouter.get('/coach/weekly-recap', async (req, res) => {
  try {
    const tz = requestTimezone(req);
    const snapshot = await getAnalysisSnapshot(userIdFromReq(req), 14, tz);
    const recap = buildWeeklyRecap(snapshot);
    return res.json({ recap });
  } catch (error) {
    return sendError(req, res, 400, error.message || 'Unable to build weekly recap.');
  }
});

apiRouter.post('/analysis', async (req, res) => {
  try {
    const userId = userIdFromReq(req);
    const body = requirePlainObject(req.body || {}, 'analysis request');
    const days = normalizeAnalysisDays(body.days);
    const tz = requestTimezone(req);
    const limitResponse = await enforceDailyUsage(
      req,
      res,
      'analysis',
      'analysisPerDay',
      'AI_DAILY_ANALYSIS_LIMIT'
    );
    if (limitResponse) return limitResponse;

    const snapshot = await getAnalysisSnapshot(userId, days, tz);
    const context = normalizeAnalysisContext(snapshot);
    const analysis = await generateAiAnalysis(snapshot, context);
    const saved = await saveAnalysisReport(userId, days, {
      ...analysis,
      context,
      sourceSnapshot: snapshot
    });
    return res.json({ report: saved });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

apiRouter.get('/dashboard', async (req, res) => {
  try {
    const limit = normalizeLimit(req.query.limit);
    const offset = normalizeOffset(req.query.offset);
    const tz = requestTimezone(req);
    const date = req.query.date ? normalizeString(req.query.date, 'date', { maxLength: 20 }) : undefined;
    const entriesDay = req.query.entriesDay === undefined
      ? undefined
      : normalizeIsoDay(req.query.entriesDay, 'entriesDay');
    if (entriesDay?.startsWith('0000-')) throw new Error('entriesDay must be a valid date.');
    const data = await getDashboard(userIdFromReq(req), date, { limit, offset, timezone: tz, entriesDay });
    res.json(data);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

apiRouter.get('/today', async (req, res) => {
  try {
    const userId = userIdFromReq(req);
    const timezone = requestTimezone(req);
    const generatedAt = new Date();
    const [dashboard, workouts, weights, weightTarget, sleep] = await Promise.all([
      getDashboard(userId, undefined, { limit: 60, offset: 0, timezone }),
      listWorkoutEntries(userId, { limit: 30, offset: 0, scope: 'week', timezone }),
      listWeightEntries(userId, { limit: 30, offset: 0, scope: 'month', timezone }),
      getWeightTarget(userId, undefined, { timezone }),
      listSleepEntries(userId, { limit: 30, offset: 0, scope: 'week', timezone })
    ]);
    const summary = buildTodaySummary({
      dashboard,
      workouts,
      weights,
      weightTarget,
      sleep,
      timezone,
      now: generatedAt,
      // JIM-51 owns the canonical Oura connection and recovery contract. Consume
      // it when present without inferring a connection state from fallback sleep.
      ouraStatus: sleep.ouraStatus ?? sleep.connection?.status
    });

    return res.json({
      generatedAt: generatedAt.toISOString(),
      summary,
      context: {
        dashboard,
        workouts,
        weights,
        weightTarget,
        sleep
      }
    });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

apiRouter.get('/daily-totals', async (req, res) => {
  try {
    const scope = normalizeScope(req.query.scope);
    const tz = requestTimezone(req);
    const totals = await getDailyTotals(userIdFromReq(req), scope, tz);
    const targets = await getMacroTargets(userIdFromReq(req), undefined, { timezone: tz });
    const targetHistory = await getMacroTargetHistory(userIdFromReq(req), scope, tz);
    res.json({ dailyTotals: totals, targets, targetHistory });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

apiRouter.get('/day-completeness', async (req, res) => {
  try {
    const userId = userIdFromReq(req);
    const timezone = requestTimezone(req);
    const day = req.query.day
      ? normalizeString(req.query.day, 'day', { maxLength: 10, required: true })
      : null;

    if (day) {
      const completeness = await getNutritionDayCompleteness(userId, day, timezone);
      return res.json({ completeness });
    }

    const startDay = req.query.start
      ? normalizeString(req.query.start, 'start', { maxLength: 10, required: true })
      : undefined;
    const endDay = req.query.end
      ? normalizeString(req.query.end, 'end', { maxLength: 10, required: true })
      : undefined;
    const days = await listNutritionDayCompleteness(userId, {
      startDay,
      endDay,
      timezone
    });
    return res.json({
      days,
      coverage: summarizeDayCompleteness(days, days.length)
    });
  } catch (error) {
    return sendError(req, res, 400, error.message || 'Unable to load day completeness.');
  }
});

apiRouter.put('/day-completeness/:day', async (req, res) => {
  try {
    const userId = userIdFromReq(req);
    const timezone = requestTimezone(req);
    const day = normalizeString(req.params.day, 'day', { maxLength: 10, required: true });
    const state = normalizeString(req.body?.state, 'state', { maxLength: 20, required: true });
    const completeness = await setNutritionDayCompleteness(
      userId,
      day,
      state,
      timezone
    );
    logAudit(userId, 'update', 'nutrition_day_completeness', day, {
      state: completeness.state,
      timezone
    });
    return res.json({ ok: true, completeness });
  } catch (error) {
    return sendError(req, res, 400, error.message || 'Unable to update day completeness.');
  }
});

// ── AI coach dismissals ──

function normalizeCoachDismissalPayload(item, index) {
  if (!item || typeof item !== 'object' || Array.isArray(item)) {
    throw new Error(`dismissals[${index}] must be an object.`);
  }

  const type = normalizeString(item.type, `dismissals[${index}].type`, { maxLength: 20, required: true });
  if (type !== 'today' && type !== 'pattern') {
    throw new Error(`dismissals[${index}].type must be today or pattern.`);
  }

  const key = normalizeString(item.key, `dismissals[${index}].key`, { maxLength: 512, required: true });
  const dismissedUntil = item.dismissedUntil == null || item.dismissedUntil === ''
    ? null
    : normalizeString(item.dismissedUntil, `dismissals[${index}].dismissedUntil`, { maxLength: 40, required: true });

  if (dismissedUntil && Number.isNaN(new Date(dismissedUntil).getTime())) {
    throw new Error(`dismissals[${index}].dismissedUntil must be a valid date.`);
  }

  return { type, key, dismissedUntil };
}

apiRouter.get('/coach/dismissals', async (req, res) => {
  try {
    const dismissals = await listCoachDismissals(userIdFromReq(req));
    res.json({ dismissals });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

apiRouter.put('/coach/dismissals', async (req, res) => {
  try {
    const body = requirePlainObject(req.body);
    if (!Array.isArray(body.dismissals)) {
      throw new Error('dismissals must be an array.');
    }
    if (body.dismissals.length > 200) {
      throw new Error('dismissals must include 200 items or fewer.');
    }

    const userId = userIdFromReq(req);
    const dismissals = body.dismissals.map(normalizeCoachDismissalPayload);
    const synced = await upsertCoachDismissals(userId, dismissals);
    logAudit(userId, 'sync', 'coach_dismissals', null, { count: dismissals.length });
    res.json({ dismissals: synced });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

apiRouter.delete('/coach/dismissals', async (req, res) => {
  try {
    const userId = userIdFromReq(req);
    const deletedCount = await deleteCoachDismissals(userId);
    logAudit(userId, 'delete', 'coach_dismissals', 'all');
    res.json({ ok: true, deletedCount });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

apiRouter.post('/diagnostics/client', async (req, res) => {
  try {
    const body = requirePlainObject(req.body || {}, 'client diagnostic');
    if (req.user?.optionalDiagnosticsEnabled === false) {
      return res.json({ ok: true, accepted: false });
    }
    const diagnostic = sanitizeClientDiagnostic(body, {
      appPlatform: 'web',
      appVersion: appBuild,
      requestId: req.requestId
    });
    const saved = await logClientDiagnostic(userIdFromReq(req), diagnostic);
    return res.json({ ok: true, accepted: true, diagnostic: saved });
  } catch (error) {
    return sendError(req, res, 400, error.message || 'Unable to record diagnostic.');
  }
});

// ── API tokens (for mobile/external clients) ──

apiRouter.get('/auth/sessions', async (req, res) => {
  try {
    const userId = userIdFromReq(req);
    const currentSessionId = req.authMode === 'bearer' ? null : req.sessionID;
    const [webSessions, mobileCredentials] = await Promise.all([
      listUserWebSessions(userId, currentSessionId),
      listApiTokens(userId, req.authCredential?.id || null)
    ]);
    return res.json({
      sessions: [
        ...webSessions,
        ...mobileCredentials.map((credential) => ({
          ...credential,
          id: String(credential.id)
        }))
      ]
    });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

apiRouter.delete('/auth/sessions/:id', async (req, res) => {
  try {
    const publicId = String(req.params.id || '').trim().toLowerCase();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(publicId)) {
      return res.status(400).json({ error: 'Invalid web session id.' });
    }
    const userId = userIdFromReq(req);
    const deletedCount = await deleteUserWebSession(userId, publicId);
    if (!deletedCount) {
      return res.status(404).json({ error: 'Web session not found.' });
    }
    logAudit(userId, 'delete', 'web_session', publicId);
    return res.json({ ok: true });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

apiRouter.post('/auth/token/rotate', async (req, res) => {
  try {
    if (req.authMode !== 'bearer' || !req.authCredential?.id) {
      return res.status(400).json({ error: 'Mobile credential rotation requires bearer authentication.' });
    }
    const userId = userIdFromReq(req);
    const rotated = await rotateApiToken(userId, req.authCredential.id);
    logAudit(userId, 'rotate', 'api_token', String(rotated.id));
    return res.json(rotated);
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

apiRouter.get('/auth/tokens', async (req, res) => {
  try {
    const tokens = await listApiTokens(
      userIdFromReq(req),
      req.authCredential?.id || null
    );
    res.json({ tokens });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

apiRouter.post('/auth/tokens', async (req, res) => {
  try {
    const userId = userIdFromReq(req);
    const name = String(req.body?.name || 'default').trim();
    const token = await createApiToken(userId, name);
    logAudit(userId, 'create', 'api_token', String(token.id));
    res.json(token);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

apiRouter.delete('/auth/tokens', async (req, res) => {
  try {
    const userId = userIdFromReq(req);
    const revoked = await revokeAllCredentials(userId);
    logAudit(userId, 'delete', 'credentials', 'all', revoked);

    if (req.authMode === 'bearer') {
      return res.json({ ok: true, ...revoked });
    }

    return req.logout(() => {
      req.session.destroy(() => {
        res.json({ ok: true, ...revoked });
      });
    });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

apiRouter.delete('/auth/tokens/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid token id.' });
    }

    const userId = userIdFromReq(req);
    const changes = await deleteApiToken(userId, id);
    if (!changes) {
      return res.status(404).json({ error: 'Token not found.' });
    }

    logAudit(userId, 'delete', 'api_token', String(id));
    return res.json({ ok: true });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

// ── GDPR / account management ──

apiRouter.get('/account/export', async (req, res) => {
  try {
    const userId = userIdFromReq(req);
    const data = await exportUserData(userId);
    logAudit(userId, 'export', 'account');
    res.json(data);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

apiRouter.delete('/account', async (req, res) => {
  try {
    const userId = userIdFromReq(req);
    logAudit(userId, 'delete', 'account');
    try {
      await ouraService.disconnectUser(userId);
    } catch (error) {
      // Account deletion remains authoritative even if Oura revocation is unavailable.
      logJson('warn', 'oura_account_delete_disconnect_failed', {
        userId,
        message: safeErrorMessage(error)
      });
    }
    await checkinService.lock(userId, async client => {
      await checkinService.removePhotos(client, userId);
      await deleteUserAccount(userId);
    });
    req.logout(() => {
      req.session.destroy(() => {
        res.json({ ok: true });
      });
    });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

// ── Subscription / billing endpoints ──

apiRouter.get('/subscription', async (req, res) => {
  try {
    const sub = await getSubscription(userIdFromReq(req));
    const limits = getPlanLimits(sub.plan);
    res.json({ subscription: sub, limits });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

apiRouter.post('/subscription/portal', async (req, res) => {
  try {
    if (!stripe) {
      return res.status(503).json({ error: 'Billing is not configured.' });
    }
    const userId = userIdFromReq(req);
    const sub = await getSubscription(userId);

    if (!sub.stripeCustomerId) {
      return res.status(400).json({ error: 'No billing account found.' });
    }

    const appBaseUrl = String(process.env.APP_BASE_URL || `http://localhost:${port}`).replace(/\/+$/, '');
    const portalSession = await stripe.billingPortal.sessions.create({
      customer: sub.stripeCustomerId,
      return_url: appBaseUrl
    });

    res.json({ url: portalSession.url });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

// ── Mount API router ──
// Bearer token auth runs before requireAuth so tokens are checked first
app.use('/api/v1', bearerTokenAuth, requireAuth, enforceActiveAccount, enforceApiSource, apiRouter);
app.use('/api', bearerTokenAuth, requireAuth, enforceActiveAccount, enforceApiSource, apiRouter);
app.use(['/api/v1', '/api'], (req, res) => {
  return sendError(req, res, 404, 'API route not found.');
});

// ── Authenticated frontend routes ──

app.use(requireAuth, enforceActiveAccount);
app.get(['/admin', '/admin.html'], requireAdmin, (req, res) => {
  res.set('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.type('html').send(adminHtml);
});
app.get('/', (req, res) => {
  res.set('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.type('html').send(indexHtml);
});
app.use(express.static(path.join(process.cwd(), 'public')));
app.use((req, res) => {
  res.status(404).type('text').send('Not found.');
});

app.use((error, req, res, next) => {
  if (res.headersSent) {
    return next(error);
  }
  logServerError(req, error, { status: 500 });
  if (req.originalUrl && req.originalUrl.startsWith('/api/')) {
    return sendError(req, res, 500, 'Request failed.');
  }
  return res.status(500).type('text').send(`Request failed. Reference: ${req.requestId || 'unknown'}`);
});

let activeHttpServer = null;
let shutdownPromise = null;

async function startServer() {
  if (process.env.MIGRATION_DATABASE_URL) throw new Error('Remove MIGRATION_DATABASE_URL from the runtime environment; use the separate migration command.');
  await require('./schema-contract').assertSchemaCompatible(getPool());
  await performDataRetentionCleanup();
  scheduleDataRetentionCleanup();
  if (stripeWebhookHandler || ouraWebhookHandler) {
    webhookWorker.start();
  }
  ouraService.startBackgroundJobs();

  try {
    activeHttpServer = await new Promise((resolve, reject) => {
      const server = app.listen(port);
      server.once('listening', () => resolve(server));
      server.once('error', reject);
    });
    scheduleStripeReconciliation();
    performScheduledStripeReconciliation();
    // eslint-disable-next-line no-console
    console.log(`Macro tracker listening on http://localhost:${port}`);
    return activeHttpServer;
  } catch (error) {
    stopDataRetentionCleanup();
    await ouraService.stopBackgroundJobs({ timeoutMs: webhookShutdownTimeoutMs });
    await stopStripeReconciliation({ timeoutMs: webhookShutdownTimeoutMs });
    await webhookWorker.stop({ timeoutMs: webhookShutdownTimeoutMs });
    await getPool().end();
    throw error;
  }
}

async function stopServer() {
  if (shutdownPromise) return shutdownPromise;
  shutdownPromise = (async () => {
    stopDataRetentionCleanup();
    const closingServer = activeHttpServer
      ? new Promise((resolve, reject) => {
          activeHttpServer.close((error) => {
            if (error) reject(error);
            else resolve();
          });
        })
      : Promise.resolve();
    const ouraDrain = await ouraService.stopBackgroundJobs({
      timeoutMs: webhookShutdownTimeoutMs
    });
    if (!ouraDrain.drained) {
      logJson('warn', 'oura_background_shutdown_timeout', {
        timeoutMs: webhookShutdownTimeoutMs
      });
    }
    const reconciliationDrain = await stopStripeReconciliation({
      timeoutMs: webhookShutdownTimeoutMs
    });
    if (!reconciliationDrain.drained) {
      logJson('warn', 'stripe_reconciliation_shutdown_timeout', {
        timeoutMs: webhookShutdownTimeoutMs
      });
    }
    const workerDrain = await webhookWorker.stop({
      timeoutMs: webhookShutdownTimeoutMs
    });
    if (!workerDrain.drained) {
      logJson('warn', 'webhook_worker_shutdown_timeout', {
        timeoutMs: webhookShutdownTimeoutMs
      });
    }
    await closingServer;
    activeHttpServer = null;
    await getPool().end();
  })();
  return shutdownPromise;
}

if (require.main === module) {
  startServer()
    .then(() => {
      for (const signal of ['SIGTERM', 'SIGINT']) {
        process.once(signal, () => {
          stopServer().catch((error) => {
            console.error('Graceful shutdown failed:', error);
            process.exitCode = 1;
          });
        });
      }
    })
    .catch((error) => {
      // eslint-disable-next-line no-console
      console.error('Failed to initialize Postgres:', error);
      process.exitCode = 1;
    });
}

module.exports = {
  app,
  startServer,
  stopServer,
  buildWeeklyRecap,
  requestTimezone,
  normalizeTimezone,
  performDataRetentionCleanup,
  enqueueStripeReconciliation
};
