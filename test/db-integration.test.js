const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const path = require('node:path');

test('database feature foundations persist and read back through PostgreSQL', { skip: !process.env.TEST_DATABASE_URL }, async () => {
  const originalDatabaseUrl = process.env.DATABASE_URL;
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;

  const dbPath = path.join(__dirname, '..', 'src', 'db.js');
  delete require.cache[dbPath];
  const db = require(dbPath);
  const userId = `integration-${crypto.randomUUID()}`;

  // Keep nutrition evidence inside the rolling analysis window. Fixed dates
  // eventually age out even though persistence and completeness still work.
  const nutritionDate = new Date();
  nutritionDate.setUTCDate(nutritionDate.getUTCDate() - 7);
  nutritionDate.setUTCHours(12, 0, 0, 0);
  const nutritionDay = nutritionDate.toISOString().slice(0, 10);
  const nutritionDayOffset = (days) =>
    new Date(nutritionDate.getTime() + days * 86_400_000).toISOString().slice(0, 10);

  try {
    await require('./helpers/database').initializeTestSchema(db);
    await db.deleteUserAccount(userId).catch(() => {});

    const createdUser = await db.upsertUser({
      id: userId,
      provider: 'local-dev',
      providerUserId: userId,
      email: `${userId}@example.com`,
      name: 'Integration User',
      timezone: 'America/Los_Angeles'
    });
    assert.equal(createdUser.timezone, 'America/Los_Angeles');

    // Totals use all scoped entries, independent of the recent-entry page.
    assert.equal((await db.listSexualActivityEntries(userId)).daysCounted, 0);
    const activityAt = new Date().toISOString();
    const activityOne = await db.addSexualActivityEntry(userId, { type: 'other', loggedAt: activityAt });
    await db.addSexualActivityEntry(userId, { type: 'other', loggedAt: activityAt });
    await db.addSexualActivityEntry(userId, { type: 'oral sex', loggedAt: activityAt });
    for (const scope of ['week', 'month', 'year']) {
      const activity = await db.listSexualActivityEntries(userId, { scope, timezone: 'UTC', limit: 1 });
      assert.equal(activity.daysCounted, 1);
      assert.equal(activity.entries.length, 1);
      assert.equal(activity.dailyTypes.length, 1);
      assert.equal(activity.dailyTypes[0].counts.other, 2);
      assert.equal(activity.dailyTypes[0].counts['oral sex'], 1);
      assert.equal(activity.dailyTypes[0].counts.masturbation, 0);
    }
    await db.deleteSexualActivityEntry(userId, activityOne.id);
    assert.equal((await db.listSexualActivityEntries(userId, { timezone: 'UTC' })).dailyTypes[0].counts.other, 1);

    const olderActivity = await db.addSexualActivityEntry(userId, {
      type: 'masturbation', loggedAt: new Date(Date.now() - 19 * 86400000).toISOString()
    });
    for (const [scope, expected] of [['week', 7], ['month', 20], ['year', 20]]) {
      assert.equal((await db.listSexualActivityEntries(userId, { scope, timezone: 'UTC', limit: 1 })).daysCounted, expected);
    }
    await db.deleteSexualActivityEntry(userId, olderActivity.id);
    assert.equal((await db.listSexualActivityEntries(userId, { scope: 'year', timezone: 'UTC' })).daysCounted, 1);

    const waistPayload = { readings: [33, 33.4], unit: 'in', method: 'navel_relaxed', notes: 'Same tape', loggedAt: '2026-09-08T01:00:00Z' };
    const waist = await db.saveWaistEntry(userId, waistPayload);
    const waistRows = await db.listWaistEntries(userId, { timezone: 'America/New_York' });
    assert.equal(waistRows.entries[0].day, '2026-09-07');
    assert.ok(Math.abs(waistRows.entries[0].valueCm - 84.328) < 0.0001);
    assert.deepEqual(waistRows.entries[0].readings, [33, 33.4]);
    assert.equal(await db.saveWaistEntry('another-account', waistPayload, waist.id), null);
    assert.equal(await db.deleteWaistEntry('another-account', waist.id), 0);
    await db.saveWaistEntry(userId, { ...waistPayload, readings: [84], unit: 'cm' }, waist.id);
    const waistExport = await db.exportUserData(userId);
    assert.equal(waistExport.waistEntries[0].unit, 'cm');
    assert.equal(await db.deleteWaistEntry(userId, waist.id), 1);
    assert.equal((await db.listWaistEntries(userId)).entries.length, 0);

    const updatedUser = await db.updateUserPreferences(userId, { timezone: 'America/Chicago' });
    assert.equal(updatedUser.timezone, 'America/Chicago');

    const webSessionId = crypto.randomUUID();
    const webSessionPublicId = crypto.randomUUID();
    const webSessionData = {
      cookie: { expires: new Date(Date.now() + 60_000).toISOString() },
      passport: { user: userId },
      appleAuthState: crypto.randomUUID()
    };
    await db.saveWebSession(webSessionId, webSessionData, {
      publicId: webSessionPublicId,
      userId,
      expiresAt: new Date(Date.now() + 60_000)
    });
    const restoredWebSession = await db.loadWebSession(webSessionId);
    assert.deepEqual(restoredWebSession.sessionData, webSessionData);
    const webInventory = await db.listUserWebSessions(userId, webSessionId);
    assert.equal(webInventory.length, 1);
    assert.equal(webInventory[0].id, webSessionPublicId);
    assert.equal(webInventory[0].current, true);

    const expiredSessionId = crypto.randomUUID();
    await db.saveWebSession(expiredSessionId, { passport: { user: userId } }, {
      publicId: crypto.randomUUID(),
      userId,
      expiresAt: new Date(Date.now() - 1_000)
    });
    assert.equal(await db.loadWebSession(expiredSessionId), null);

    const rateLimitKey = crypto.createHash('sha256').update(crypto.randomUUID()).digest('hex');
    const sharedCounts = await Promise.all(
      Array.from({ length: 12 }, () => db.consumeRateLimit(rateLimitKey, 60_000))
    );
    assert.deepEqual(
      sharedCounts.map((entry) => entry.count).sort((a, b) => a - b),
      Array.from({ length: 12 }, (_, index) => index + 1)
    );

    const mobileCredential = await db.createApiToken(userId, 'Integration iOS');
    const validatedCredential = await db.validateApiToken(mobileCredential.token);
    assert.equal(validatedCredential.id, userId);
    assert.equal(validatedCredential.apiTokenId, mobileCredential.id);
    assert.ok(
      new Date(mobileCredential.expiresAt).getTime() <=
        Date.now() + 91 * 24 * 60 * 60 * 1000
    );
    const rotatedCredential = await db.rotateApiToken(userId, mobileCredential.id);
    assert.equal((await db.validateApiToken(rotatedCredential.token)).id, userId);
    assert.equal(
      (await db.validateApiToken(mobileCredential.token)).id,
      userId,
      'the prior credential remains valid so a lost rotation response cannot break offline use'
    );

    const credentialInventory = await db.listApiTokens(userId, rotatedCredential.id);
    assert.equal(credentialInventory.length, 2);
    assert.equal(
      credentialInventory.find((entry) => entry.id === rotatedCredential.id).current,
      true
    );

    const revokedCredentials = await db.revokeAllCredentials(userId);
    assert.equal(revokedCredentials.webSessionCount, 1);
    assert.equal(revokedCredentials.apiTokenCount, 2);
    assert.equal(await db.loadWebSession(webSessionId), null);
    assert.equal(await db.validateApiToken(mobileCredential.token), null);
    assert.equal(await db.validateApiToken(rotatedCredential.token), null);

    const clientMutationId = crypto.randomUUID();
    const mutationDescriptor = {
      method: 'POST',
      path: '/weights',
      requestHash: crypto.createHash('sha256').update('integration-mutation').digest('hex')
    };
    const concurrentClaims = await Promise.all(
      Array.from({ length: 8 }, () =>
        db.claimClientMutation(userId, clientMutationId, mutationDescriptor)
      )
    );
    assert.equal(
      concurrentClaims.filter((claim) => claim.disposition === 'acquired').length,
      1
    );
    assert.equal(
      concurrentClaims.filter((claim) => claim.disposition === 'processing').length,
      7
    );

    await db.completeClientMutation(userId, clientMutationId, {
      responseStatus: 200,
      responseBody: { ok: true, id: 90210 }
    });
    const replayClaim = await db.claimClientMutation(
      userId,
      clientMutationId,
      mutationDescriptor
    );
    assert.equal(replayClaim.disposition, 'replay');
    assert.deepEqual(replayClaim.mutation.responseBody, { ok: true, id: 90210 });

    const conflictingClaim = await db.claimClientMutation(
      userId,
      clientMutationId,
      { ...mutationDescriptor, requestHash: 'different-request-hash' }
    );
    assert.equal(conflictingClaim.disposition, 'conflict');

    const otherAccountClaim = await db.claimClientMutation(
      `${userId}-other`,
      clientMutationId,
      mutationDescriptor
    );
    assert.equal(otherAccountClaim.disposition, 'acquired');

    await db.addEntries(userId, [
      {
        itemName: 'Integration Oatmeal',
        quantity: 1,
        unit: 'bowl',
        calories: 300,
        protein: 12,
        carbs: 48,
        fat: 6,
        consumedAt: nutritionDate.toISOString(),
        source: 'ai_text',
        sourceDetail: 'integration test',
        confidence: 0.62,
        needsReview: true
      }
    ]);

    const dashboard = await db.getDashboard(userId, nutritionDay, { timezone: 'America/New_York' });
    const logged = dashboard.entries.find((entry) => entry.itemName === 'Integration Oatmeal');
    assert.ok(logged);
    assert.equal(logged.source, 'ai_text');
    assert.equal(logged.sourceDetail, 'integration test');
    assert.equal(logged.needsReview, true);
    assert.equal(logged.correctionKey, 'integration oatmeal');
    assert.equal(dashboard.currentDayTotals.completeness.state, 'unknown');
    assert.equal(dashboard.currentDayTotals.completeness.eligibleForNutritionAnalysis, false);
    assert.equal(dashboard.currentDayTotals.completeness.suggestedState, 'partial');

    await db.updateEntry(userId, logged.id, {
      itemName: 'Integration Oatmeal',
      quantity: 1,
      unit: 'bowl',
      calories: 355,
      protein: 20,
      carbs: 42,
      fat: 8,
      consumedAt: logged.consumedAt
    });

    const corrected = await db.applyFoodCorrections(userId, [
      {
        itemName: 'integration oatmeal',
        quantity: 1,
        unit: 'bowl',
        calories: 300,
        protein: 12,
        carbs: 48,
        fat: 6,
        source: 'ai_text'
      }
    ]);
    assert.equal(corrected[0].source, 'food_correction');
    assert.equal(corrected[0].calories, 355);
    assert.equal(corrected[0].protein, 20);
    assert.equal(corrected[0].needsReview, false);

    const doubledCorrection = await db.applyFoodCorrections(userId, [
      {
        itemName: 'integration oatmeal',
        quantity: 2,
        unit: 'bowl',
        calories: 600,
        protein: 24,
        carbs: 96,
        fat: 12,
        source: 'ai_text'
      }
    ]);
    assert.equal(doubledCorrection[0].quantity, 2);
    assert.equal(doubledCorrection[0].calories, 710);
    assert.equal(doubledCorrection[0].protein, 40);

    const trustedQuickAdd = await db.applyFoodCorrections(userId, [
      {
        itemName: 'integration oatmeal',
        quantity: 1,
        unit: 'bowl',
        calories: 300,
        protein: 12,
        carbs: 48,
        fat: 6,
        source: 'quick_add'
      }
    ]);
    assert.equal(trustedQuickAdd[0].calories, 300);
    assert.equal(trustedQuickAdd[0].source, 'quick_add');

    const completedDay = await db.setNutritionDayCompleteness(
      userId,
      nutritionDay,
      'complete',
      'America/New_York'
    );
    assert.equal(completedDay.state, 'complete');
    assert.equal(completedDay.eligibleForNutritionAnalysis, true);

    await db.updateEntry(userId, logged.id, {
      itemName: 'Integration Oatmeal',
      quantity: 1,
      unit: 'bowl',
      calories: 360,
      protein: 21,
      carbs: 42,
      fat: 8,
      consumedAt: logged.consumedAt
    });
    const afterLateCorrection = await db.getDashboard(
      userId,
      nutritionDay,
      { timezone: 'America/New_York' }
    );
    assert.equal(afterLateCorrection.currentDayTotals.calories, 360);
    assert.equal(afterLateCorrection.currentDayTotals.completeness.state, 'complete');
    const completedSnapshot = await db.getAnalysisSnapshot(userId, 90, 'America/New_York');
    assert.equal(
      completedSnapshot.meals.dailyTotals.find((row) => row.day === nutritionDay)
        ?.completeness.eligibleForNutritionAnalysis,
      true
    );

    const reopenedDay = await db.setNutritionDayCompleteness(
      userId,
      nutritionDay,
      'partial',
      'America/New_York'
    );
    assert.equal(reopenedDay.state, 'partial');
    assert.equal(reopenedDay.eligibleForNutritionAnalysis, false);
    const reopenedSnapshot = await db.getAnalysisSnapshot(userId, 90, 'America/New_York');
    assert.equal(
      reopenedSnapshot.meals.dailyTotals.find((row) => row.day === nutritionDay)
        ?.completeness.eligibleForNutritionAnalysis,
      false
    );
    await db.setNutritionDayCompleteness(userId, nutritionDay, 'complete', 'America/New_York');

    const copyResult = await db.copyEntriesForLocalDay(userId, nutritionDay, nutritionDayOffset(1), 'America/New_York');
    assert.equal(copyResult.copiedCount, 1);
    const copiedDashboard = await db.getDashboard(userId, nutritionDayOffset(1), { timezone: 'America/New_York' });
    const copied = copiedDashboard.entries.find((entry) => entry.source === 'copy_day');
    assert.ok(copied);
    assert.equal(copied.sourceDetail, `copied_from:${nutritionDay}`);
    assert.equal(copiedDashboard.currentDayTotals.completeness.state, 'unknown');
    assert.equal(copiedDashboard.currentDayTotals.completeness.eligibleForNutritionAnalysis, false);

    const completeNoEntryDay = await db.setNutritionDayCompleteness(
      userId,
      nutritionDayOffset(3),
      'complete',
      'America/New_York'
    );
    assert.equal(completeNoEntryDay.state, 'complete');
    const noEntryDashboard = await db.getDashboard(
      userId,
      nutritionDayOffset(3),
      { timezone: 'America/New_York' }
    );
    assert.equal(noEntryDashboard.currentDayTotals.calories, 0);
    assert.equal(noEntryDashboard.currentDayTotals.completeness.state, 'complete');

    await db.addEntries(userId, [{
      itemName: 'DST Midnight Fixture',
      quantity: 1,
      unit: 'serving',
      calories: 77,
      protein: 7,
      carbs: 8,
      fat: 2,
      consumedAt: '2026-03-08T07:30:00.000Z',
      source: 'manual'
    }]);
    const newYorkDstDay = await db.getDashboard(
      userId,
      '2026-03-08',
      { timezone: 'America/New_York' }
    );
    const losAngelesPriorDay = await db.getDashboard(
      userId,
      '2026-03-07',
      { timezone: 'America/Los_Angeles' }
    );
    assert.equal(newYorkDstDay.currentDayTotals.calories, 77);
    assert.equal(losAngelesPriorDay.currentDayTotals.calories, 77);
    await db.setNutritionDayCompleteness(userId, '2026-03-08', 'complete', 'America/New_York');
    assert.equal(
      (await db.getNutritionDayCompleteness(userId, '2026-03-07', 'America/Los_Angeles')).state,
      'unknown',
      'marking the New York local day must not mark the adjacent travel day complete'
    );

    const singleCopyResult = await db.copyEntriesToLocalDay(userId, {
      entryId: logged.id,
      targetDay: nutritionDayOffset(2),
      timezone: 'America/New_York'
    });
    assert.equal(singleCopyResult.copiedCount, 1);
    const singleCopiedDashboard = await db.getDashboard(userId, nutritionDayOffset(2), { timezone: 'America/New_York' });
    const singleCopied = singleCopiedDashboard.entries.find((entry) => entry.sourceDetail === `copied_from_entry:${logged.id}`);
    assert.ok(singleCopied);
    assert.equal(singleCopied.mealGroup, null);

    const starterFirst = await db.addStarterQuickAdds(userId);
    const starterSecond = await db.addStarterQuickAdds(userId);
    assert.equal(starterFirst.addedCount, 5);
    assert.equal(starterSecond.addedCount, 0);
    const savedItems = await db.listSavedItems(userId);
    assert.equal(savedItems.filter((item) => item.source === 'starter_template').length, 5);

    // Last used: tagged Quick Add entries, else entries logged under the same name.
    assert.ok(savedItems.every((item) => item.lastUsedAt === null));
    const yogurt = savedItems.find((item) => item.name === 'Greek yogurt');
    const eggs = savedItems.find((item) => item.name === 'Eggs');
    const usedAt = new Date(nutritionDate.getTime() + 3 * 3_600_000).toISOString();
    await db.quickAddFromSaved(userId, yogurt.id, 1, new Date(nutritionDate.getTime() - 86_400_000).toISOString());
    await db.quickAddFromSaved(userId, yogurt.id, 1, usedAt);
    await db.addEntries(userId, [{ itemName: ' eggs ', quantity: 2, unit: 'eggs', calories: 140, protein: 12, carbs: 1, fat: 10, consumedAt: usedAt }]);
    const usedItems = await db.listSavedItems(userId);
    assert.equal(usedItems.find((item) => item.id === yogurt.id).lastUsedAt, usedAt);
    assert.equal(usedItems.find((item) => item.id === eggs.id).lastUsedAt, usedAt);
    assert.equal(usedItems.find((item) => item.name === 'White rice').lastUsedAt, null);

    assert.equal((await db.listWorkoutEntries(userId)).daysCounted, 0);
    const coverageWorkout = await db.addWorkoutEntry(userId, {
      description: 'Coverage workout', intensity: 'medium', durationHours: 0.5,
      caloriesBurned: 250, loggedAt: new Date(Date.now() - 19 * 86400000).toISOString()
    });
    for (const [scope, expected] of [['week', 7], ['month', 20], ['year', 20]]) {
      assert.equal((await db.listWorkoutEntries(userId, { scope, timezone: 'UTC', limit: 1 })).daysCounted, expected);
    }
    await db.deleteWorkoutEntry(userId, coverageWorkout.id);
    assert.equal((await db.listWorkoutEntries(userId)).daysCounted, 0);

    for (const source of ['healthkit', 'workout_planner']) {
      const externalId = `${source}-${crypto.randomUUID()}`;
      const syncedWorkout = await db.addWorkoutEntry(userId, {
        description: 'Integration Run',
        intensity: 'medium',
        durationHours: 0.5,
        caloriesBurned: 250,
        loggedAt: new Date().toISOString(),
        source,
        externalId
      });
      assert.equal(syncedWorkout.created, true);
      assert.equal(await db.deleteWorkoutEntry(userId, syncedWorkout.id), 1);

      const replayedWorkout = await db.addWorkoutEntry(userId, {
        description: 'Integration Run',
        intensity: 'medium',
        durationHours: 0.5,
        caloriesBurned: 250,
        loggedAt: new Date().toISOString(),
        source,
        externalId
      });
      assert.equal(replayedWorkout.created, false);
      assert.equal(replayedWorkout.id, syncedWorkout.id);
    }

    const workouts = await db.listWorkoutEntries(userId, { limit: 100, scope: 'month' });
    assert.equal(workouts.entries.some((entry) => entry.description === 'Integration Run'), false);

    const sleepStart = new Date();
    sleepStart.setUTCDate(sleepStart.getUTCDate() - 2);
    sleepStart.setUTCHours(1, 3, 0, 0);
    const sleepDay = sleepStart.toISOString().slice(0, 10);

    const initialSleep = await db.addSleepEntry(userId, {
      durationHours: 7.5,
      wakeUps: 42,
      loggedAt: sleepStart.toISOString(),
      source: 'healthkit',
      externalId: `legacy-sleep-${crypto.randomUUID()}`
    });
    assert.equal(initialSleep.created, true);

    const revisedSleep = await db.addSleepEntry(userId, {
      durationHours: 7.2,
      wakeUps: 21,
      loggedAt: sleepStart.toISOString(),
      source: 'healthkit',
      externalId: `sleep-v2-${Math.floor(sleepStart.getTime() / 1_800_000)}`
    });
    assert.equal(revisedSleep.created, false);
    assert.equal(revisedSleep.updated, true);
    assert.equal(revisedSleep.id, initialSleep.id);

    let sleepEntries = await db.listSleepEntries(userId, {
      limit: 500,
      scope: 'month',
      timezone: 'UTC'
    });
    let matchingSleepEntries = sleepEntries.entries.filter(
      (entry) =>
        entry.source === 'healthkit' &&
        Math.abs(new Date(entry.loggedAt).getTime() - sleepStart.getTime()) < 1_000
    );
    assert.equal(matchingSleepEntries.length, 1);
    assert.equal(matchingSleepEntries[0].durationHours, 7.2);
    assert.equal(matchingSleepEntries[0].wakeUps, 21);
    assert.equal(
      sleepEntries.dailyTotals.find((row) => row.day === sleepDay)?.totalHours,
      7.2
    );

    const napStart = new Date(sleepStart);
    napStart.setUTCHours(15, 0, 0, 0);
    const nap = await db.addSleepEntry(userId, {
      durationHours: 1,
      wakeUps: 0,
      loggedAt: napStart.toISOString(),
      source: 'healthkit',
      externalId: `sleep-v2-${Math.floor(napStart.getTime() / 1_800_000)}`
    });
    assert.equal(nap.created, true);

    sleepEntries = await db.listSleepEntries(userId, {
      limit: 500,
      scope: 'month',
      timezone: 'UTC'
    });
    assert.equal(
      sleepEntries.dailyTotals.find((row) => row.day === sleepDay)?.totalHours,
      8.2,
      'a separate daytime nap must remain additive'
    );

    const concurrentStart = new Date(sleepStart);
    concurrentStart.setUTCDate(concurrentStart.getUTCDate() - 1);
    const concurrentRevisions = await Promise.all([
      db.addSleepEntry(userId, {
        durationHours: 6.4,
        wakeUps: 3,
        loggedAt: concurrentStart.toISOString(),
        source: 'healthkit',
        externalId: `concurrent-a-${crypto.randomUUID()}`
      }),
      db.addSleepEntry(userId, {
        durationHours: 6.6,
        wakeUps: 2,
        loggedAt: concurrentStart.toISOString(),
        source: 'healthkit',
        externalId: `concurrent-b-${crypto.randomUUID()}`
      })
    ]);
    assert.equal(concurrentRevisions.filter((entry) => entry.created).length, 1);
    assert.equal(new Set(concurrentRevisions.map((entry) => entry.id)).size, 1);

    sleepEntries = await db.listSleepEntries(userId, {
      limit: 500,
      scope: 'month',
      timezone: 'UTC'
    });
    matchingSleepEntries = sleepEntries.entries.filter(
      (entry) =>
        entry.source === 'healthkit' &&
        Math.abs(new Date(entry.loggedAt).getTime() - concurrentStart.getTime()) < 1_000
    );
    assert.equal(matchingSleepEntries.length, 1);
    assert.ok([6.4, 6.6].includes(matchingSleepEntries[0].durationHours));

    const annotatedRevisionStart = new Date(sleepStart);
    annotatedRevisionStart.setUTCDate(annotatedRevisionStart.getUTCDate() - 6);
    await db.getPool().query(
      `INSERT INTO sleep_entries (
         user_id, duration_hours, wake_ups, quality, notes, logged_at, source, external_id, created_at
       )
       VALUES
         ($1, 6.8, 3, 5, NULL, $2, 'healthkit', $3, NOW() - INTERVAL '1 minute'),
         ($1, 6.9, 2, NULL, 'Keep this note', $2, 'healthkit', $4, NOW())`,
      [
        userId,
        annotatedRevisionStart,
        `annotated-a-${crypto.randomUUID()}`,
        `annotated-b-${crypto.randomUUID()}`
      ]
    );
    const annotatedRevision = await db.addSleepEntry(userId, {
      durationHours: 7,
      wakeUps: 1,
      loggedAt: annotatedRevisionStart.toISOString(),
      source: 'healthkit',
      externalId: `sleep-v2-${Math.floor(annotatedRevisionStart.getTime() / 1_800_000)}`
    });
    assert.equal(annotatedRevision.created, false);
    assert.equal(annotatedRevision.deduplicatedCount, 1);
    sleepEntries = await db.listSleepEntries(userId, {
      limit: 500,
      scope: 'month',
      timezone: 'UTC'
    });
    matchingSleepEntries = sleepEntries.entries.filter(
      (entry) =>
        entry.source === 'healthkit' &&
        Math.abs(new Date(entry.loggedAt).getTime() - annotatedRevisionStart.getTime()) < 1_000
    );
    assert.equal(matchingSleepEntries.length, 1);
    assert.equal(matchingSleepEntries[0].durationHours, 7);
    assert.equal(matchingSleepEntries[0].quality, 5);
    assert.equal(matchingSleepEntries[0].notes, 'Keep this note');

    const legacyCleanupStart = new Date(sleepStart);
    legacyCleanupStart.setUTCDate(legacyCleanupStart.getUTCDate() - 3);
    const legacyExternalA = `legacy-cleanup-a-${crypto.randomUUID()}`;
    const legacyExternalB = `legacy-cleanup-b-${crypto.randomUUID()}`;
    await db.getPool().query(
      `INSERT INTO sleep_entries (
         user_id, duration_hours, wake_ups, quality, notes, logged_at, source, external_id, created_at
       )
       VALUES
         ($1, 7.5, 42, 4, NULL, $2, 'healthkit', $3, NOW() - INTERVAL '1 minute'),
         ($1, 7.2, 21, NULL, 'Latest note', $2, 'healthkit', $4, NOW())`,
      [userId, legacyCleanupStart, legacyExternalA, legacyExternalB]
    );

    const shiftedOverlapStart = new Date(sleepStart);
    shiftedOverlapStart.setUTCDate(shiftedOverlapStart.getUTCDate() - 4);
    const shiftedOverlapRevision = new Date(shiftedOverlapStart.getTime() + 2 * 60 * 60 * 1_000);
    await db.getPool().query(
      `INSERT INTO sleep_entries (
         user_id, duration_hours, wake_ups, logged_at, source, external_id, created_at
       )
       VALUES
         ($1, 4, 5, $2, 'healthkit', $3, NOW() - INTERVAL '1 minute'),
         ($1, 3, 4, $4, 'healthkit', $5, NOW())`,
      [
        userId,
        shiftedOverlapStart,
        `shifted-overlap-a-${crypto.randomUUID()}`,
        shiftedOverlapRevision,
        `shifted-overlap-b-${crypto.randomUUID()}`
      ]
    );

    assert.ok((await db.deduplicateHealthKitSleepRevisions()) >= 2);
    sleepEntries = await db.listSleepEntries(userId, {
      limit: 500,
      scope: 'month',
      timezone: 'UTC'
    });
    matchingSleepEntries = sleepEntries.entries.filter(
      (entry) =>
        entry.source === 'healthkit' &&
        Math.abs(new Date(entry.loggedAt).getTime() - legacyCleanupStart.getTime()) < 1_000
    );
    assert.equal(matchingSleepEntries.length, 1);
    assert.equal(matchingSleepEntries[0].durationHours, 7.2);
    assert.equal(matchingSleepEntries[0].wakeUps, 21);
    assert.equal(matchingSleepEntries[0].quality, 4);
    assert.equal(matchingSleepEntries[0].notes, 'Latest note');

    matchingSleepEntries = sleepEntries.entries.filter((entry) => {
      const entryStart = new Date(entry.loggedAt).getTime();
      return (
        entry.source === 'healthkit' &&
        entryStart >= shiftedOverlapStart.getTime() &&
        entryStart <= shiftedOverlapRevision.getTime()
      );
    });
    assert.equal(matchingSleepEntries.length, 1);
    assert.equal(matchingSleepEntries[0].durationHours, 3);
    assert.equal(
      new Date(matchingSleepEntries[0].loggedAt).getTime(),
      shiftedOverlapRevision.getTime()
    );

    const oldDiagnosticRequestId = '7ca2d834-a403-4f0a-83aa-0c223041cdb4';
    const recentDiagnosticRequestId = '1eb8443b-9dda-4e7e-b5c4-89166018a67f';
    const oldDiagnostic = await db.logClientDiagnostic(userId, {
      level: 'error',
      category: 'api_error',
      message: 'sensitive integration diagnostic',
      details: {
        routeTemplate: '/api/entries/123?token=secret',
        status: 500,
        requestId: oldDiagnosticRequestId,
        token: 'secret'
      },
      appPlatform: 'web',
      appVersion: '1.0.0',
      requestId: oldDiagnosticRequestId
    });
    const recentDiagnostic = await db.logClientDiagnostic(userId, {
      level: 'error',
      category: 'api_error',
      details: {
        routeTemplate: '/api/entries/456',
        status: 502,
        requestId: recentDiagnosticRequestId
      },
      appPlatform: 'web',
      appVersion: '1.0.0',
      requestId: recentDiagnosticRequestId
    });
    const retentionNow = new Date();
    const oldTimestamp = new Date(retentionNow.getTime() - 400 * 24 * 60 * 60 * 1000);
    await db.getPool().query(
      'UPDATE client_diagnostics SET created_at = $1 WHERE id = $2',
      [oldTimestamp, oldDiagnostic.id]
    );
    await db.getPool().query(
      `INSERT INTO audit_log (user_id, action, entity_type, entity_id, created_at)
       VALUES ($1, 'retention_old', 'integration', 'old', $2),
              ($1, 'retention_new', 'integration', 'new', $3)`,
      [userId, oldTimestamp, retentionNow]
    );
    await db.getPool().query(
      `INSERT INTO daily_usage_counts (user_id, feature, usage_date, count, updated_at)
       VALUES ($1, 'retention_old', $2::date, 1, $3),
              ($1, 'retention_new', $4::date, 1, $5)
       ON CONFLICT (user_id, feature, usage_date) DO UPDATE
       SET count = EXCLUDED.count, updated_at = EXCLUDED.updated_at`,
      [
        userId,
        oldTimestamp.toISOString(),
        oldTimestamp,
        retentionNow.toISOString(),
        retentionNow
      ]
    );

    const cleanup = await db.runDataRetentionCleanup({ now: retentionNow });
    assert.equal(cleanup.inventoryVersion, '2026-09-08');
    assert.ok(cleanup.tables.client_diagnostics.deleted >= 1);
    assert.ok(cleanup.tables.audit_log.deleted >= 1);
    assert.ok(cleanup.tables.daily_usage_counts.deleted >= 1);
    const retainedMarkers = await Promise.all([
      db.getPool().query(
        'SELECT request_id FROM client_diagnostics WHERE user_id = $1 ORDER BY created_at',
        [userId]
      ),
      db.getPool().query(
        `SELECT action FROM audit_log
         WHERE user_id = $1 AND action IN ('retention_old', 'retention_new')
         ORDER BY action`,
        [userId]
      ),
      db.getPool().query(
        `SELECT feature FROM daily_usage_counts
         WHERE user_id = $1 AND feature IN ('retention_old', 'retention_new')
         ORDER BY feature`,
        [userId]
      )
    ]);
    assert.deepEqual(retainedMarkers[0].rows.map((row) => row.request_id), [recentDiagnosticRequestId]);
    assert.deepEqual(retainedMarkers[1].rows.map((row) => row.action), ['retention_new']);
    assert.deepEqual(retainedMarkers[2].rows.map((row) => row.feature), ['retention_new']);

    const diagnostics = await db.listClientDiagnostics(userId);
    assert.equal(diagnostics[0].id, recentDiagnostic.id);
    assert.equal(diagnostics[0].message, 'API request failed');
    assert.deepEqual(diagnostics[0].details, {
      routeTemplate: '/api/entries/:id',
      status: 502,
      requestId: recentDiagnosticRequestId
    });
    assert.equal(diagnostics[0].userAgent, null);

    await db.replaceIntegrationDataPermissions(userId, 'healthkit', [
      { dataType: 'weight', readEnabled: true, writeEnabled: false },
      { dataType: 'sleep', readEnabled: false, writeEnabled: false }
    ]);
    const integrationPermissions = await db.listIntegrationDataPermissions(userId, 'healthkit');
    assert.deepEqual(
      integrationPermissions.map((permission) => ({
        dataType: permission.dataType,
        readEnabled: permission.readEnabled,
        writeEnabled: permission.writeEnabled
      })),
      [
        { dataType: 'sleep', readEnabled: false, writeEnabled: false },
        { dataType: 'weight', readEnabled: true, writeEnabled: false }
      ]
    );
    assert.equal(
      await db.isIntegrationDataAccessEnabled(userId, 'healthkit', 'weight', 'read'),
      true
    );
    assert.equal(
      await db.isIntegrationDataAccessEnabled(userId, 'healthkit', 'sleep', 'read'),
      false
    );
    assert.equal(
      await db.isIntegrationDataAccessEnabled(userId, 'healthkit', 'workouts', 'read'),
      false
    );

    const ouraStateHash = crypto.createHash('sha256').update('integration-state').digest('hex');
    await db.createOuraOauthState(
      ouraStateHash,
      userId,
      'ios',
      new Date(Date.now() + 60_000)
    );
    const consumedOuraState = await db.consumeOuraOauthState(ouraStateHash);
    assert.equal(consumedOuraState.userId, userId);
    assert.equal(consumedOuraState.returnTo, 'ios');
    assert.equal(await db.consumeOuraOauthState(ouraStateHash), null);

    await db.upsertOuraConnection(userId, {
      ouraUserId: `oura-${crypto.randomUUID()}`,
      accessTokenEncrypted: 'encrypted-access-v1',
      refreshTokenEncrypted: 'encrypted-refresh-v1',
      tokenExpiresAt: new Date(Date.now() + 60_000),
      scopes: ['personal', 'daily'],
      status: 'connected'
    });
    const rotatedOura = await db.rotateOuraConnectionTokens(userId, async () => ({
      accessTokenEncrypted: 'encrypted-access-v2',
      refreshTokenEncrypted: 'encrypted-refresh-v2',
      tokenExpiresAt: new Date(Date.now() + 120_000),
      scopes: ['personal', 'daily']
    }));
    assert.equal(rotatedOura.accessTokenEncrypted, 'encrypted-access-v2');

    const ouraDocument = {
      providerDocumentId: 'integration-daily-sleep',
      day: nutritionDay,
      recordedAt: `${nutritionDay}T08:00:00.000Z`,
      data: { score: 88, contributors: { deepSleep: 90 } }
    };
    await db.upsertOuraDocument(userId, 'daily_sleep', ouraDocument, { resurrect: false });
    assert.equal((await db.listOuraDocuments(userId)).length, 1);
    await db.deleteOuraDocument(userId, 'daily_sleep', ouraDocument.providerDocumentId);
    await db.upsertOuraDocument(userId, 'daily_sleep', ouraDocument, { resurrect: false });
    assert.equal((await db.listOuraDocuments(userId)).length, 0);
    await db.upsertOuraDocument(userId, 'daily_sleep', ouraDocument, { resurrect: true });
    assert.equal((await db.listOuraDocuments(userId))[0].data.score, 88);

    const exported = await db.exportUserData(userId);
    assert.equal(exported.dataInventoryVersion, '2026-09-08');
    assert.deepEqual(exported.retention.webhook_events, {
      mode: 'deadline',
      processedDays: 30,
      exhaustedDays: 90
    });
    assert.equal(exported.foodCorrections.length, 1);
    assert.equal(exported.clientDiagnostics.length, 1);
    assert.equal(exported.clientDiagnostics[0].request_id, recentDiagnosticRequestId);
    assert.equal(exported.clientDiagnostics[0].user_agent, undefined);
    assert.equal(exported.apiCredentials[0]?.token_hash, undefined);
    assert.equal(exported.webSessions[0]?.session_data, undefined);
    assert.equal(exported.clientMutations[0]?.request_hash, undefined);
    assert.equal(
      exported.nutritionDayCompleteness.some((row) => {
        const localDay = row.local_date instanceof Date
          ? row.local_date.toISOString().slice(0, 10)
          : String(row.local_date).slice(0, 10);
        return localDay === nutritionDay && row.state === 'complete';
      }),
      true
    );

    assert.equal(exported.ouraConnection.oura_user_id.startsWith('oura-'), true);
    assert.equal(Object.hasOwn(exported.ouraConnection, 'access_token_encrypted'), false);
    assert.equal(exported.ouraDocuments[0].normalized_data.score, 88);
    assert.deepEqual(
      exported.integrationDataPermissions.map((permission) => ({
        source: permission.source,
        dataType: permission.data_type,
        readEnabled: permission.read_enabled,
        writeEnabled: permission.write_enabled
      })),
      [
        {
          source: 'healthkit',
          dataType: 'sleep',
          readEnabled: false,
          writeEnabled: false
        },
        {
          source: 'healthkit',
          dataType: 'weight',
          readEnabled: true,
          writeEnabled: false
        }
      ]
    );

    await db.replaceIntegrationDataPermissions(userId, 'oura', [
      { dataType: 'sleep', readEnabled: true, writeEnabled: false }
    ]);
    await db.deleteOuraConnection(userId, { deleteData: true });
    assert.deepEqual(await db.listIntegrationDataPermissions(userId, 'oura'), []);

    await db.upsertOuraConnection(userId, {
      ouraUserId: `oura-replacement-${crypto.randomUUID()}`,
      accessTokenEncrypted: 'replacement-access',
      refreshTokenEncrypted: 'replacement-refresh',
      tokenExpiresAt: new Date(Date.now() + 60_000),
      scopes: ['personal', 'daily'],
      status: 'connected'
    });
    assert.equal((await db.listOuraDocuments(userId)).length, 0);

    // Moving a meal updates every live child atomically, without touching tombstones or other accounts.
    const movedGroup = crypto.randomUUID();
    const originalTime = '2026-09-21T12:00:00.000Z';
    const movedTime = '2026-09-22T23:30:00.000Z';
    const mealRow = { itemName: 'Move fixture', quantity: 1, unit: 'serving', calories: 100,
      protein: 10, carbs: 10, fat: 2, consumedAt: originalTime, mealGroup: movedGroup,
      mealName: 'Move meal', mealQuantity: 1, mealUnit: 'serving' };
    await db.addEntries(userId, [mealRow, mealRow, mealRow]);
    const groupRows = await db.getPool().query('SELECT id FROM entries WHERE user_id = $1 AND meal_group = $2 ORDER BY id', [userId, movedGroup]);
    await db.deleteEntry(userId, groupRows.rows[2].id);
    assert.equal(await db.scaleMealGroup(`${userId}-other`, movedGroup, 1, 'serving', null, movedTime), 0);
    assert.equal(await db.scaleMealGroup(userId, movedGroup, 1, 'serving', null, movedTime), 2);
    const movedRows = await db.getPool().query('SELECT consumed_at, deleted_at, calories FROM entries WHERE user_id = $1 AND meal_group = $2 ORDER BY id', [userId, movedGroup]);
    assert.deepEqual(movedRows.rows.map(row => row.consumed_at.toISOString()), [movedTime, movedTime, originalTime]);
    assert.ok(movedRows.rows[2].deleted_at);
    assert.ok(movedRows.rows.every(row => Number(row.calories) === 100));
    await db.scaleMealGroup(userId, movedGroup, 2, 'serving', 'Renamed meal');
    const legacyRows = await db.getPool().query('SELECT consumed_at FROM entries WHERE user_id = $1 AND meal_group = $2 AND deleted_at IS NULL', [userId, movedGroup]);
    assert.ok(legacyRows.rows.every(row => row.consumed_at.toISOString() === movedTime));

    await db.deleteUserAccount(userId);
    const { accountDeletionInventory } = require('../src/data-inventory');
    for (const item of accountDeletionInventory()) {
      const result = await db.getPool().query(
        `SELECT COUNT(*)::int AS count
         FROM ${item.table}
         WHERE ${item.userColumn} = $1`,
        [userId]
      );
      assert.equal(result.rows[0].count, 0, `${item.table} should be deleted`);
    }
  } finally {
    await db.deleteUserAccount(userId).catch(() => {});
    await db.deleteUserAccount(`${userId}-other`).catch(() => {});
    await db.getPool().end();
    delete require.cache[dbPath];
    if (originalDatabaseUrl == null) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = originalDatabaseUrl;
  }
});

