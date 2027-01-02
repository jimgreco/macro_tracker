const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const { isStorableInstant } = require('../src/plausible-values');

test('only instants the app can show as a YYYY-MM-DD day are storable', () => {
  for (const value of ['2026-06-11T12:00:00Z', '1900-01-01T00:00:00Z', '2199-12-31T23:59:59Z', 0]) {
    assert.equal(isStorableInstant(new Date(value)), true, String(value));
  }
  for (const value of ['nope', '+275760-09-13T00:00:00.000Z', '-000001-01-01T00:00:00.000Z', '0001-01-01T00:00:00Z', '1899-12-31T23:59:59Z', '2200-01-01T00:00:00Z', '9999-12-31T23:59:59Z']) {
    assert.equal(isStorableInstant(new Date(value)), false, value);
  }
  assert.equal(isStorableInstant('2026-06-11T12:00:00Z'), false, 'takes a Date, not text');
});

// These are refused before any query runs, so no database is needed: the pool
// points at a closed port and a query would fail with a connection error instead.
test('weights, workouts and sleep refuse values that break the account\'s totals', async () => {
  const original = process.env.DATABASE_URL;
  process.env.DATABASE_URL = 'postgres://nobody@127.0.0.1:9/none';
  const dbPath = path.join(__dirname, '..', 'src', 'db.js');
  delete require.cache[dbPath];
  const db = require(dbPath);
  try {
    const workout = { description: 'Run', intensity: 'medium', durationHours: 1, caloriesBurned: 300, loggedAt: '2026-06-11T12:00:00Z' };
    const far = '+275760-09-13T00:00:00.000Z';
    const before = '-000001-01-01T00:00:00.000Z';
    await assert.rejects(db.addWorkoutEntry('u', { ...workout, durationHours: 1e308 }), /Workout duration must be 1000 hours or less\./);
    await assert.rejects(db.addWorkoutEntry('u', { ...workout, caloriesBurned: 1e308 }), /Calories burned must be 1000000 or less\./);
    await assert.rejects(db.updateWorkoutEntry('u', 1, { ...workout, durationHours: 1e308 }), /1000 hours or less/);
    await assert.rejects(db.addWorkoutEntry('u', { ...workout, loggedAt: far }), /Invalid workout loggedAt value\./);
    await assert.rejects(db.updateWorkoutEntry('u', 1, { ...workout, loggedAt: before }), /Invalid workout loggedAt value\./);
    await assert.rejects(db.addWeightEntry('u', { weight: 1e308, loggedAt: workout.loggedAt }), /Weight must be 10000 or less\./);
    await assert.rejects(db.addWeightEntry('u', { weight: 180, loggedAt: far }), /Invalid loggedAt value\./);
    await assert.rejects(db.updateWeightEntry('u', 1, { weight: 180, loggedAt: before }), /Invalid loggedAt value\./);
    await assert.rejects(db.addWeightEntry('u', { weight: 0, loggedAt: workout.loggedAt }), /Weight must be greater than 0\./);
    await assert.rejects(db.addSleepEntry('u', { durationHours: 8, loggedAt: far }), /Invalid loggedAt value\./);
    await assert.rejects(db.addSexualActivityEntry('u', { type: 'intercourse', loggedAt: far }), /Invalid loggedAt value\./);
  } finally {
    await db.getPool?.().end?.().catch(() => {});
    delete require.cache[dbPath];
    if (original == null) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = original;
  }
});