test('dashboard day entries read complete account-local history without changing legacy pages', { skip: !process.env.TEST_DATABASE_URL }, async (t) => {
  const originalDatabaseUrl = process.env.DATABASE_URL;
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
  const dbPath = path.join(__dirname, '..', 'src', 'db.js');
  delete require.cache[dbPath];
  const db = require(dbPath);
  const userId = `day-history-${crypto.randomUUID()}`;
  const otherUserId = `${userId}-other`;
  const row = (itemName, consumedAt, extra = {}) => ({
    itemName, consumedAt, quantity: 1, unit: 'serving', calories: 100,
    protein: 10, carbs: 10, fat: 2, ...extra
  });
  t.after(async () => {
    try {
      await db.deleteUserAccount(userId);
      await db.deleteUserAccount(otherUserId);
    } finally {
      await db.getPool().end();
      delete require.cache[dbPath];
      if (originalDatabaseUrl == null) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = originalDatabaseUrl;
    }
  });
  await require('./helpers/database').initializeTestSchema(db);
  for (const id of [userId, otherUserId]) {
    await db.upsertUser({ id, provider: 'local-dev', providerUserId: id,
      email: `${id}@example.test`, name: 'Day history regression', timezone: 'America/New_York' });
  }

  await t.test('an old day beyond the recent page is fully paginated and account isolated', async () => {
    const day = '2026-02-02';
    const group = crypto.randomUUID();
    await db.addEntries(userId, Array.from({ length: 121 }, (_, i) => row(`Recent ${i}`, '2026-10-23T12:00:00Z')));
    await db.addEntries(userId, [
      row('Old breakfast', `${day}T12:00:00Z`, { mealGroup: group, mealName: 'Old meal' }),
      row('Old breakfast side', `${day}T12:00:00Z`, { mealGroup: group, mealName: 'Old meal' }),
      row('Old lunch', `${day}T17:00:00Z`),
      row('Old dinner', `${day}T22:00:00Z`),
      row('Old evening', '2026-02-03T04:59:59.999Z'),
      row('Deleted old item', `${day}T18:00:00Z`),
      row('Before old day', `${day}T04:59:59.999Z`),
      row('After old day', '2026-02-03T05:00:00Z')
    ]);
    const deleted = await db.getPool().query('SELECT id FROM entries WHERE user_id=$1 AND item_name=$2', [userId, 'Deleted old item']);
    await db.deleteEntry(userId, deleted.rows[0].id);
    await db.addEntries(otherUserId, [row('Other account private item', `${day}T19:00:00Z`)]);
    await db.setNutritionDayCompleteness(userId, day, 'partial', 'America/New_York');

    const legacy = await db.getDashboard(userId, day, { timezone: 'America/New_York', limit: 100 });
    assert.equal(legacy.entries.length, 100);
    assert.ok(legacy.entries.every(entry => entry.itemName.startsWith('Recent ')));
    assert.equal(legacy.currentDayTotals.day, day);
    assert.equal(legacy.currentDayTotals.calories, 500);

    const entries = [];
    for (const [offset, count] of [[0, 2], [2, 2], [4, 1], [6, 0]]) {
      const page = await db.getDashboard(userId, day, { entriesDay: day, timezone: 'America/New_York', limit: 2, offset });
      assert.deepEqual(page.pagination, { limit: 2, offset, returned: count });
      assert.equal(page.currentDayTotals.calories, 500, 'daily summary is independent of page size');
      assert.equal(page.currentDayTotals.completeness.state, 'partial', 'reading history never marks a day complete');
      assert.deepEqual(page.targets, legacy.targets);
      assert.deepEqual(page.sevenDayAverage, legacy.sevenDayAverage);
      assert.deepEqual(page.previousDays, legacy.previousDays);
      assert.ok(page.entries.every(entry => entry.day === day));
      entries.push(...page.entries);
    }
    assert.deepEqual(entries.map(entry => entry.itemName), [
      'Old evening', 'Old dinner', 'Old lunch', 'Old breakfast side', 'Old breakfast'
    ]);
    assert.equal(new Set(entries.map(entry => entry.id)).size, 5);
    assert.equal(entries.at(-1).mealGroup, group);
    assert.equal(entries.at(-2).mealGroup, group);
    const repeat = await db.getDashboard(userId, day, { entriesDay: day, timezone: 'America/New_York', limit: 2 });
    assert.deepEqual(repeat.entries.map(entry => entry.id), entries.slice(0, 2).map(entry => entry.id));
  });

  for (const scenario of [
    { label: '23-hour spring DST day', day: '2026-03-08', timezone: 'America/New_York',
      before: '2026-03-08T04:59:59.999Z', start: '2026-03-08T05:00:00Z',
      middle: ['2026-03-08T06:30:00Z', '2026-03-08T07:30:00Z'],
      end: '2026-03-09T03:59:59.999Z', after: '2026-03-09T04:00:00Z' },
    { label: '25-hour fall DST day', day: '2026-11-01', timezone: 'America/New_York',
      before: '2026-11-01T03:59:59.999Z', start: '2026-11-01T04:00:00Z',
      middle: ['2026-11-01T05:30:00Z', '2026-11-01T06:30:00Z'],
      end: '2026-11-02T04:59:59.999Z', after: '2026-11-02T05:00:00Z' },
    { label: 'leap day with fractional timezone offset', day: '2024-02-29', timezone: 'Pacific/Chatham',
      before: '2024-02-28T10:14:59.999Z', start: '2024-02-28T10:15:00Z',
      middle: ['2024-02-28T22:15:00Z'],
      end: '2024-02-29T10:14:59.999Z', after: '2024-02-29T10:15:00Z' }
  ]) {
    await t.test(`day bounds include the full ${scenario.label}`, async () => {
      const inside = [scenario.start, ...scenario.middle, scenario.end];
      const expected = inside.map((time, i) => row(`${scenario.label} inside ${i}`, time));
      await db.addEntries(userId, [row(`${scenario.label} before`, scenario.before), ...expected,
        row(`${scenario.label} after`, scenario.after)]);
      const page = await db.getDashboard(userId, scenario.day, {
        entriesDay: scenario.day, timezone: scenario.timezone, limit: 50
      });
      assert.deepEqual(page.entries.map(entry => entry.itemName), expected.map(entry => entry.itemName).reverse());
      assert.ok(page.entries.every(entry => entry.day === scenario.day));
      assert.equal(page.currentDayTotals.calories, expected.length * 100);
    });
  }

  await t.test('invalid calendar dates and non-scalar day filters reject', async () => {
    for (const entriesDay of ['', '2026-02-29', '2026-04-31', '0000-01-01',
      '2026-13-01', '2026-1-01', '2026-10-23T00:00:00Z', ['2026-10-23'], { day: '2026-10-23' }]) {
      await assert.rejects(db.getDashboard(userId, undefined, { entriesDay }), /entriesDay/);
    }
    const empty = await db.getDashboard(userId, '2024-03-15', { entriesDay: '2024-03-15', timezone: 'UTC' });
    assert.deepEqual(empty.entries, []);
    assert.equal(empty.currentDayTotals.completeness.state, 'unknown');
  });
});

test('weekly summary rows match the weekly-review collector on PostgreSQL', { skip: !process.env.TEST_DATABASE_URL }, async (t) => {
  const originalDatabaseUrl = process.env.DATABASE_URL;
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
  const dbPath = path.join(__dirname, '..', 'src', 'db.js');
  delete require.cache[dbPath];
  const db = require(dbPath);
  const { buildMacrosSummary, parseWeekParam } = require('../src/weekly-summary');
  const userId = `weekly-summary-${crypto.randomUUID()}`;
  const email = `${userId}@Example.test`;
  t.after(async () => {
    try {
      await db.deleteUserAccount(userId);
    } finally {
      await db.getPool().end();
      delete require.cache[dbPath];
      if (originalDatabaseUrl == null) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = originalDatabaseUrl;
    }
  });
  await require('./helpers/database').initializeTestSchema(db);
  await db.upsertUser({ id: userId, provider: 'local-dev', providerUserId: userId,
    email, name: 'Weekly summary', timezone: 'America/New_York' });

  // Same fixture as weekly-review test/fixtures/seed.mjs for macro_tracker.
  const pool = db.getPool();
  const range = parseWeekParam('2026-10-26');
  const days = [...range.prev.days, ...range.week.days];
  for (const [i, day] of days.entries()) {
    const thisWeek = i >= 7;
    await pool.query(
      `INSERT INTO entries (user_id, item_name, quantity, calories, protein, carbs, fat, fiber, consumed_at)
       VALUES ($1, 'lunch', 1, $2, $3, 200, 60, 12, $4), ($1, 'dinner', 1, 900, 50, 90, 30, NULL, $5)`,
      [userId, thisWeek ? 1150 : 1050, thisWeek ? 75 : 60, `${day}T17:00:00Z`, `${day}T23:30:00Z`]
    );
    if (i % 7 !== 3) await db.setNutritionDayCompleteness(userId, day, 'complete', 'America/New_York');
  }
  // 01:00 local on Nov 2 is outside the week; deleted rows never count.
  await pool.query(`INSERT INTO entries (user_id, item_name, quantity, calories, protein, carbs, fat, consumed_at)
                    VALUES ($1, 'late', 1, 5000, 0, 0, 0, '2026-11-02T06:00:00Z')`, [userId]);
  await pool.query(`INSERT INTO entries (user_id, item_name, quantity, calories, protein, carbs, fat, consumed_at, deleted_at)
                    VALUES ($1, 'oops', 1, 9999, 0, 0, 0, '2026-10-27T17:00:00Z', now())`, [userId]);
  // Drinks: a glass of wine (125 kcal, 4 g carbs) and a spirit with no macros
  // count for what their macros don't explain; a food whose name only looks
  // like a drink, and an unnamed calorie-only entry, add nothing.
  await pool.query(`INSERT INTO entries (user_id, item_name, quantity, calories, protein, carbs, fat, consumed_at) VALUES
                    ($1, 'Pinot Noir, 5 oz', 1, 125, 0, 4, 0, '2026-10-30T23:00:00Z'),
                    ($1, 'Bourbon', 1, 100, 0, 0, 0, '2026-10-30T23:30:00Z'),
                    ($1, 'Apple cider vinegar', 1, 3, 0, 0.1, 0, '2026-10-30T17:00:00Z'),
                    ($1, 'Ginger snack, quick add', 1, 200, 0, 0, 0, '2026-10-30T18:00:00Z'),
                    ($1, 'Red wine', 1, 125, 0, 4, 0, '2026-10-21T23:00:00Z')`, [userId]);
  await pool.query(`INSERT INTO macro_targets (user_id, macro, effective_date, target) VALUES
                    ($1,'calories','2026-09-01',2000), ($1,'protein','2026-09-01',130), ($1,'protein','2026-10-28',140),
                    ($1,'protein','2026-11-05',150)`, [userId]);
  await pool.query(`INSERT INTO weight_entries (user_id, weight, logged_at) VALUES
                    ($1, 181.0, '2026-10-20T12:00:00Z'), ($1, 180.2, '2026-10-22T12:00:00Z'),
                    ($1, 179.6, '2026-10-27T12:00:00Z'), ($1, 179.2, '2026-10-30T12:00:00Z')`, [userId]);
  await pool.query(`INSERT INTO waist_entries (user_id, value_cm, unit, method, readings, logged_at) VALUES
                    ($1, 85.725, 'in', 'navel_relaxed', '[85.725]', '2026-10-31T12:00:00Z')`, [userId]);

  // Apple Health and manual sleep count; deleted rows and rows linked to a direct
  // Oura document (Oura API data) never do.
  await pool.query(`INSERT INTO sleep_entries (user_id, duration_hours, logged_at, source, external_id) VALUES
                    ($1, 7.0, '2026-10-28T03:30:00Z', 'healthkit', 'hk-1'), ($1, 1.5, '2026-10-28T01:00:00Z', 'manual', NULL),
                    ($1, 6.0, '2026-10-21T03:30:00Z', 'manual', NULL)`, [userId]);
  await pool.query(`INSERT INTO sleep_entries (user_id, duration_hours, logged_at, source, external_id, deleted_at) VALUES
                    ($1, 12, '2026-10-29T03:30:00Z', 'healthkit', 'hk-del', now())`, [userId]);
  await pool.query(`INSERT INTO sleep_entries (user_id, duration_hours, logged_at, source, external_id, oura_document_id) VALUES
                    ($1, 11, '2026-10-30T03:30:00Z', 'healthkit', 'hk-oura', 'oura-doc-1')`, [userId]);
  // Apple Health daily metrics: live HealthKit rows inside each week only.
  await pool.query(`INSERT INTO health_daily_metrics (user_id, local_date, metric, value, external_id) VALUES
                    ($1, '2026-10-27', 'steps', 10000, 'steps:2026-10-27'), ($1, '2026-10-28', 'steps', 7001, 'steps:2026-10-28'),
                    ($1, '2026-10-27', 'resting_heart_rate_bpm', 54.25, NULL), ($1, '2026-10-30', 'hrv_sdnn_ms', 48.06, NULL),
                    ($1, '2026-10-29', 'vo2max_ml_kg_min', 42.04, NULL), ($1, '2026-11-01', 'vo2max_ml_kg_min', 42.36, NULL),
                    ($1, '2026-10-21', 'steps', 6000, NULL), ($1, '2026-10-21', 'resting_heart_rate_bpm', 57, NULL),
                    ($1, '2026-11-02', 'steps', 99999, NULL), ($1, '2026-10-18', 'steps', 99999, NULL),
                    ($1, '2026-10-27', 'walking_running_distance_m', 8047, NULL), ($1, '2026-10-27', 'heart_rate_avg_bpm', 66, NULL),
                    ($1, '2026-10-21', 'walking_running_distance_m', 4828, NULL), ($1, '2026-10-21', 'heart_rate_avg_bpm', 70, NULL)`, [userId]);
  await pool.query(`INSERT INTO health_daily_metrics (user_id, local_date, metric, value, deleted_at) VALUES
                    ($1, '2026-10-29', 'steps', 99999, now())`, [userId]);
  await pool.query(`INSERT INTO health_daily_metrics (user_id, local_date, metric, value, source) VALUES
                    ($1, '2026-10-31', 'steps', 99999, 'imported')`, [userId]);
  const rows = await db.getWeeklySummaryRows(email.toUpperCase(), { startDay: range.prev.start, endDay: range.week.end });
  assert.equal(rows.user.id, userId);
  const r = buildMacrosSummary(rows, range);
  assert.equal(r.status, 'ok');
  assert.equal(r.current.days[1].calories, 2050); // deleted 9999 excluded
  assert.equal(r.current.days[6].calories, 2050); // 01:00 Nov 2 entry excluded
  assert.equal(r.current.days[0].fiber, null); // dinner has no fiber
  assert.equal(r.current.completeDays, 6);
  assert.equal(r.current.avgProtein, 125);
  assert.equal(r.previous.avgProtein, 110);
  assert.equal(r.targets.protein, 140); // latest effective target as of week end
  assert.equal(r.targets.fiber, null); // no default filled in
  assert.equal(r.current.waistIn.latest, 33.75);
  assert.equal(r.change.weight, -1.2);
  assert.deepEqual(r.current.alcohol, { days: 1, drinks: 2, kcal: 209 }); // 109 + 100, on Oct 30
  assert.equal(r.current.days[4].alcoholKcal, 209);
  assert.equal(r.current.days[0].alcoholKcal, 0);
  assert.deepEqual(r.previous.alcohol, { days: 1, drinks: 1, kcal: 109 });
  assert.equal(r.change.alcoholKcal, 100);
  assert.equal(r.current.sleepScore, null);
  assert.equal(r.current.sleepNights, 1); // Oct 27 local: 7.0 + 1.5 summed
  assert.equal(r.current.avgSleepHours, 8.5);
  assert.equal(r.previous.avgSleepHours, 6);
  assert.equal(r.change.avgSleepHours, 2.5);
  assert.equal(r.current.avgSteps, null); // Oura slot stays null
  assert.deepEqual(r.current.health, {
    daysWithData: 5, // Oct 27, 28, 29 (VO2), 30, Nov 1; deleted/other-source/out-of-week rows excluded
    avgSteps: 8501,
    avgActiveEnergyKcal: null,
    avgExerciseMinutes: null,
    avgRestingHeartRate: 54.3,
    avgHrvMs: 48.1,
    latestVo2Max: 42.4,
    avgDistanceMiles: 5,
    avgFlightsClimbed: null,
    avgWalkingSpeedMph: null,
    avgHeartRateBpm: 66,
    avgLowestHeartRateBpm: null,
    avgRespiratoryRate: null,
    avgOxygenSaturationPct: null
  });
  assert.deepEqual(r.previous.health, {
    daysWithData: 1, avgSteps: 6000, avgActiveEnergyKcal: null, avgExerciseMinutes: null,
    avgRestingHeartRate: 57, avgHrvMs: null, latestVo2Max: null,
    avgDistanceMiles: 3, avgFlightsClimbed: null, avgWalkingSpeedMph: null, avgHeartRateBpm: 70,
    avgLowestHeartRateBpm: null, avgRespiratoryRate: null, avgOxygenSaturationPct: null
  });
  assert.deepEqual(r.change.health, {
    avgSteps: 2501, avgRestingHeartRate: -2.7, avgHrvMs: null, avgDistanceMiles: 2, avgHeartRateBpm: -4
  });

  assert.deepEqual(await db.getWeeklySummaryRows('nobody-weekly-summary@example.test', { startDay: range.prev.start, endDay: range.week.end }), { user: null });
});

test('checkin evidence rows are read-only, bounded and Oura-free on PostgreSQL', { skip: !process.env.TEST_DATABASE_URL }, async (t) => {
  const originalDatabaseUrl = process.env.DATABASE_URL;
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
  const dbPath = path.join(__dirname, '..', 'src', 'db.js');
  delete require.cache[dbPath];
  const db = require(dbPath);
  const { buildCheckinEvidence } = require('../src/checkin-evidence');
  const userId = `checkin-evidence-${crypto.randomUUID()}`;
  const otherId = `checkin-evidence-other-${crypto.randomUUID()}`;
  const email = `${userId}@Example.test`;
  t.after(async () => {
    try {
      await db.deleteUserAccount(userId);
      await db.deleteUserAccount(otherId);
    } finally {
      await db.getPool().end();
      delete require.cache[dbPath];
      if (originalDatabaseUrl == null) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = originalDatabaseUrl;
    }
  });
  await require('./helpers/database').initializeTestSchema(db);
  await db.upsertUser({ id: userId, provider: 'local-dev', providerUserId: userId,
    email, name: 'Checkin evidence', timezone: 'America/Chicago' });
  await db.upsertUser({ id: otherId, provider: 'local-dev', providerUserId: otherId,
    email: `${otherId}@example.test`, name: 'Other', timezone: 'America/Chicago' });
  const pool = db.getPool();

  // Nov 2-8 in America/Chicago. 05:30Z on Nov 2 is still Nov 1 local.
  await pool.query(`INSERT INTO entries (user_id, item_name, quantity, unit, calories, protein, carbs, fat, fiber, consumed_at, meal_name, source, source_detail) VALUES
    ($1, 'oats', 1, 'cup', 300, 10, 54, 5, 8, '2026-11-03T14:00:00Z', 'Breakfast', 'manual', NULL),
    ($1, 'early', 1, NULL, 100, 1, 1, 1, NULL, '2026-11-02T05:30:00Z', NULL, 'manual', NULL),
    ($1, 'oura-src', 1, NULL, 100, 1, 1, 1, NULL, '2026-11-03T15:00:00Z', NULL, 'Oura', NULL),
    ($1, 'oura-detail', 1, NULL, 100, 1, 1, 1, NULL, '2026-11-03T15:00:00Z', NULL, 'import', 'via OURA ring')`, [userId]);
  await pool.query(`INSERT INTO entries (user_id, item_name, quantity, calories, protein, carbs, fat, consumed_at, deleted_at)
    VALUES ($1, 'deleted', 1, 999, 0, 0, 0, '2026-11-03T15:00:00Z', now()), ($2, 'other', 1, 999, 0, 0, 0, '2026-11-03T15:00:00Z', NULL)`, [userId, otherId]);
  await db.setNutritionDayCompleteness(userId, '2026-11-03', 'complete', 'America/Chicago');
  await db.setNutritionDayCompleteness(userId, '2026-11-04', 'partial', 'America/Chicago');
  await pool.query(`INSERT INTO macro_targets (user_id, macro, effective_date, target) VALUES
    ($1,'protein','2026-01-01',170), ($1,'protein','2026-11-05',180), ($1,'protein','2026-11-09',190),
    ($1,'workouts','2026-01-01',4)`, [userId]);
  await pool.query(`INSERT INTO weight_entries (user_id, weight, logged_at, source, external_id) VALUES
    ($1, 180.2, '2026-11-03T12:00:00Z', 'manual', NULL), ($1, 179.9, '2026-11-04T12:00:00Z', 'healthkit', 'hk-w1'),
    ($1, 175, '2026-11-05T12:00:00Z', 'oura', NULL), ($1, 175, '2026-11-05T13:00:00Z', 'healthkit', 'oura:abc')`, [userId]);
  await pool.query(`INSERT INTO weight_entries (user_id, weight, logged_at, deleted_at) VALUES ($1, 150, '2026-11-05T12:00:00Z', now())`, [userId]);
  const waist = await pool.query(`INSERT INTO waist_entries (user_id, value_cm, unit, method, readings, notes, logged_at) VALUES
    ($1, 85.725, 'in', 'navel_relaxed', '[33.75]', 'am', '2026-11-04T12:00:00Z') RETURNING id`, [userId]);
  const checkinId = crypto.randomUUID();
  await pool.query(`INSERT INTO progress_checkins (id, user_id, day, notes, waist_entry_id) VALUES ($1, $2, '2026-11-04', 'leaner', $3)`,
    [checkinId, userId, waist.rows[0].id]);
  await pool.query(`INSERT INTO progress_photos (id, user_id, checkin_id, view, object_key, ready) VALUES
    ($1, $3, $4, 'front', 'private/front.jpg', TRUE), ($2, $3, $4, 'side', 'private/side.jpg', FALSE)`,
  [crypto.randomUUID(), crypto.randomUUID(), userId, checkinId]);
  await pool.query(`INSERT INTO weight_targets (user_id, target_weight, target_date, effective_date) VALUES
    ($1, 172, '2027-06-01', '2026-09-01'), ($1, 170, '2027-06-01', '2026-12-01')`, [userId]);
  await pool.query(`INSERT INTO sleep_entries (user_id, duration_hours, wake_ups, logged_at, source, external_id) VALUES
    ($1, 7.5, 1, '2026-11-04T04:00:00Z', 'healthkit', 'hk-1'), ($1, 6, 0, '2026-11-05T05:00:00Z', 'manual', NULL),
    ($1, 9, 0, '2026-11-05T05:00:00Z', 'oura', 'o-1'), ($1, 9, 0, '2026-11-06T05:00:00Z', 'healthkit', 'Oura-sleep-1')`, [userId]);
  await pool.query(`INSERT INTO sleep_entries (user_id, duration_hours, logged_at, source, external_id, oura_document_id) VALUES
    ($1, 9, '2026-11-07T05:00:00Z', 'healthkit', 'hk-linked', 'oura-doc-1')`, [userId]);
  await pool.query(`INSERT INTO sleep_entries (user_id, duration_hours, logged_at, source, deleted_at) VALUES
    ($1, 9, '2026-11-07T05:00:00Z', 'manual', now())`, [userId]);

  const before = await pool.query(`SELECT (SELECT COUNT(*) FROM audit_log) AS audits,
    (SELECT COUNT(*) FROM entries WHERE user_id = $1) AS entries`, [userId]);
  const rows = await db.getCheckinEvidenceRows(email.toUpperCase(), { startDay: '2026-11-02', endDay: '2026-11-08' });
  const after = await pool.query(`SELECT (SELECT COUNT(*) FROM audit_log) AS audits,
    (SELECT COUNT(*) FROM entries WHERE user_id = $1) AS entries`, [userId]);
  assert.deepEqual(after.rows, before.rows);
  assert.deepEqual(rows.user, { id: userId, timezone: 'America/Chicago' });
  const data = JSON.parse(JSON.stringify(buildCheckinEvidence(rows)));
  assert.equal(data.status, 'ok');
  assert.deepEqual(data.entries.map((e) => e.item_name), ['oats']);
  assert.equal(data.entries[0].localDate, '2026-11-03');
  assert.equal(data.entries[0].consumed_at, '2026-11-03T14:00:00.000Z');
  assert.equal(typeof data.entries[0].id, 'number');
  assert.deepEqual(data.nutritionDays, [{ localDate: '2026-11-03', state: 'complete' }, { localDate: '2026-11-04', state: 'partial' }]);
  assert.deepEqual(data.macroTargets, [
    { macro: 'protein', target: 170, effective_date: '2026-01-01' },
    { macro: 'protein', target: 180, effective_date: '2026-11-05' }
  ]);
  assert.deepEqual(data.weights.map((w) => [w.weight, w.localDate, w.source]), [[180.2, '2026-11-03', 'manual'], [179.9, '2026-11-04', 'healthkit']]);
  assert.equal(data.waists.length, 1);
  const { id: waistId, logged_at: waistLoggedAt, ...waistFields } = data.waists[0];
  assert.equal(waistId, Number(waist.rows[0].id));
  assert.equal(waistLoggedAt, '2026-11-04T12:00:00.000Z');
  assert.deepEqual(waistFields, { readings: [33.75], unit: 'in', method: 'navel_relaxed', value_cm: 85.725, notes: 'am', localDate: '2026-11-04' });
  assert.deepEqual(data.checkins, [{ id: checkinId, day: '2026-11-04', notes: 'leaner' }]);
  assert.deepEqual(data.photos.map((p) => [p.checkin_id, p.view, p.day]), [[checkinId, 'front', '2026-11-04']]);
  assert.doesNotMatch(JSON.stringify(data), /private\//);
  assert.deepEqual(data.weightTargets, [{ target_weight: 172, target_date: '2027-06-01', effective_date: '2026-09-01' }]);
  // Nights of Nov 3 (22:00 local), Nov 4 (23:00 local) and Nov 5: the Oura app's
  // HealthKit copy is kept (not Oura API data); source 'oura', Oura-document-linked
  // and deleted rows are excluded.
  assert.deepEqual(data.sleep.map((s) => [s.localDate, s.durationHours, s.wakeUps, s.source]),
    [['2026-11-03', 7.5, 1, 'healthkit'], ['2026-11-04', 6, 0, 'manual'], ['2026-11-05', 9, 0, 'healthkit']]);

  assert.deepEqual(await db.getCheckinEvidenceRows('nobody-checkin-evidence@example.test', { startDay: '2026-11-02', endDay: '2026-11-08' }), { user: null });
});
