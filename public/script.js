function scaledFiber(value, scale = 1) {
  return value == null || value === '' ? null : Number((Number(value) * scale).toFixed(2));
}
function totalFiber(items) {
  return items.length && items.every(item => item.fiber != null) ? items.reduce((sum, item) => sum + Number(item.fiber), 0) : null;
}
function fiberText(value) {
  return value == null ? 'Fiber unknown' : `${fmtNumber(value)}g fiber`;
}
let waistEntries = [];
let waistLoading = false;
const state = {
  parsedMeal: null,
  mealEditorBusy: false,
  quickAddBusy: false,
  todayFitBusyId: null,
  savedItems: [],
  historyQuickItems: [],
  quickEntriesLoading: false,
  quickEntriesLoaded: false,
  quickEntriesError: '',
  quickSelectedKey: '',
  quickSourceFilter: 'all',
  quickSearchText: '',
  editingEntryId: null,
  mealImageAttachments: [],
  mealImageLoading: false,
  selectedEntriesDay: '',
  entriesDayLog: null,
  dayCompletenessByDay: new Map(),
  dashboardData: null,
  selectedTrendMacro: 'calories',
  selectedPage: 'today',
  selectedHealthPage: 'sleep',
  pageScrollPositions: {},
  healthScrollPositions: {},
  todayResponse: null,
  todayLastUpdatedAt: null,
  todayLoadError: null,
  pendingWorkout: null,
  weightChartRows: [],
  weightTarget: null,
  workoutChartRows: [],
  workoutCalChartRows: [],
  analysisReport: null,
  weeklyRecap: null,
  analysisAutoRan: false,
  macroTargetHistory: [],
  macroTargetHistoryByDay: new Map(),
  macroSnapshotPeriod: 'weekly',
  weightSnapshotPeriod: 'weekly',
  workoutSnapshotPeriod: 'weekly',
  healthSnapshotPeriod: 'weekly',
  sleepSnapshotPeriod: 'weekly',
  activitySnapshotPeriod: 'weekly',
  activityMetrics: null,
  sleepTargetHours: 8,
  healthEntries: [],
  healthOccurrenceRows: [],
  healthDaysCounted: 0,
  sleepEntries: [],
  sleepChartRows: [],
  weightEntries: [],
  weightChartEntries: [],
  workoutEntries: [],
  workoutOccurrenceRows: [],
  workoutDaysCounted: 0,
  coachDismissalsLoaded: false,
  coachDismissals: {
    today: new Map(),
    pattern: new Set()
  },
  visibleCoachSuggestions: {},
  disabledCoachCategories: new Set(),
  expandedMealGroups: new Set(),
  selectedEntryIds: new Set(),
  selectedMealGroups: new Set(),
  editingEntries: false,
  appVersion: null,
  currentUser: null,
  integrationAccessSources: [],
  features: {
    sexualActivity: false
  },
  sexualActivityPageVisible: true,
  logPaging: {
    weight: { offset: 0, hasMore: true, loading: false },
    workout: { offset: 0, hasMore: true, loading: false },
    sleep: { offset: 0, hasMore: true, loading: false },
    health: { offset: 0, hasMore: true, loading: false }
  }
};

const BUILD_HASH_DIGITS = 7;
const LOG_PAGE_SIZE = 30;
const MAX_MEAL_PARSE_IMAGES = 4;
const WEB_COACH_DISABLED_CATEGORIES_KEY = 'daily_macros_coach_disabled_categories';
const WEB_SEXUAL_ACTIVITY_PAGE_VISIBLE_KEY = 'daily_macros_sexual_activity_page_visible';

function formatBuildLabel(build) {
  const value = String(build || '').trim();
  if (/^[0-9a-f]{8,40}$/i.test(value)) {
    return value.slice(0, BUILD_HASH_DIGITS);
  }
  return value;
}

state.disabledCoachCategories = readDisabledCoachCategories();
state.sexualActivityPageVisible = readSexualActivityPageVisible();

const mealTextEl = document.getElementById('meal-text');
const consumedAtEl = document.getElementById('consumed-at');
const parseBtnEl = document.getElementById('parse-btn');
const saveParsedBtnEl = document.getElementById('save-parsed-btn');
const addPhotoBtnEl = document.getElementById('add-photo-btn');
const useCameraBtnEl = document.getElementById('use-camera-btn');
const barcodeLookupBtnEl = document.getElementById('barcode-lookup-btn');
const mealPhotoInputEl = document.getElementById('meal-photo-input');
const mealCameraInputEl = document.getElementById('meal-camera-input');
const mealPhotoPreviewWrapEl = document.getElementById('meal-photo-preview-wrap');
const parseNoteEl = document.getElementById('parse-note');
const parsedItemsContainerEl = document.getElementById('parsed-items-container');
const quickSelectEl = document.getElementById('quick-entry-select');
const quickSearchEl = document.getElementById('quick-entry-search');
const quickSearchClearEl = document.getElementById('quick-search-clear');
const quickMultiplierEl = document.getElementById('quick-multiplier');
const quickAddPreviewEl = document.getElementById('quick-add-preview');
const quickAddBtnEl = document.getElementById('quick-add-btn');
const quickEditToggleBtnEl = document.getElementById('quick-edit-toggle-btn');
const copyYesterdayBtnEl = document.getElementById('copy-yesterday-btn');
const todayCaloriesEl = document.getElementById('today-calories');
const todayProteinEl = document.getElementById('today-protein');
const todayCarbsEl = document.getElementById('today-carbs');
const todayFatEl = document.getElementById('today-fat');
const todayCaloriesTargetEl = document.getElementById('today-calories-target');
const todayProteinTargetEl = document.getElementById('today-protein-target');
const todayCarbsTargetEl = document.getElementById('today-carbs-target');
const todayFatTargetEl = document.getElementById('today-fat-target');
const todayCaloriesProgressEl = document.getElementById('today-calories-progress');
const todayProteinProgressEl = document.getElementById('today-protein-progress');
const todayCarbsProgressEl = document.getElementById('today-carbs-progress');
const todayFatProgressEl = document.getElementById('today-fat-progress');
const editTargetsLinkEl = document.getElementById('edit-targets-link');
const avgCaloriesEl = document.getElementById('avg-calories');
const avgProteinEl = document.getElementById('avg-protein');
const avgCarbsEl = document.getElementById('avg-carbs');
const avgFatEl = document.getElementById('avg-fat');
const avgCaloriesTargetEl = document.getElementById('avg-calories-target');
const avgProteinTargetEl = document.getElementById('avg-protein-target');
const avgCarbsTargetEl = document.getElementById('avg-carbs-target');
const avgFatTargetEl = document.getElementById('avg-fat-target');
const avgCaloriesProgressEl = document.getElementById('avg-calories-progress');
const avgProteinProgressEl = document.getElementById('avg-protein-progress');
const avgCarbsProgressEl = document.getElementById('avg-carbs-progress');
const avgFatProgressEl = document.getElementById('avg-fat-progress');
const weeklyAvgNoteEl = document.getElementById('weekly-avg-note');
const trendMacroCards = Array.from(document.querySelectorAll('.trend-macro-card'));
const macroProgressCards = Array.from(document.querySelectorAll('.macro-progress-card'));
const trendCanvasEl = document.getElementById('trend-canvas');
const trendTooltipEl = document.getElementById('trend-tooltip');
const trendAverageValueEl = document.getElementById('trend-average-value');
const trendEmptyStateEl = document.getElementById('trend-empty-state');
const trendCoverageCountEl = document.getElementById('trend-coverage-count');
const trendCoverageProgressEl = document.getElementById('trend-coverage-progress');
const trendCoverageDetailEl = document.getElementById('trend-coverage-detail');
const trendReviewDaysBtnEl = document.getElementById('trend-review-days-btn');
const trendTargetValueEl = document.getElementById('trend-target-value');
const macroSnapshotHeadingEl = document.getElementById('stats-heading');
const macroPeriodToggleEl = document.getElementById('macro-period-toggle');
const weightSnapshotHeadingEl = document.getElementById('weight-snapshot-heading');
const weightPeriodToggleEl = document.getElementById('weight-period-toggle');
const workoutSnapshotHeadingEl = document.getElementById('workout-snapshot-heading');
const workoutPeriodToggleEl = document.getElementById('workout-period-toggle');
const workoutOccurrenceStatEl = document.getElementById('workout-occurrence-stat');
const avgWorkoutsPerWeekEl = document.getElementById('avg-workouts-per-week');
const avgCalBurnedPerWeekEl = document.getElementById('avg-cal-burned-per-week');
const workoutStatTargetEl = document.getElementById('workout-stat-target');
const workoutCalStatTargetEl = document.getElementById('workout-cal-stat-target');
const workoutStatsNoteEl = document.getElementById('workout-stats-note');
const entriesByDayEl = document.getElementById('entries-by-day');
const entriesPrevDayBtnEl = document.getElementById('entries-prev-day-btn');
const entriesNextDayBtnEl = document.getElementById('entries-next-day-btn');
const entriesTodayBtnEl = document.getElementById('entries-today-btn');
const entriesDayLabelEl = document.getElementById('entries-day-label');
const entriesCompletenessEl = document.getElementById('entries-completeness');
const entriesCompletenessStatusEl = document.getElementById('entries-completeness-status');
const entriesCompletenessDetailEl = document.getElementById('entries-completeness-detail');
const entriesCompletenessBtnEl = document.getElementById('entries-completeness-btn');
const actionBannerEl = document.getElementById('action-banner');
const profileMenuEl = document.getElementById('profile-menu');
const profileChipEl = document.getElementById('profile-chip');
const profilePopoverEl = document.getElementById('profile-popover');
const profileAvatarEl = document.getElementById('profile-avatar');
const profileNameEl = document.getElementById('profile-name');
const profileEmailEl = document.getElementById('profile-email');
const accountInfoBtnEl = document.getElementById('account-info-btn');
const adminPageBtnEl = document.getElementById('admin-page-btn');
const logoutBtnEl = document.getElementById('logout-btn');
const pageMenuItems = Array.from(document.querySelectorAll('.nav-tab'));
const healthPageMenuItems = Array.from(document.querySelectorAll('.health-subnav-btn'));
const healthPanes = {
  weight: document.getElementById('weight-page'),
  sleep: document.getElementById('sleep-page'),
  activity: document.getElementById('activity-page'),
  'sexual-activity': document.getElementById('sexual-activity-page')
};
const sexualActivityFeatureEls = Array.from(document.querySelectorAll('.sexual-activity-feature'));
const appPages = {
  today: document.getElementById('today-page'),
  macros: document.getElementById('macros-page'),
  workout: document.getElementById('workout-page'),
  health: document.getElementById('health-page'),
  insights: document.getElementById('analysis-page')
};
const coachSlotEls = {
  today: document.getElementById('today-coach'),
  macros: document.getElementById('macros-coach'),
  workout: document.getElementById('workout-coach'),
  weight: document.getElementById('weight-coach'),
  sleep: document.getElementById('sleep-coach')
};
const todayRefreshBtnEl = document.getElementById('today-refresh-btn');
const todayFreshnessCardEl = document.getElementById('today-freshness-card');
const todayFreshnessIconEl = document.getElementById('today-freshness-icon');
const todayFreshnessEl = document.getElementById('today-freshness');
const todayFreshnessDetailEl = document.getElementById('today-freshness-detail');
const todayEmptyCardEl = document.getElementById('today-empty-card');
const todayRemainingCaloriesEl = document.getElementById('today-remaining-calories');
const todayRemainingProteinEl = document.getElementById('today-remaining-protein');
const todayMacroBarsEl = document.getElementById('today-macro-bars');
const todayFitsEl = document.getElementById('today-fits');
const todayFitsListEl = document.getElementById('today-fits-list');
const todayMacroDetailEl = document.getElementById('today-macro-detail');
const todayRecoveryValueEl = document.getElementById('today-recovery-value');
const todayRecoveryDetailEl = document.getElementById('today-recovery-detail');
const todayRecoverySourceEl = document.getElementById('today-recovery-source');
const todayRecoveryActionEl = document.getElementById('today-recovery-action');
const todayWorkoutValueEl = document.getElementById('today-workout-value');
const todayWorkoutDetailEl = document.getElementById('today-workout-detail');
const todayWorkoutActionEl = document.getElementById('today-workout-action');
const todayWeightValueEl = document.getElementById('today-weight-value');
const todayWeightDetailEl = document.getElementById('today-weight-detail');
const todayWeightActionEl = document.getElementById('today-weight-action');
const todaySyncValueEl = document.getElementById('today-sync-value');
const todaySyncDetailEl = document.getElementById('today-sync-detail');
const weightLoggedAtEl = document.getElementById('weight-logged-at');
const weightValueEl = document.getElementById('weight-value');
const saveWeightBtnEl = document.getElementById('save-weight-btn');
const editWeightTargetLinkEl = document.getElementById('edit-weight-target-link');
const weightNoteEl = document.getElementById('weight-note');
const weightCanvasEl = document.getElementById('weight-canvas');
const weightAverageValueEl = document.getElementById('weight-average-value');
const weightTargetDisplayEl = document.getElementById('weight-target-display');
const weightLogListEl = document.getElementById('weight-log-list');
const workoutTextEl = document.getElementById('workout-text');
const parseWorkoutBtnEl = document.getElementById('parse-workout-btn');
const syncWorkoutsBtnEl = document.getElementById('sync-workouts-btn');
const workoutEditorEl = document.getElementById('workout-editor');
const workoutDescriptionEl = document.getElementById('workout-description');
const workoutHoursEl = document.getElementById('workout-hours');
const workoutCaloriesEl = document.getElementById('workout-calories');
const workoutIntensityEl = document.getElementById('workout-intensity');
const workoutLoggedAtEl = document.getElementById('workout-logged-at');
const saveWorkoutBtnEl = document.getElementById('save-workout-btn');
const workoutQuickListEl = document.getElementById('workout-quick-list');
const workoutLogListEl = document.getElementById('workout-log-list');
const workoutCanvasEl = document.getElementById('workout-canvas');
const workoutCalCanvasEl = document.getElementById('workout-cal-canvas');
const weightTooltipEl = document.getElementById('weight-tooltip');
const workoutCalTooltipEl = document.getElementById('workout-cal-tooltip');
const workoutCalAverageValueEl = document.getElementById('workout-cal-average-value');
const workoutCalTargetDisplayEl = document.getElementById('workout-cal-target-display');
const editWorkoutTargetLinkEl = document.getElementById('edit-workout-target-link');
const sleepLoggedAtEl = document.getElementById('sleep-logged-at');
const sleepHoursEl = document.getElementById('sleep-hours');
const sleepWakeUpsEl = document.getElementById('sleep-wake-ups');
const sleepQualityEl = document.getElementById('sleep-quality');
const sleepNotesEl = document.getElementById('sleep-notes');
const saveSleepBtnEl = document.getElementById('save-sleep-btn');
const sleepLogListEl = document.getElementById('sleep-log-list');
const sleepCanvasEl = document.getElementById('sleep-canvas');
const sleepSnapshotHeadingEl = document.getElementById('sleep-snapshot-heading');
const sleepPeriodToggleEl = document.getElementById('sleep-period-toggle');
const activityPeriodToggleEl = document.getElementById('activity-period-toggle');
const activitySnapshotHeadingEl = document.getElementById('activity-snapshot-heading');
const activityEmptyEl = document.getElementById('activity-empty');
const activityStatsEl = document.getElementById('activity-stats');
const activityStatsNoteEl = document.getElementById('activity-stats-note');
const activityChartsSectionEl = document.getElementById('activity-charts-section');
const sleepAverageValueEl = document.getElementById('sleep-average-value');
const sleepTargetValueEl = document.getElementById('sleep-target-value');
const sleepTooltipEl = document.getElementById('sleep-tooltip');
const editSleepTargetLinkEl = document.getElementById('edit-sleep-target-link');
const healthLoggedAtEl = document.getElementById('health-logged-at');
const healthActivityTypeEl = document.getElementById('health-activity-type');
const saveHealthBtnEl = document.getElementById('save-health-btn');
const healthNoteEl = document.getElementById('health-note');
const healthLogListEl = document.getElementById('health-log-list');
const healthCanvasEl = document.getElementById('health-canvas');
const healthSnapshotHeadingEl = document.getElementById('health-snapshot-heading');
const healthPeriodToggleEl = document.getElementById('health-period-toggle');
const healthOccurrenceStatEl = document.getElementById('health-occurrence-stat');
const analysisDaysEl = document.getElementById('analysis-days');
const analysisGenerateBtnEl = document.getElementById('analysis-generate-btn');
const analysisNoteEl = document.getElementById('analysis-note');
const analysisMetaEl = document.getElementById('analysis-meta');
const analysisSummaryEl = document.getElementById('analysis-summary');
const analysisGoalListEl = document.getElementById('analysis-goal-list');
const analysisAdherenceListEl = document.getElementById('analysis-adherence-list');
const analysisWowListEl = document.getElementById('analysis-wow-list');
const analysisNutritionListEl = document.getElementById('analysis-nutrition-list');
const analysisConfidenceListEl = document.getElementById('analysis-confidence-list');
const analysisProgressListEl = document.getElementById('analysis-progress-list');
const analysisNeedsListEl = document.getElementById('analysis-needs-list');
const analysisNextWeekListEl = document.getElementById('analysis-nextweek-list');
const weeklyRecapMetaEl = document.getElementById('weekly-recap-meta');
const weeklyRecapSummaryEl = document.getElementById('weekly-recap-summary');
const weeklyRecapWinsListEl = document.getElementById('weekly-recap-wins');
const weeklyRecapFocusListEl = document.getElementById('weekly-recap-focus');
const weeklyRecapActionsListEl = document.getElementById('weekly-recap-actions');
const defaultMealTextPlaceholder = mealTextEl ? mealTextEl.placeholder : '';

function toDateTimeLocalValue(date = new Date()) {
  const offset = date.getTimezoneOffset();
  const local = new Date(date.getTime() - offset * 60000);
  return local.toISOString().slice(0, 16);
}

function isoToLocalInputValue(isoString) {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return toDateTimeLocalValue();
  }
  return toDateTimeLocalValue(date);
}

function editedLogTimestamp(localValue, originalTimestamp) {
  if (!localValue || !Number.isFinite(new Date(localValue).getTime())) {
    throw new Error('Choose a valid date and time.');
  }
  // Preserve seconds and the original DST offset when only other fields change.
  return localValue === isoToLocalInputValue(originalTimestamp)
    ? originalTimestamp
    : new Date(localValue).toISOString();
}

function mealConsumedAt() {
  if (Number.isNaN(new Date(consumedAtEl.value).getTime())) {
    consumedAtEl.value = toDateTimeLocalValue();
  }
  return asIso(consumedAtEl.value);
}

function asIso(localValue) {
  const date = new Date(localValue);
  if (Number.isNaN(date.getTime())) {
    return new Date().toISOString();
  }
  return date.toISOString();
}

function fmtNumber(value) {
  return Number(value || 0).toFixed(1).replace('.0', '');
}

function parseWeightInputValue(value) {
  const normalized = String(value ?? '').trim().replace(',', '.');
  const num = Number(normalized);
  return Number.isFinite(num) ? num : 0;
}

function setText(el, value) {
  if (el) {
    el.textContent = value;
  }
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[char]);
}

function escapeAttr(value) {
  return escapeHtml(value).replace(/`/g, '&#96;');
}

function escapeJsonAttr(value) {
  return escapeAttr(JSON.stringify(value));
}

function safeId(value) {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? String(id) : '';
}

function getLocalIsoDay(dateLike = new Date()) {
  const d = dateLike instanceof Date ? dateLike : new Date(dateLike);
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: getTimezone(),
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).formatToParts(d);
    const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    return `${values.year}-${values.month}-${values.day}`;
  } catch (_error) {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return year + '-' + month + '-' + day;
  }
}

function detectBrowserTimezone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/New_York';
  } catch (_e) {
    return 'America/New_York';
  }
}

function getTimezone() {
  return state.currentUser?.timezone || detectBrowserTimezone();
}

const FALLBACK_TIMEZONES = [
  'UTC',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Phoenix',
  'America/Los_Angeles',
  'America/Anchorage',
  'Pacific/Honolulu',
  'America/Toronto',
  'America/Vancouver',
  'America/Mexico_City',
  'America/Bogota',
  'America/Lima',
  'America/Santiago',
  'America/Sao_Paulo',
  'Europe/London',
  'Europe/Dublin',
  'Europe/Paris',
  'Europe/Berlin',
  'Europe/Madrid',
  'Europe/Rome',
  'Europe/Amsterdam',
  'Europe/Stockholm',
  'Europe/Athens',
  'Europe/Istanbul',
  'Africa/Cairo',
  'Africa/Johannesburg',
  'Asia/Jerusalem',
  'Asia/Dubai',
  'Asia/Kolkata',
  'Asia/Bangkok',
  'Asia/Singapore',
  'Asia/Shanghai',
  'Asia/Tokyo',
  'Asia/Seoul',
  'Australia/Perth',
  'Australia/Adelaide',
  'Australia/Sydney',
  'Pacific/Auckland'
];

function supportedTimezones() {
  let zones = [];
  try {
    if (typeof Intl.supportedValuesOf === 'function') {
      zones = Intl.supportedValuesOf('timeZone');
    }
  } catch (_error) {
    zones = [];
  }
  return zones.length ? zones : FALLBACK_TIMEZONES;
}

function renderTimezoneOptions(selectedTimezone, browserTimezone) {
  const zones = new Set(supportedTimezones());
  if (selectedTimezone) zones.add(selectedTimezone);
  if (browserTimezone) zones.add(browserTimezone);
  return Array.from(zones)
    .sort((a, b) => a.localeCompare(b))
    .map((zone) => `<option value="${escapeAttr(zone)}"${zone === selectedTimezone ? ' selected' : ''}>${escapeHtml(zone)}</option>`)
    .join('');
}

function fromIsoDayLocal(isoDay) {
  const [year, month, day] = String(isoDay).split('-').map(Number);
  return new Date(year, (month || 1) - 1, day || 1);
}

function shiftIsoDay(isoDay, deltaDays) {
  const date = new Date(`${isoDay}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + deltaDays);
  return date.toISOString().slice(0, 10);
}

function formatIsoDayLabel(isoDay) {
  const date = fromIsoDayLocal(isoDay);
  return date.toLocaleDateString([], {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  });
}

function normalizeDayCompleteness(record, fallbackDay) {
  const stateValue = String(record?.state || 'unknown').toLowerCase();
  const state = ['complete', 'partial'].includes(stateValue) ? stateValue : 'unknown';
  return {
    day: record?.day || fallbackDay,
    state,
    explicit: state !== 'unknown',
    eligibleForNutritionAnalysis: state === 'complete',
    suggestedState: record?.suggestedState || null,
    suggestionReason: record?.suggestionReason || null,
    timezone: record?.timezone || getTimezone(),
    updatedAt: record?.updatedAt || null
  };
}

function cacheDayCompletenessRows(rows) {
  for (const row of rows || []) {
    if (!row?.day) continue;
    state.dayCompletenessByDay.set(
      row.day,
      normalizeDayCompleteness(row.completeness, row.day)
    );
  }
}

function selectedDayCompleteness() {
  const day = state.selectedEntriesDay || getLocalIsoDay();
  return state.dayCompletenessByDay.get(day) || normalizeDayCompleteness(null, day);
}

function selectedEntriesLog() {
  const log = state.entriesDayLog;
  return log?.day === state.selectedEntriesDay
    && log.account === state.currentUser?.id && log.timezone === getTimezone() ? log : null;
}

function macroEntrySelectionRows() {
  const log = selectedEntriesLog();
  return log ? (log.loaded ? log.entries : []) : state.dashboardData?.entries || [];
}

async function loadSelectedDayEntries({ append = false } = {}) {
  const day = state.selectedEntriesDay;
  if (!day || !state.dashboardData) return;
  const previous = selectedEntriesLog();
  if (append && (!previous || previous.loading || !previous.hasMore)) return;
  const log = append ? previous : {
    day, account: state.currentUser?.id, timezone: getTimezone(),
    entries: [], offset: 0, hasMore: false, loaded: false, totals: null, targets: null
  };
  state.entriesDayLog = log;
  log.loading = true;
  log.error = '';
  const isCurrent = () => state.entriesDayLog === log && selectedEntriesLog() === log;
  renderDashboard(state.dashboardData);
  try {
    do {
      const data = await api(`/api/dashboard?date=${day}&entriesDay=${day}&limit=100&offset=${log.offset}&tz=${encodeURIComponent(log.timezone)}`);
      if (!isCurrent()) return;
      const entries = data.entries || [];
      if (entries.some(entry => getLocalIsoDay(entry.consumedAt) !== day)) {
        throw new Error('The server did not return the selected day.');
      }
      log.entries = appendUniqueById(log.entries, entries);
      log.offset += entries.length;
      log.hasMore = entries.length === 100;
      log.totals = data.currentDayTotals;
      log.targets = data.targets;
      updateCompletenessAcrossState(day, data.currentDayTotals?.completeness);
    } while (log.hasMore);
    log.loaded = true;
  } catch (error) {
    if (!isCurrent()) return;
    log.error = 'This day could not be loaded. Try again.';
  } finally {
    if (isCurrent()) {
      log.loading = false;
      renderDashboard(state.dashboardData);
    }
  }
}

async function selectEntriesDay(day, { focus = false } = {}) {
  if (!state.dashboardData || !/^\d{4}-\d{2}-\d{2}$/.test(day) || day > getLocalIsoDay()) return;
  state.selectedEntriesDay = day;
  clearSelection();
  state.editingEntries = false;
  entriesByDayEl.classList.remove('editing');
  state.expandedMealGroups.clear();
  const pending = loadSelectedDayEntries();
  if (focus) {
    entriesDayLabelEl?.setAttribute('tabindex', '-1');
    entriesDayLabelEl?.focus();
    entriesDayLabelEl?.scrollIntoView({ block: 'center' });
  }
  await pending;
}

function renderSelectedDayPaging() {
  const log = selectedEntriesLog();
  if (!log) return;
  const paging = document.createElement('div');
  paging.className = 'nutrition-day-paging';
  if (log.loading || log.error) {
    const status = document.createElement('p');
    status.setAttribute('role', 'status');
    status.textContent = log.loading ? 'Loading this day…' : log.error;
    paging.append(status);
  }
  if (!log.loading && (log.error || log.hasMore)) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn-secondary';
    button.textContent = log.error ? 'Retry loading day' : 'Load more entries';
    button.addEventListener('click', () => loadSelectedDayEntries({ append: log.offset > 0 }));
    paging.append(button);
  }
  entriesByDayEl.append(paging);
}

function nutritionReviewDays(rows, period, today, filter = 'needs-review') {
  const byDay = new Map((rows || []).map(row => [row.day, row]));
  return Array.from({ length: macroTrendDays(period) }, (_, offset) => {
    const day = shiftIsoDay(today, -offset);
    const raw = byDay.get(day)?.completeness?.state;
    return { day, state: raw === 'complete' || raw === 'partial' ? raw : 'unknown' };
  }).filter(row => filter === 'all' || (filter === 'complete' ? row.state === 'complete' : row.state !== 'complete'));
}

function showNutritionDayReview() {
  if (document.getElementById('nutrition-day-review')) return;
  const period = state.macroSnapshotPeriod;
  const today = getLocalIsoDay();
  const timezone = getTimezone();
  const account = state.currentUser?.id;
  const days = macroTrendDays(period);
  const dialog = document.createElement('dialog');
  dialog.id = 'nutrition-day-review';
  dialog.className = 'nutrition-day-review';
  dialog.setAttribute('aria-labelledby', 'nutrition-day-review-heading');
  dialog.innerHTML = `
    <div class="nutrition-day-review-heading">
      <h2 id="nutrition-day-review-heading">Review nutrition days</h2>
      <button type="button" class="btn-secondary" data-review-close>Close</button>
    </div>
    <p>Last ${days} days · ${escapeHtml(formatIsoDayLabel(shiftIsoDay(today, 1 - days)))} – ${escapeHtml(formatIsoDayLabel(today))}</p>
    <p class="nutrition-day-review-help">Open a day to review its log. Completeness changes only when you mark it complete or reopen it.</p>
    <div class="quick-source-filter" role="group" aria-label="Nutrition day status">
      <button type="button" data-review-filter="needs-review" aria-pressed="true" class="active">Needs review</button>
      <button type="button" data-review-filter="complete" aria-pressed="false">Complete</button>
      <button type="button" data-review-filter="all" aria-pressed="false">All</button>
    </div>
    <p data-review-status role="status" aria-live="polite"></p>
    <div class="nutrition-day-review-list" data-review-list></div>`;
  document.body.append(dialog);
  let filter = 'needs-review';
  let rows = [];
  let loaded = false;
  let loading = false;
  let error = false;
  const isCurrent = () => dialog.isConnected && account === state.currentUser?.id && timezone === getTimezone();
  const close = () => { dialog.close(); dialog.remove(); trendReviewDaysBtnEl?.focus(); };
  dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
  dialog.querySelector('[data-review-close]').addEventListener('click', close);
  const render = () => {
    const list = dialog.querySelector('[data-review-list]');
    const status = dialog.querySelector('[data-review-status]');
    list.replaceChildren();
    if (loading) { status.textContent = 'Loading days…'; return; }
    if (error) {
      status.textContent = 'Days could not be loaded.';
      const retry = document.createElement('button');
      retry.type = 'button'; retry.textContent = 'Retry'; retry.className = 'btn-secondary';
      retry.addEventListener('click', load);
      list.append(retry); return;
    }
    if (!loaded) return;
    const visible = nutritionReviewDays(rows, period, today, filter);
    status.textContent = visible.length ? `${visible.length} day${visible.length === 1 ? '' : 's'}`
      : filter === 'complete' ? 'No completed days in this period.' : 'Every day in this period is complete.';
    for (const row of visible) {
      const label = row.state === 'complete' ? 'Complete' : row.state === 'partial' ? 'Partial' : 'Unmarked';
      const button = document.createElement('button');
      button.type = 'button'; button.className = 'nutrition-day-review-row';
      button.dataset.reviewDay = row.day;
      button.innerHTML = `<span><strong>${escapeHtml(formatIsoDayLabel(row.day))}</strong><span class="nutrition-day-state">${label}</span></span><span class="nutrition-day-open">Open log <span aria-hidden="true">→</span></span>`;
      button.addEventListener('click', () => {
        if (!isCurrent()) { close(); return; }
        close();
        selectEntriesDay(row.day, { focus: true });
      });
      list.append(button);
    }
  };
  async function load() {
    if (loading) return;
    loading = true; error = false; render();
    try {
      const scope = period === 'annual' ? 'year' : period === 'monthly' ? 'month' : 'week';
      const data = await api(`/api/daily-totals?scope=${scope}&tz=${encodeURIComponent(timezone)}`);
      if (!isCurrent()) return;
      rows = data.dailyTotals || []; loaded = true;
    } catch (_error) {
      if (!isCurrent()) return;
      error = true;
    } finally {
      if (isCurrent()) { loading = false; render(); }
      else if (dialog.isConnected) close();
    }
  }
  dialog.querySelectorAll('[data-review-filter]').forEach(button => button.addEventListener('click', () => {
    filter = button.dataset.reviewFilter;
    dialog.querySelectorAll('[data-review-filter]').forEach(item => {
      const active = item === button;
      item.classList.toggle('active', active);
      item.setAttribute('aria-pressed', String(active));
    });
    render();
  }));
  dialog.showModal();
  load();
}

function updateCompletenessAcrossState(day, completeness) {
  const normalized = normalizeDayCompleteness(completeness, day);
  state.dayCompletenessByDay.set(day, normalized);

  const updateRows = (rows) => (rows || []).map((row) => (
    row?.day === day ? { ...row, completeness: normalized } : row
  ));
  if (state.dashboardData) {
    if (state.dashboardData.currentDayTotals?.day === day) {
      state.dashboardData.currentDayTotals = {
        ...state.dashboardData.currentDayTotals,
        completeness: normalized
      };
    }
    state.dashboardData.previousDays = updateRows(state.dashboardData.previousDays);
  }
  state.macroDailyTotals = updateRows(state.macroDailyTotals);
  const current = state.dashboardData?.currentDayTotals;
  if (current?.day === day && !state.macroDailyTotals.some(row => row.day === day)) {
    state.macroDailyTotals.push(current);
  }
}

function renderSelectedDayCompleteness() {
  if (!entriesCompletenessEl) return;
  const completeness = selectedDayCompleteness();
  entriesCompletenessEl.dataset.state = completeness.state;

  let status = 'Not marked complete';
  let detail = 'Excluded from nutrition coaching and adherence comparisons.';
  let buttonLabel = 'Mark complete';
  if (completeness.state === 'complete') {
    status = 'Day marked complete';
    detail = 'Included in nutrition coaching and adherence comparisons. You can still edit entries.';
    buttonLabel = 'Reopen day';
  } else if (completeness.state === 'partial') {
    status = 'Day open for more entries';
    detail = 'Excluded from nutrition coaching and adherence comparisons until you mark it complete.';
  } else if (completeness.suggestedState === 'complete') {
    status = 'Not marked complete';
    detail = completeness.suggestionReason || 'This day may be ready to mark complete.';
  }

  if (entriesCompletenessStatusEl) entriesCompletenessStatusEl.textContent = status;
  if (entriesCompletenessDetailEl) entriesCompletenessDetailEl.textContent = detail;
  if (entriesCompletenessBtnEl) {
    entriesCompletenessBtnEl.textContent = buttonLabel;
    const log = selectedEntriesLog();
    entriesCompletenessBtnEl.disabled = Boolean(state.dayCompletenessBusy || (log && !log.loaded));
  }
}

async function refreshDayCompleteness(day) {
  const response = await api(
    `/api/day-completeness?day=${encodeURIComponent(day)}&tz=${encodeURIComponent(getTimezone())}`
  );
  updateCompletenessAcrossState(day, response.completeness);
  return response.completeness;
}

async function toggleSelectedDayCompleteness() {
  if (!state.selectedEntriesDay || !entriesCompletenessBtnEl || entriesCompletenessBtnEl.disabled || state.dayCompletenessBusy) return;
  const day = state.selectedEntriesDay;
  const account = state.currentUser?.id;
  const current = selectedDayCompleteness();
  const nextState = current.state === 'complete' ? 'partial' : 'complete';
  state.dayCompletenessBusy = true;
  entriesCompletenessBtnEl.disabled = true;
  try {
    const response = await api(`/api/day-completeness/${encodeURIComponent(day)}`, {
      method: 'PUT',
      body: JSON.stringify({ state: nextState, tz: getTimezone() })
    });
    if (account !== state.currentUser?.id) return;
    updateCompletenessAcrossState(day, response.completeness);
    renderDashboard(state.dashboardData);
    renderAllCoachSlots();
    setActionBanner(
      nextState === 'complete'
        ? 'Day marked complete. Eligible insights now use it.'
        : 'Day reopened. It is excluded from adherence comparisons.',
      'success'
    );
    await Promise.allSettled([
      refreshMacroSnapshotData(),
      refreshWeeklyRecap()
    ]);
  } catch (error) {
    setActionBanner(error.message, 'error');
  } finally {
    state.dayCompletenessBusy = false;
    entriesCompletenessBtnEl.disabled = false;
    renderSelectedDayCompleteness();
  }
}

let actionBannerTimer = null;
let trendPointCoords = [];
let trendInteractionsBound = false;
let trendResizeBound = false;
let trendMacroBound = false;
let editTargetsBound = false;
let pageChartsResizeBound = false;
let pageChartsResizeTimer = null;

function getTrendMacroConfig(macro = state.selectedTrendMacro) {
  const configs = {
    calories: { label: 'Calories', unit: 'cal' },
    protein: { label: 'Protein', unit: 'g' },
    carbs: { label: 'Carbs', unit: 'g' },
    fat: { label: 'Fat', unit: 'g' },
    fiber: { label: 'Fiber', unit: 'g' }
  };
  return configs[macro] || configs.calories;
}

function setActionBanner(message, type = 'success') {
  if (actionBannerTimer) {
    clearTimeout(actionBannerTimer);
    actionBannerTimer = null;
  }

  actionBannerEl.textContent = message;
  actionBannerEl.className = 'action-banner ' + type;
  actionBannerEl.hidden = !message;

  if (message) {
    actionBannerTimer = setTimeout(() => {
      actionBannerEl.hidden = true;
      actionBannerTimer = null;
    }, 3200);
  }
}

function macroUnit(macro) {
  return macro === 'calories' ? 'cal' : 'g';
}

function setMacroTargetHistory(rows) {
  const normalizedRows = Array.isArray(rows) ? rows : [];
  state.macroTargetHistory = normalizedRows;
  state.macroTargetHistoryByDay = new Map(
    normalizedRows
      .filter((row) => row && row.day && row.targets)
      .map((row) => [row.day, row.targets])
  );
}

function targetsForDay(day, fallback = state.dashboardData?.targets || {}) {
  return state.macroTargetHistoryByDay.get(day) || fallback || {};
}

function averageTargetsForRows(rows, fallback = state.dashboardData?.targets || {}) {
  const sourceRows = (rows || []).filter((row) => row && row.day);
  if (!sourceRows.length) {
    return fallback || {};
  }

  const totals = {};
  for (const macro of ['calories', 'protein', 'carbs', 'fat', 'fiber', 'workouts', 'workout_calories', 'sleep_hours']) {
    let sum = 0;
    let count = 0;
    for (const row of sourceRows) {
      const rowTargets = row.targets || targetsForDay(row.day, fallback);
      const value = Number(rowTargets?.[macro] || 0);
      if (Number.isFinite(value)) {
        sum += value;
        count += 1;
      }
    }
    totals[macro] = count > 0 ? sum / count : Number(fallback?.[macro] || 0);
  }
  return totals;
}

function mergeTodayTargets(updates) {
  const day = getLocalIsoDay();
  const current = targetsForDay(day, state.dashboardData?.targets || {});
  const nextTargets = { ...current, ...(updates || {}) };
  setMacroTargetHistory([
    ...state.macroTargetHistory.filter((row) => row?.day !== day),
    { day, targets: nextTargets }
  ]);
}

function getMacroTargetElements() {
  return {
    calories: todayCaloriesTargetEl,
    protein: todayProteinTargetEl,
    carbs: todayCarbsTargetEl,
    fat: todayFatTargetEl
  };
}

function getDayProgressElements() {
  return {
    calories: todayCaloriesProgressEl,
    protein: todayProteinProgressEl,
    carbs: todayCarbsProgressEl,
    fat: todayFatProgressEl
  };
}

function applyMacroProgressCard(macro, currentValue, targetValue) {
  const card = macroProgressCards.find((item) => item.dataset.progressMacro === macro);
  if (!card) {
    return;
  }

  const target = Number(targetValue || 0);
  const current = Number(currentValue || 0);
  const progress = target > 0 ? Math.max(0, Math.min(100, (current / target) * 100)) : 0;

  card.style.setProperty('--macro-progress', `${progress}%`);
}

function renderMacroTargets(dayTotals, targets) {
  const targetMap = targets || {};
  const labelEls = getMacroTargetElements();
  const progressEls = getDayProgressElements();
  for (const macro of ['calories', 'protein', 'carbs', 'fat']) {
    const target = Number(targetMap[macro] || 0);
    const current = Number(dayTotals[macro] || 0);
    const labelEl = labelEls[macro];
    const progressEl = progressEls[macro];
    if (labelEl) {
      if (target > 0) {
        labelEl.textContent = `Target: ${fmtNumber(target)} ${macroUnit(macro)}`;
      } else {
        labelEl.textContent = 'Target: none';
      }
    }
    if (progressEl) {
      if (target > 0) {
        const pct = Math.max(0, Math.min(999, (current / target) * 100));
        progressEl.textContent = `${Math.round(pct)}%`;
      } else {
        progressEl.textContent = '';
      }
    }
    applyMacroProgressCard(macro, current, target);
  }
}

function renderWeeklyTargets(weeklyAverages, targets, hasAverage = true) {
  const targetMap = targets || {};
  const labelEls = {
    calories: avgCaloriesTargetEl,
    protein: avgProteinTargetEl,
    carbs: avgCarbsTargetEl,
    fat: avgFatTargetEl
  };
  const progressEls = {
    calories: avgCaloriesProgressEl,
    protein: avgProteinProgressEl,
    carbs: avgCarbsProgressEl,
    fat: avgFatProgressEl
  };

  for (const macro of ['calories', 'protein', 'carbs', 'fat']) {
    const target = Number(targetMap[macro] || 0);
    const current = Number(weeklyAverages[macro] || 0);
    const labelEl = labelEls[macro];
    const progressEl = progressEls[macro];
    if (labelEl) {
      if (target > 0) {
        labelEl.textContent = `Target: ${fmtNumber(target)} ${macroUnit(macro)}`;
      } else {
        labelEl.textContent = 'Target: none';
      }
    }
    if (progressEl) {
      if (target > 0 && hasAverage) {
        const pct = Math.max(0, Math.min(999, (current / target) * 100));
        progressEl.textContent = `${Math.round(pct)}%`;
      } else {
        progressEl.textContent = '';
      }
    }
    applyMacroProgressCard(macro, current, target);
  }
}

function showEditTargetsModal() {
  let overlay = document.getElementById('entry-modal-overlay');
  if (overlay) overlay.remove();

  const targets = state.dashboardData?.targets || {};
  const macros = ['calories', 'protein', 'carbs', 'fat', 'fiber'];

  overlay = document.createElement('div');
  overlay.id = 'entry-modal-overlay';
  overlay.className = 'combine-modal-overlay';
  overlay.innerHTML = `
    <div class="combine-modal entry-modal">
      <h3>Edit Macro Targets</h3>
      ${macros.map((m) => {
        const val = Number(targets[m] || 0);
        return `<label for="target-modal-${m}">${m.charAt(0).toUpperCase() + m.slice(1)} (${macroUnit(m)})</label>
      <input id="target-modal-${m}" type="number" step="1" min="0" value="${escapeAttr(val > 0 ? val : '')}" placeholder="No target" />`;
      }).join('\n      ')}
      <div class="combine-modal-actions">
        <button type="button" class="btn-danger table-action-btn" id="target-modal-clear-btn">Clear Targets</button>
        <span style="flex:1"></span>
        <button type="button" class="btn-muted table-action-btn" id="target-modal-cancel-btn">Cancel</button>
        <button type="button" class="btn-success table-action-btn" id="target-modal-save-btn">Save</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);
  document.getElementById('target-modal-calories').focus();

  overlay.addEventListener('click', (e) => { if (e.target === overlay && !overlay.dataset.copying) overlay.remove(); });
  document.getElementById('target-modal-cancel-btn').addEventListener('click', () => overlay.remove());
  const clearTargetsButton = document.getElementById('target-modal-clear-btn');
  clearTargetsButton.disabled = !macros.some((macro) => Number(targets[macro] || 0) > 0);

  clearTargetsButton.addEventListener('click', async () => {
    const updates = Object.fromEntries(macros.map((macro) => [macro, 0]));
    overlay.remove();
    try {
      for (const macro of macros) {
        await api(`/api/macro-targets/${macro}`, {
          method: 'PUT',
          body: JSON.stringify({ target: 0, effectiveDate: getLocalIsoDay(), tz: getTimezone() })
        });
      }
      if (state.dashboardData) {
        state.dashboardData.targets = state.dashboardData.targets || {};
        Object.assign(state.dashboardData.targets, updates);
        mergeTodayTargets(updates);
        renderDashboard(state.dashboardData);
      }
      setActionBanner('Macro targets cleared.', 'success');
    } catch (error) {
      setActionBanner(error.message, 'error');
    }
  });

  document.getElementById('target-modal-save-btn').addEventListener('click', async () => {
    const updates = {};
    for (const m of macros) {
      const raw = document.getElementById(`target-modal-${m}`).value.trim();
      const val = raw ? Number(raw) : 0;
      if (raw && (!Number.isFinite(val) || val < 0)) {
        setActionBanner(`${m} target must be a number >= 0.`, 'error');
        return;
      }
      updates[m] = val;
    }
    overlay.remove();
    try {
      for (const m of macros) {
        await api(`/api/macro-targets/${m}`, {
          method: 'PUT',
          body: JSON.stringify({ target: updates[m], effectiveDate: getLocalIsoDay(), tz: getTimezone() })
        });
      }
      if (state.dashboardData) {
        state.dashboardData.targets = state.dashboardData.targets || {};
        Object.assign(state.dashboardData.targets, updates);
        mergeTodayTargets(updates);
        renderDashboard(state.dashboardData);
      }
      setActionBanner('Macro targets updated.', 'success');
    } catch (error) {
      setActionBanner(error.message, 'error');
    }
  });

  overlay.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); document.getElementById('target-modal-save-btn').click(); }
    if (e.key === 'Escape') overlay.remove();
  });
}

function bindEditTargetsLink() {
  if (editTargetsBound) return;
  if (editTargetsLinkEl) {
    editTargetsLinkEl.addEventListener('click', (e) => {
      e.preventDefault();
      showEditTargetsModal();
    });
  }
  editTargetsBound = true;
}

function showWorkoutTargetModal() {
  let overlay = document.getElementById('entry-modal-overlay');
  if (overlay) overlay.remove();

  const wTarget = Number(state.dashboardData?.targets?.workouts);
  const currentWorkouts = Number.isFinite(wTarget) && wTarget > 0 ? wTarget : '';
  const cTarget = Number(state.dashboardData?.targets?.workout_calories);
  const currentCals = Number.isFinite(cTarget) && cTarget > 0 ? cTarget : '';

  overlay = document.createElement('div');
  overlay.id = 'entry-modal-overlay';
  overlay.className = 'combine-modal-overlay';
  overlay.innerHTML = `
    <div class="combine-modal entry-modal">
      <h3>Edit Workout Targets</h3>
      <label for="wkt-modal-target">Workouts per week</label>
      <input id="wkt-modal-target" type="number" min="0" max="14" step="1" value="${escapeAttr(currentWorkouts)}" placeholder="No target" />
      <label for="wkt-modal-cal-target">Active calories burned per week</label>
      <input id="wkt-modal-cal-target" type="number" min="0" step="50" value="${escapeAttr(currentCals)}" placeholder="No target" />
      <div class="combine-modal-actions">
        <button type="button" class="btn-muted table-action-btn" id="wkt-modal-cancel-btn">Cancel</button>
        <button type="button" class="btn-success table-action-btn" id="wkt-modal-save-btn">Save</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);
  document.getElementById('wkt-modal-target').focus();

  overlay.addEventListener('click', (e) => { if (e.target === overlay && !overlay.dataset.copying) overlay.remove(); });
  document.getElementById('wkt-modal-cancel-btn').addEventListener('click', () => overlay.remove());

  document.getElementById('wkt-modal-save-btn').addEventListener('click', async () => {
    const rawWorkouts = document.getElementById('wkt-modal-target').value.trim();
    const rawCals = document.getElementById('wkt-modal-cal-target').value.trim();
    const nextWorkouts = rawWorkouts ? Number(rawWorkouts) : 0;
    const nextCals = rawCals ? Number(rawCals) : 0;
    if (rawWorkouts && (!Number.isFinite(nextWorkouts) || nextWorkouts < 0)) {
      setActionBanner('Workouts target must be a number >= 0.', 'error');
      return;
    }
    if (rawCals && (!Number.isFinite(nextCals) || nextCals < 0)) {
      setActionBanner('Calories target must be a number >= 0.', 'error');
      return;
    }
    const roundedWorkouts = Math.max(0, Math.min(14, Math.round(nextWorkouts)));
    const roundedCals = Math.max(0, Math.round(nextCals));
    overlay.remove();
    try {
      await Promise.all([
        api('/api/macro-targets/workouts', {
          method: 'PUT',
          body: JSON.stringify({ target: roundedWorkouts, effectiveDate: getLocalIsoDay(), tz: getTimezone() })
        }),
        api('/api/macro-targets/workout_calories', {
          method: 'PUT',
          body: JSON.stringify({ target: roundedCals, effectiveDate: getLocalIsoDay(), tz: getTimezone() })
        })
      ]);
      if (state.dashboardData) {
        state.dashboardData.targets = state.dashboardData.targets || {};
        state.dashboardData.targets.workouts = roundedWorkouts;
        state.dashboardData.targets.workout_calories = roundedCals;
        mergeTodayTargets({ workouts: roundedWorkouts, workout_calories: roundedCals });
      }
      renderWorkoutCalChart();
      setActionBanner('Workout targets updated.', 'success');
    } catch (error) {
      setActionBanner(error.message, 'error');
    }
  });

  overlay.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); document.getElementById('wkt-modal-save-btn').click(); }
    if (e.key === 'Escape') overlay.remove();
  });
}

function setSleepTargetFromTargets(targets) {
  const targetHours = Number(targets?.sleep_hours);
  if (Number.isFinite(targetHours) && targetHours >= 0) {
    state.sleepTargetHours = targetHours;
  }
}

function getSleepTargetHours() {
  const targetHours = Number(state.sleepTargetHours);
  return Number.isFinite(targetHours) && targetHours >= 0 ? targetHours : 8;
}

function renderSleepTargetLegend() {
  const targetHours = getSleepTargetHours();
  setText(
    sleepTargetValueEl,
    targetHours > 0 ? `${fmtNumber(targetHours)} hr${targetHours === 1 ? '' : 's'}` : 'No target'
  );
}

function showSleepTargetModal() {
  let overlay = document.getElementById('entry-modal-overlay');
  if (overlay) overlay.remove();

  const currentTarget = getSleepTargetHours();
  const currentTargetValue = currentTarget > 0 ? fmtNumber(currentTarget) : '';
  overlay = document.createElement('div');
  overlay.id = 'entry-modal-overlay';
  overlay.className = 'combine-modal-overlay';
  overlay.innerHTML = `
    <div class="combine-modal entry-modal">
      <h3>Edit Sleep Target</h3>
      <label for="sleep-target-modal-hours">Target hours per night</label>
      <input id="sleep-target-modal-hours" type="number" min="0.25" max="24" step="0.25" value="${escapeAttr(currentTargetValue)}" placeholder="No target" />
      <div class="combine-modal-actions">
        <button type="button" class="btn-danger table-action-btn" id="sleep-target-modal-clear-btn">Clear Target</button>
        <span style="flex:1"></span>
        <button type="button" class="btn-muted table-action-btn" id="sleep-target-modal-cancel-btn">Cancel</button>
        <button type="button" class="btn-success table-action-btn" id="sleep-target-modal-save-btn">Save</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);
  const actions = createLogEditActions(overlay);
  const input = document.getElementById('sleep-target-modal-hours');
  input.focus();
  input.select();

  overlay.addEventListener('click', (e) => { if (e.target === overlay) actions.close(); });
  document.getElementById('sleep-target-modal-cancel-btn').addEventListener('click', () => actions.close());
  const clearSleepTargetButton = document.getElementById('sleep-target-modal-clear-btn');
  clearSleepTargetButton.disabled = currentTarget <= 0;

  const updateTarget = (target, message) => actions.run(async () => {
    await api('/api/macro-targets/sleep_hours', {
      method: 'PUT',
      body: JSON.stringify({ target, effectiveDate: getLocalIsoDay(), tz: getTimezone() })
    });
    state.sleepTargetHours = target;
    state.dashboardData = state.dashboardData || {};
    state.dashboardData.targets = state.dashboardData.targets || {};
    state.dashboardData.targets.sleep_hours = target;
    mergeTodayTargets({ sleep_hours: target });
  }, message, () => {
    renderSleepChart();
    renderCoachForPage('sleep');
  });

  clearSleepTargetButton.addEventListener('click', () => updateTarget(0, 'Sleep target cleared.'));

  document.getElementById('sleep-target-modal-save-btn').addEventListener('click', () => {
    const raw = input.value.trim();
    const targetHours = Number(raw);
    if (!raw || !Number.isFinite(targetHours) || targetHours < 0.25 || targetHours > 24) {
      const errorMessage = overlay.querySelector('[role="alert"]');
      errorMessage.textContent = 'Sleep target must be between 0.25 and 24 hours.';
      errorMessage.hidden = false;
      return;
    }
    const roundedTarget = Math.round(targetHours * 4) / 4;
    return updateTarget(roundedTarget, 'Sleep target updated.');
  });

  overlay.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); document.getElementById('sleep-target-modal-save-btn').click(); }
    if (e.key === 'Escape') actions.close();
  });
}


function hideTrendTooltip() {
  if (!trendTooltipEl) {
    return;
  }
  trendTooltipEl.hidden = true;
}

function showTrendTooltipFromClient(clientX, clientY, persist = false) {
  if (!trendCanvasEl || !trendTooltipEl || !trendPointCoords.length) {
    return;
  }

  const rect = trendCanvasEl.getBoundingClientRect();
  if (!rect.width || !rect.height) {
    return;
  }

  const scaleX = trendCanvasEl.width / rect.width;
  const scaleY = trendCanvasEl.height / rect.height;
  const x = (clientX - rect.left) * scaleX;
  const y = (clientY - rect.top) * scaleY;

  let nearest = null;
  let minDist = Number.POSITIVE_INFINITY;
  for (const point of trendPointCoords) {
    const dx = point.x - x;
    const dy = point.y - y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist < minDist) {
      minDist = dist;
      nearest = point;
    }
  }

  const threshold = persist ? 42 : 40;
  if (!nearest || minDist > threshold) {
    hideTrendTooltip();
    return;
  }

  const trendMacro = getTrendMacroConfig();
  const pointLabel = nearest.label || formatIsoDayLabel(nearest.day);
  trendTooltipEl.textContent = `${pointLabel}: ${fmtNumber(nearest.value)} ${trendMacro.unit}`;
  trendTooltipEl.hidden = false;

  const wrap = trendCanvasEl.parentElement;
  if (!wrap) {
    return;
  }

  const wrapRect = wrap.getBoundingClientRect();
  const canvasOffsetX = rect.left - wrapRect.left;
  const canvasOffsetY = rect.top - wrapRect.top;
  const cssX = nearest.x / scaleX;
  const cssY = nearest.y / scaleY;

  const tipW = trendTooltipEl.offsetWidth || 0;
  const tipH = trendTooltipEl.offsetHeight || 0;
  const minLeft = tipW / 2 + 8;
  const maxLeft = wrap.clientWidth - tipW / 2 - 8;

  const left = Math.min(Math.max(canvasOffsetX + cssX, minLeft), maxLeft);
  const top = Math.max(canvasOffsetY + cssY, tipH + 10);

  trendTooltipEl.style.left = `${left}px`;
  trendTooltipEl.style.top = `${top}px`;
}

function bindTrendInteractions() {
  if (!trendCanvasEl || trendInteractionsBound) {
    return;
  }

  trendCanvasEl.addEventListener('mousemove', (event) => {
    showTrendTooltipFromClient(event.clientX, event.clientY);
  });

  trendCanvasEl.addEventListener('mouseleave', () => {
    hideTrendTooltip();
  });

  trendCanvasEl.addEventListener('click', (event) => {
    showTrendTooltipFromClient(event.clientX, event.clientY, true);
  });

  trendCanvasEl.addEventListener('touchstart', (event) => {
    const touch = event.touches && event.touches[0];
    if (!touch) {
      return;
    }
    showTrendTooltipFromClient(touch.clientX, touch.clientY, true);
    event.preventDefault();
  }, { passive: false });

  trendInteractionsBound = true;
}

function inferImageMimeType(file) {
  const rawType = String(file?.type || '').toLowerCase();
  if (rawType.startsWith('image/')) {
    return rawType;
  }

  const name = String(file?.name || '').toLowerCase();
  if (name.endsWith('.heic')) return 'image/heic';
  if (name.endsWith('.heif')) return 'image/heif';
  if (name.endsWith('.jpg') || name.endsWith('.jpeg')) return 'image/jpeg';
  if (name.endsWith('.png')) return 'image/png';
  if (name.endsWith('.webp')) return 'image/webp';
  if (name.endsWith('.gif')) return 'image/gif';
  return '';
}

function bytesToBase64(bytes) {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

async function readFileAsDataUrl(file) {
  try {
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    const mimeType = inferImageMimeType(file);
    if (!mimeType) {
      throw new Error('Unsupported image type. Use JPEG, PNG, WEBP, GIF, or HEIC.');
    }
    return `data:${mimeType};base64,${bytesToBase64(bytes)}`;
  } catch (_error) {
    throw new Error('Unable to read selected image.');
  }
}

function isHeicLikeFile(file) {
  const mimeType = String(file?.type || '').toLowerCase();
  if (mimeType === 'image/heic' || mimeType === 'image/heif' || mimeType === 'image/heic-sequence' || mimeType === 'image/heif-sequence') {
    return true;
  }
  const name = String(file?.name || '').toLowerCase();
  return name.endsWith('.heic') || name.endsWith('.heif');
}

async function handleMealImageSelect(event, sourceLabel) {
  const files = Array.from(event.target?.files || []);
  if (!files.length) {
    return;
  }

  state.mealImageLoading = true;
  setActionBanner(files.length > 1 ? 'Processing selected photos...' : 'Processing selected photo...', 'info');
  try {
    const addedNames = [];
    let heicSelected = false;
    let skippedForLimit = 0;

    for (const file of files) {
      if (state.mealImageAttachments.length >= MAX_MEAL_PARSE_IMAGES) {
        skippedForLimit += 1;
        continue;
      }

      const dataUrl = await readFileAsDataUrl(file);
      const name = file.name || sourceLabel + ' image';
      state.mealImageAttachments.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        dataUrl,
        name
      });
      addedNames.push(name);
      heicSelected = heicSelected || isHeicLikeFile(file);
    }

    renderMealImagePreview();
    if (addedNames.length) {
      const countLabel = addedNames.length === 1 ? '1 image' : `${addedNames.length} images`;
      const selectedMessage = heicSelected
        ? `${countLabel} attached. HEIC/HEIF images will be converted on the server.`
        : `${countLabel} attached.`;
      setActionBanner(selectedMessage + ' You can add an optional description.', 'info');
    }
    if (skippedForLimit > 0) {
      setActionBanner(`A meal parse can include at most ${MAX_MEAL_PARSE_IMAGES} photos or screenshots.`, addedNames.length ? 'info' : 'error');
    }
  } catch (error) {
    setActionBanner(error.message, 'error');
  } finally {
    state.mealImageLoading = false;
    if (event.target) {
      event.target.value = '';
    }
  }
}

function applyMealInputMode() {
  if (!mealTextEl) {
    return;
  }
  mealTextEl.disabled = false;
  mealTextEl.placeholder = state.mealImageAttachments.length
    ? 'Optional: add a description, or parse from photo only.'
    : defaultMealTextPlaceholder;
}

function renderMealImagePreview() {
  const hasImage = state.mealImageAttachments.length > 0;
  if (mealPhotoPreviewWrapEl) {
    mealPhotoPreviewWrapEl.hidden = !hasImage;
    mealPhotoPreviewWrapEl.innerHTML = '';
  }

  if (hasImage && mealPhotoPreviewWrapEl) {
    state.mealImageAttachments.forEach((attachment, index) => {
      const item = document.createElement('div');
      item.className = 'meal-photo-preview-item';

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'meal-photo-remove';
      removeBtn.setAttribute('aria-label', `Remove attached photo ${index + 1}`);
      removeBtn.dataset.removeMealImageId = attachment.id;
      removeBtn.textContent = '×';

      const image = document.createElement('img');
      image.alt = attachment.name ? `Attached meal photo preview: ${attachment.name}` : `Attached meal photo preview ${index + 1}`;
      try {
        image.src = attachment.dataUrl;
      } catch (_error) {
        image.removeAttribute('src');
      }

      item.appendChild(removeBtn);
      item.appendChild(image);
      mealPhotoPreviewWrapEl.appendChild(item);
    });
  }
  applyMealInputMode();
}

function removeMealImageAttachment(id) {
  state.mealImageAttachments = state.mealImageAttachments.filter((attachment) => attachment.id !== id);
  renderMealImagePreview();
}

function clearMealImageSelection() {
  state.mealImageAttachments = [];
  state.mealImageLoading = false;
  if (mealPhotoInputEl) {
    mealPhotoInputEl.value = '';
  }
  if (mealCameraInputEl) {
    mealCameraInputEl.value = '';
  }
  renderMealImagePreview();
}

function scaleParsedMealItemsToConsumedTotals(parsedMeal) {
  const items = Array.isArray(parsedMeal?.items) ? parsedMeal.items : [];
  const scale = items.length > 1 ? Math.max(Number(parsedMeal.mealQuantity || 1), 0.0001) : 1;
  return items.map((item) => ({
    ...item,
    quantity: Number(item.quantity || 0) * scale,
    calories: Number(item.calories || 0) * scale,
    protein: Number(item.protein || 0) * scale,
    carbs: Number(item.carbs || 0) * scale,
    sourceDetail: item.sourceDetail,
    fiber: scaledFiber(item.fiber, scale),
    fat: Number(item.fat || 0) * scale
  }));
}

function appendBarcodeItemToParsedMeal(result, barcode) {
  const item = result.item;
  const productName = result.productName || item.itemName;
  const existingItems = scaleParsedMealItemsToConsumedTotals(state.parsedMeal);
  const existingSource = state.parsedMeal?.review?.source;
  const nextItems = existingItems.concat([item]);
  const existingName = String(state.parsedMeal?.mealName || '').trim();
  const mealName = existingItems.length
    ? (existingName && existingName !== productName ? existingName : 'Scanned Items')
    : productName;

  state.parsedMeal = {
    mealName,
    mealQuantity: 1,
    mealUnit: nextItems.length > 1 ? 'meal' : 'serving',
    notes: `Loaded ${productName} from barcode ${barcode}.`,
    review: {
      needed: true,
      source: existingItems.length ? (existingSource || 'barcode') : 'barcode'
    },
    items: nextItems
  };
  renderParsedItems(state.parsedMeal);
}

async function lookupBarcode(codeInput) {
  if (state.mealEditorBusy) return;
  const barcode = String(codeInput || '').replace(/\D/g, '');
  if (!/^\d{6,18}$/.test(barcode)) {
    setActionBanner('Enter a 6 to 18 digit barcode.', 'error');
    return;
  }

  setActionBanner('Looking up barcode...', 'info');
  const unlockEditor = lockMealEditor();
  try {
    const result = await api(`/api/barcode/${encodeURIComponent(barcode)}`);
    if (!result.item) {
      throw new Error(result.message || 'Product was found, but nutrition data was incomplete.');
    }

    appendBarcodeItemToParsedMeal(result, barcode);
    setActionBanner(state.parsedMeal.notes, 'success');
  } catch (error) {
    setActionBanner(error.message, 'error');
  } finally {
    unlockEditor();
  }
}


consumedAtEl.value = toDateTimeLocalValue();
renderMealImagePreview();

if (addPhotoBtnEl && mealPhotoInputEl) {
  addPhotoBtnEl.addEventListener('click', () => {
    mealPhotoInputEl.click();
  });

  mealPhotoInputEl.addEventListener('change', (event) => {
    handleMealImageSelect(event, 'Photo');
  });
}

if (useCameraBtnEl && mealCameraInputEl) {
  useCameraBtnEl.addEventListener('click', () => {
    mealCameraInputEl.click();
  });

  mealCameraInputEl.addEventListener('change', (event) => {
    handleMealImageSelect(event, 'Camera');
  });
}

if (barcodeLookupBtnEl) {
  barcodeLookupBtnEl.addEventListener('click', () => {
    const code = window.prompt('Barcode');
    if (code) {
      lookupBarcode(code);
    }
  });
}

if (mealPhotoPreviewWrapEl) {
  mealPhotoPreviewWrapEl.addEventListener('click', (event) => {
    const removeBtn = event.target?.closest?.('[data-remove-meal-image-id]');
    if (!removeBtn) {
      return;
    }
    removeMealImageAttachment(removeBtn.dataset.removeMealImageId);
    setActionBanner('Attached photo removed.', 'info');
  });
}

if (entriesPrevDayBtnEl) {
  entriesPrevDayBtnEl.addEventListener('click', async () => {
    if (!state.selectedEntriesDay || !state.dashboardData) {
      return;
    }

    await selectEntriesDay(shiftIsoDay(state.selectedEntriesDay, -1));
  });
}

if (entriesNextDayBtnEl) {
  entriesNextDayBtnEl.addEventListener('click', async () => {
    if (!state.selectedEntriesDay || !state.dashboardData) {
      return;
    }

    const baseDay = getLocalIsoDay();
    if (state.selectedEntriesDay >= baseDay) {
      return;
    }

    await selectEntriesDay(shiftIsoDay(state.selectedEntriesDay, 1));
  });
}

if (entriesTodayBtnEl) {
  entriesTodayBtnEl.addEventListener('click', async () => {
    if (!state.dashboardData) return;

    await selectEntriesDay(getLocalIsoDay());
  });
}

if (entriesCompletenessBtnEl) {
  entriesCompletenessBtnEl.addEventListener('click', toggleSelectedDayCompleteness);
}

trendReviewDaysBtnEl?.addEventListener('click', showNutritionDayReview);

function setProfileMenuOpen(isOpen) {
  if (!profilePopoverEl || !profileChipEl) {
    return;
  }

  const open = Boolean(isOpen);
  profilePopoverEl.hidden = !open;
  profileChipEl.setAttribute('aria-expanded', String(open));
}

function renderProfile(user) {
  if (!user) {
    profileNameEl.textContent = 'Signed in';
    profileEmailEl.textContent = '';
    profileAvatarEl.removeAttribute('src');
    if (adminPageBtnEl) adminPageBtnEl.hidden = true;
    setProfileMenuOpen(false);
    return;
  }

  profileNameEl.textContent = user.name || 'Google User';
  profileEmailEl.textContent = user.email || '';
  if (adminPageBtnEl) {
    adminPageBtnEl.hidden = !user.isAdmin;
  }
  if (user.picture) {
    try {
      const avatarUrl = new URL(user.picture);
      if (avatarUrl.protocol === 'https:') {
        profileAvatarEl.src = avatarUrl.href;
      } else {
        profileAvatarEl.removeAttribute('src');
      }
    } catch (_error) {
      profileAvatarEl.removeAttribute('src');
    }
  } else {
    profileAvatarEl.removeAttribute('src');
  }
}

function syncFeatureVisibility() {
  const sexualActivityEnabled = Boolean(state.features?.sexualActivity);
  const sexualActivityVisible = sexualActivityEnabled && state.sexualActivityPageVisible !== false;
  for (const el of sexualActivityFeatureEls) {
    el.hidden = !sexualActivityVisible;
  }
  if (!sexualActivityVisible && state.selectedHealthPage === 'sexual-activity') {
    renderHealthPage('sleep');
  }
  if (!sexualActivityVisible) {
    state.healthEntries = [];
    state.healthOccurrenceRows = [];
    state.healthDaysCounted = 0;
    resetLogPaging('health');
    if (healthLogListEl) {
      healthLogListEl.innerHTML = '';
    }
    if (healthOccurrenceStatEl) {
      healthOccurrenceStatEl.textContent = '—';
    }
    const ctx = healthCanvasEl?.getContext('2d');
    if (ctx && healthCanvasEl) {
      ctx.clearRect(0, 0, healthCanvasEl.width, healthCanvasEl.height);
    }
  }
}

function readSexualActivityPageVisible() {
  try {
    return localStorage.getItem(WEB_SEXUAL_ACTIVITY_PAGE_VISIBLE_KEY) !== 'false';
  } catch (_error) {
    return true;
  }
}

function writeSexualActivityPageVisible(visible) {
  state.sexualActivityPageVisible = Boolean(visible);
  try {
    localStorage.setItem(WEB_SEXUAL_ACTIVITY_PAGE_VISIBLE_KEY, visible ? 'true' : 'false');
  } catch (_error) {
    // Local preference storage is best-effort; keep the in-session value.
  }
}

function canViewCoachSourceDetails() {
  return state.currentUser?.isAdmin === true;
}

function formatMacros(item) {
  return `${fmtNumber(item.calories)} cal | ${fmtNumber(item.protein)}g protein | ${fmtNumber(item.carbs)}g carbs | ${fmtNumber(item.fat)}g fat | ${fiberText(item.fiber)}${String(item.sourceDetail || '').includes('fiber_estimate:') ? ' (estimated)' : ''}`;
}

function isCompactMobileView() {
  return window.matchMedia('(max-width: 760px)').matches;
}

// "Last used today", "Last used Dec 20", "Last used Dec 20, 2025". Without a date,
// a saved item that was never logged reads "Never used" and anything else reads ''.
function formatLastUsed(lastUsedAt, neverUsed, now = new Date()) {
  const date = lastUsedAt ? new Date(lastUsedAt) : null;
  if (!date || Number.isNaN(date.getTime())) {
    return neverUsed ? 'Never used' : '';
  }
  const startOfDay = (value) => new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
  const daysAgo = Math.round((startOfDay(now) - startOfDay(date)) / 86400000);
  if (daysAgo === 0) return 'Last used today';
  if (daysAgo === 1) return 'Last used yesterday';
  const options = { month: 'short', day: 'numeric' };
  if (date.getFullYear() !== now.getFullYear()) options.year = 'numeric';
  return `Last used ${date.toLocaleDateString([], options)}`;
}

function formatSavedItemOption(item, isSaved = false) {
  const components = savedItemComponents(item);
  const itemType = components.length ? ` · ${components.length} items` : '';
  const amount = `${fmtNumber(item.quantity)} ${item.unit || 'serving'}`;
  if (!isCompactMobileView()) {
    const lastUsed = formatLastUsed(item.lastUsedAt, isSaved && !Number(item.usageCount));
    return `${item.name}${itemType} · ${amount} (${formatMacros(item)})${lastUsed ? ` · ${lastUsed}` : ''}`;
  }

  const maxName = 22;
  const name = String(item.name || 'Item');
  const compactName = name.length > maxName ? `${name.slice(0, maxName - 1)}…` : name;
  return `${compactName}${components.length ? `/${components.length}i` : ''} · ${amount} (${fmtNumber(item.calories)}cal/${fmtNumber(item.protein)}P/${fmtNumber(item.carbs)}C/${fmtNumber(item.fat)}F)`;
}

function syncHistoryQuickItems() {
  state.historyQuickItems = buildHistoryQuickItems(state.dashboardData?.entries || [], state.savedItems);
}

let quickEntriesRequestId = 0;

async function loadQuickEntries({ force = false } = {}) {
  if (state.quickEntriesLoading && !force) {
    return;
  }
  if (state.quickEntriesLoaded && !force) {
    syncHistoryQuickItems();
    renderSavedItems();
    return;
  }

  const requestId = quickEntriesRequestId + 1;
  quickEntriesRequestId = requestId;
  state.quickEntriesLoading = true;
  state.quickEntriesError = '';
  renderSavedItems();

  try {
    const saved = await api('/api/saved-items');
    if (requestId !== quickEntriesRequestId) {
      return;
    }
    state.savedItems = Array.isArray(saved) ? saved : [];
    state.quickEntriesLoaded = true;
    syncHistoryQuickItems();
  } catch (error) {
    if (requestId !== quickEntriesRequestId) {
      return;
    }
    state.quickEntriesError = error.message || 'Could not load quick entries.';
  } finally {
    if (requestId === quickEntriesRequestId) {
      state.quickEntriesLoading = false;
      renderSavedItems();
      renderTodayFits();
    }
  }
}

async function refreshProfile() {
  const me = await api('/api/me');
  state.currentUser = me.user || null;
  state.features = {
    sexualActivity: Boolean(me.user?.features?.sexualActivity)
  };
  syncFeatureVisibility();
  renderProfile(state.currentUser);
  renderAllCoachSlots();
}

async function refreshAppVersion() {
  try {
    state.appVersion = await api('/api/version');
  } catch (_error) {
    state.appVersion = null;
  }
}

const diagnosticRecentKeys = new Map();

function sendClientDiagnostic(category, details = {}) {
  if (state.currentUser?.optionalDiagnosticsEnabled === false) {
    return;
  }
  const key = `${category}:${String(details.routeTemplate || details.script || details.errorType || '').slice(0, 160)}:${details.status || ''}`;
  const now = Date.now();
  const lastSentAt = diagnosticRecentKeys.get(key) || 0;
  if (now - lastSentAt < 60_000) {
    return;
  }
  diagnosticRecentKeys.set(key, now);
  const payload = {
    level: 'error',
    category,
    details,
    appPlatform: 'web',
    appVersion: state.appVersion?.appBuild || 'web'
  };
  fetch('/api/diagnostics/client', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    keepalive: true
  }).catch(() => {});
}

async function api(path, options = {}) {
  const res = await fetch(path, {
    headers: { 'Content-Type': 'application/json' },
    ...options
  });

  const raw = await res.text();
  let body = {};
  if (raw) {
    try {
      body = JSON.parse(raw);
    } catch (_error) {
      body = {};
    }
  }

  if (!res.ok) {
    const fallback = `Request failed (${res.status})`;
    const requestId = body.requestId || res.headers.get('x-request-id') || '';
    const err = new Error((body.error || fallback) + (requestId ? ` Reference: ${requestId}` : ''));
    err.requestId = requestId;
    if (!String(path).includes('/diagnostics/client')) {
      sendClientDiagnostic('api_error', {
        routeTemplate: String(path).slice(0, 300),
        status: res.status,
        requestId
      });
    }
    throw err;
  }
  return body;
}

function createReplaySafePost() {
  let lastSignature;
  let mutationId;
  return async (path, payload) => {
    const body = JSON.stringify(payload);
    const signature = JSON.stringify([state.currentUser?.id, path, body]);
    if (signature !== lastSignature) {
      mutationId = crypto.randomUUID();
      lastSignature = signature;
    }
    const result = await api(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Client-Mutation-Id': mutationId },
      body
    });
    // A failed response may hide a committed write. Keep its ID for an unchanged
    // retry, but let the next intentional addition create another entry.
    lastSignature = undefined;
    mutationId = undefined;
    return result;
  };
}

const postParsedMeal = createReplaySafePost();
const postQuickAdd = createReplaySafePost();
const postCopiedEntries = createReplaySafePost();

function lockMealEditor() {
  state.mealEditorBusy = true;
  const section = document.getElementById('log-section');
  const controls = Array.from(section.querySelectorAll('input, button, textarea, select'));
  const wasDisabled = controls.map((control) => control.disabled);
  controls.forEach((control) => { control.disabled = true; });
  section.setAttribute('aria-busy', 'true');
  return () => {
    controls.forEach((control, index) => { control.disabled = wasDisabled[index]; });
    state.mealEditorBusy = false;
    section.removeAttribute('aria-busy');
    saveParsedBtnEl.disabled = !state.parsedMeal?.items?.length;
  };
}

async function refreshAfterMealSave(successMessage) {
  setActionBanner(successMessage, 'success');
  try {
    await refreshDashboard();
  } catch (_error) {
    setActionBanner(`${successMessage} The log could not refresh. Refresh the page to see it.`, 'info');
  }
}

window.addEventListener('error', (event) => {
  sendClientDiagnostic('window_error', {
    script: event.filename || '',
    line: event.lineno || 0,
    column: event.colno || 0
  });
});

window.addEventListener('unhandledrejection', (event) => {
  const reason = event.reason;
  sendClientDiagnostic('unhandled_rejection', {
    errorType: String(reason?.name || 'Error')
  });
});

const WEB_COACH_LOCAL_DISMISSALS_KEY = 'dailyMacrosCompassDismissals:v1';

function coachEndOfTodayIso() {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).toISOString();
}

function readLocalCoachDismissals() {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(WEB_COACH_LOCAL_DISMISSALS_KEY) || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch (_error) {
    return [];
  }
}

function writeLocalCoachDismissals(records) {
  try {
    window.localStorage.setItem(WEB_COACH_LOCAL_DISMISSALS_KEY, JSON.stringify(records || []));
  } catch (_error) {
    // Local storage is best-effort; synced backend dismissals remain authoritative.
  }
}

function currentCoachDismissalRecords() {
  const records = [];
  for (const key of state.coachDismissals.pattern) {
    records.push({ type: 'pattern', key, dismissedUntil: null });
  }
  for (const [key, untilMs] of state.coachDismissals.today) {
    if (untilMs > Date.now()) {
      records.push({
        type: 'today',
        key,
        dismissedUntil: untilMs === Number.MAX_SAFE_INTEGER ? null : new Date(untilMs).toISOString()
      });
    }
  }
  return records;
}

function mergeCoachDismissalRecords(records) {
  const now = Date.now();
  for (const record of records || []) {
    if (!record || (record.type !== 'today' && record.type !== 'pattern') || !record.key) {
      continue;
    }
    const dismissedUntil = record.dismissedUntil || null;
    const untilMs = dismissedUntil ? new Date(dismissedUntil).getTime() : null;
    if (untilMs && untilMs <= now) {
      continue;
    }
    if (record.type === 'pattern') {
      state.coachDismissals.pattern.add(record.key);
    } else {
      const existing = state.coachDismissals.today.get(record.key);
      if (!existing || !untilMs || untilMs > existing) {
        state.coachDismissals.today.set(record.key, untilMs || Number.MAX_SAFE_INTEGER);
      }
    }
  }
  writeLocalCoachDismissals(currentCoachDismissalRecords());
}

async function refreshCoachDismissals() {
  if (state.coachDismissalsLoaded) {
    return;
  }
  state.coachDismissals = {
    today: new Map(),
    pattern: new Set()
  };
  const localRecords = readLocalCoachDismissals();
  mergeCoachDismissalRecords(localRecords);
  try {
    const response = await api('/api/coach/dismissals');
    state.coachDismissals = {
      today: new Map(),
      pattern: new Set()
    };
    mergeCoachDismissalRecords([...(response.dismissals || []), ...localRecords]);
  } catch (error) {
    console.warn('Failed to load coach dismissals:', error);
  } finally {
    state.coachDismissalsLoaded = true;
  }
}

function isCoachSuggestionDismissed(suggestion) {
  const rules = window.DailyMacrosCoachRules;
  if (rules?.isSuggestionDismissed) {
    return rules.isSuggestionDismissed(suggestion, state.coachDismissals, new Date());
  }
  if (!suggestion) {
    return true;
  }
  if (state.coachDismissals.pattern.has(suggestion.patternKey)) {
    return true;
  }
  const todayUntil = state.coachDismissals.today.get(suggestion.todayKey);
  return Boolean(todayUntil && todayUntil > Date.now());
}

function coachCategoryControlDefinitions() {
  return [
    { id: 'trends', label: 'Trend coaching', categories: ['trend', 'steering', 'goal_tracking', 'plateau', 'cross_page', 'recovery'] },
    { id: 'reminders', label: 'Logging reminders', categories: ['reminder'] },
    { id: 'habitSuggestions', label: 'Habit quick adds', categories: ['quick_add'] },
    { id: 'congratulations', label: 'Celebrations', categories: ['congratulations', 'maintenance'] },
    { id: 'alcohol', label: 'Alcohol coaching', categories: ['alcohol'] },
    { id: 'cleanup', label: 'Cleanup prompts', categories: ['cleanup'] }
  ];
}

function readDisabledCoachCategories() {
  try {
    const raw = window.localStorage?.getItem(WEB_COACH_DISABLED_CATEGORIES_KEY) || '[]';
    const parsed = JSON.parse(raw);
    return new Set(Array.isArray(parsed) ? parsed : []);
  } catch {
    return new Set();
  }
}

function writeDisabledCoachCategories(disabledCategories) {
  const next = new Set(disabledCategories || []);
  state.disabledCoachCategories = next;
  try {
    window.localStorage?.setItem(WEB_COACH_DISABLED_CATEGORIES_KEY, JSON.stringify([...next].sort()));
  } catch {
    // Local coach controls should still work for the session if storage is unavailable.
  }
}

function isCoachCategoryDisabled(suggestion) {
  if (!suggestion || !state.disabledCoachCategories?.size) {
    return false;
  }
  return coachCategoryControlDefinitions().some((control) => (
    state.disabledCoachCategories.has(control.id) && control.categories.includes(suggestion.category)
  ));
}

function buildCoachContext() {
  return {
    today: getLocalIsoDay(),
    now: new Date(),
    dashboardData: state.dashboardData || {},
    savedItems: state.savedItems || [],
    macroDailyTotals: state.macroDailyTotals || [],
    workoutEntries: (state.workoutEntries || []).filter(entry => entry.source !== 'oura'),
    weightEntries: state.weightEntries || [],
    weightChartEntries: state.weightChartEntries || [],
    weightTargetData: state.weightTargetData || null,
    weightTarget: state.weightTarget || null,
    sleepChartRows: state.sleepCoachRows || state.sleepChartRows || [],
    sleepTargetHours: getSleepTargetHours()
  };
}

function buildCoachCandidates(pageKey) {
  const rules = window.DailyMacrosCoachRules;
  if (!rules?.buildCoachCandidates) {
    return [];
  }
  return rules.buildCoachCandidates(pageKey, buildCoachContext());
}

function renderCoachForPage(pageKey) {
  const slot = coachSlotEls[pageKey];
  if (!slot) {
    return;
  }
  const suggestion = buildCoachCandidates(pageKey)
    .filter((candidate) => candidate.confidence >= 0.85)
    .filter((candidate) => !isCoachCategoryDisabled(candidate))
    .sort((a, b) => b.priority - a.priority)
    .find((candidate) => !isCoachSuggestionDismissed(candidate));

  state.visibleCoachSuggestions[pageKey] = suggestion || null;
  if (!suggestion) {
    slot.hidden = true;
    slot.innerHTML = '';
    return;
  }

  const actionButton = suggestion.action
    ? `<button type="button" class="coach-action-btn" data-coach-action="${escapeAttr(suggestion.action.type)}">${escapeHtml(suggestion.action.label)}</button>`
    : '';
  const sourcePill = canViewCoachSourceDetails()
    ? `<span class="coach-pill">${escapeHtml(coachSourceLabel(suggestion.modelSource))}</span>`
    : '';
  slot.innerHTML = `
    <div class="coach-icon" role="img" aria-label="Coach Tony P. suggestion">✦</div>
    <div class="coach-body">
      <div class="coach-title-row">
        <div>
          <h2 class="coach-title">${escapeHtml(suggestion.title)}</h2>
          <div class="coach-meta">
            <span>Coach Tony P.</span>
            ${sourcePill}
            <span class="coach-pill">High confidence</span>
          </div>
        </div>
      </div>
      <p class="coach-message">${escapeHtml(suggestion.message)}</p>
      <p class="coach-evidence">${escapeHtml(suggestion.evidence.join(' '))}</p>
      <div class="coach-actions">
        ${actionButton}
        <button type="button" class="coach-dismiss-btn" data-coach-why="1">Why?</button>
        <button type="button" class="coach-dismiss-btn" data-coach-dismiss="today">Dismiss today</button>
        <button type="button" class="coach-dismiss-btn" data-coach-dismiss="pattern">Hide pattern</button>
        <button type="button" class="coach-dismiss-btn" data-coach-dismiss="pattern">Not useful</button>
      </div>
    </div>
  `;
  slot.hidden = false;
}

function coachSourceLabel(source) {
  if (source === 'local_rules') {
    return 'Local rules';
  }
  if (source === 'afm_local') {
    return 'Local AI';
  }
  return source ? String(source) : 'Local rules';
}

function renderAllCoachSlots() {
  for (const pageKey of Object.keys(coachSlotEls)) {
    renderCoachForPage(pageKey);
  }
}

function showCoachWhyModal(suggestion) {
  if (!suggestion) {
    return;
  }
  let overlay = document.getElementById('entry-modal-overlay');
  if (overlay) overlay.remove();

  const confidence = Number(suggestion.confidence || 0);
  const evidenceItems = (suggestion.evidence || [])
    .map((item) => `<li>${escapeHtml(item)}</li>`)
    .join('');
  const sourceRow = canViewCoachSourceDetails()
    ? `<p><strong>Source</strong><span>${escapeHtml(coachSourceLabel(suggestion.modelSource))}</span></p>`
    : '';
  overlay = document.createElement('div');
  overlay.id = 'entry-modal-overlay';
  overlay.className = 'combine-modal-overlay';
  overlay.innerHTML = `
    <div class="combine-modal coach-why-modal">
      <h3>Why am I seeing this?</h3>
      <p class="coach-why-reason">${escapeHtml(suggestion.message)}</p>
      <div class="coach-why-grid">
        <p><strong>Confidence</strong><span>${Math.round(confidence * 100)}%</span></p>
        ${sourceRow}
        <p><strong>Surface</strong><span>${escapeHtml(suggestion.page || 'coach')}</span></p>
        <p><strong>Category</strong><span>${escapeHtml(suggestion.category || 'general')}</span></p>
      </div>
      <div class="coach-why-evidence">
        <strong>Evidence</strong>
        <ul>${evidenceItems}</ul>
      </div>
      <div class="coach-why-key">
        <strong>Dismissal pattern</strong>
        <code>${escapeHtml(suggestion.patternKey || '')}</code>
      </div>
      <div class="combine-modal-actions">
        <button type="button" class="btn-muted table-action-btn" id="coach-why-close-btn">Close</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);
  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) overlay.remove();
  });
  document.getElementById('coach-why-close-btn').addEventListener('click', () => overlay.remove());
}

async function refreshPageData(pageKey = state.selectedPage) {
  if (pageKey === 'today') {
    await refreshTodayData();
  } else if (pageKey === 'macros') {
    await refreshDashboard();
  } else if (pageKey === 'workout') {
    await refreshWorkoutData();
  } else if (pageKey === 'health') {
    if (state.selectedHealthPage === 'weight') {
      await refreshWeightData();
    } else if (state.selectedHealthPage === 'sexual-activity') {
      await refreshHealthData();
    } else if (state.selectedHealthPage === 'activity') {
      await refreshActivityData();
    } else {
      await refreshSleepData();
    }
  } else if (pageKey === 'insights') {
    await Promise.all([refreshAnalysisData(), refreshWeeklyRecap()]);
    if (!state.analysisAutoRan && isAnalysisDueWeekly(state.analysisReport)) {
      state.analysisAutoRan = true;
      await generateAnalysis();
    }
  }
}

async function navigateToPage(pageKey, options = {}) {
  renderActivePage(pageKey, {
    healthPage: options.healthPage,
    updateRoute: options.updateRoute !== false
  });
  // Move to the control at once; the page's data can finish refreshing behind it.
  const target = options.focus;
  target?.focus();
  const focused = Boolean(target) && document.activeElement === target;
  if (options.refresh !== false) {
    await refreshPageData(state.selectedPage);
  }
  // It could not take focus earlier (still loading), and nothing else has since.
  if (target && !focused && state.selectedPage === pageKey && document.activeElement === document.body) {
    window.requestAnimationFrame(() => target.focus());
  }
}

async function runCoachAction(actionType) {
  if (actionType === 'focus-meal') {
    await navigateToPage('macros', { focus: mealTextEl });
  } else if (actionType === 'focus-quick-add') {
    await navigateToPage('macros', { focus: quickSelectEl });
  } else if (actionType === 'focus-workout') {
    await navigateToPage('workout', { focus: workoutTextEl });
  } else if (actionType === 'focus-weight') {
    await navigateToPage('health', { healthPage: 'weight', focus: weightValueEl });
  } else if (actionType === 'focus-sleep') {
    await navigateToPage('health', { healthPage: 'sleep', focus: sleepHoursEl });
  }
}

async function dismissVisibleCoachSuggestion(pageKey, dismissalType) {
  const suggestion = state.visibleCoachSuggestions[pageKey];
  if (!suggestion) {
    return;
  }
  const isPattern = dismissalType === 'pattern';
  const record = {
    type: isPattern ? 'pattern' : 'today',
    key: isPattern ? suggestion.patternKey : suggestion.todayKey,
    dismissedUntil: isPattern ? null : coachEndOfTodayIso()
  };
  mergeCoachDismissalRecords([record]);
  renderCoachForPage(pageKey);
  try {
    const response = await api('/api/coach/dismissals', {
      method: 'PUT',
      body: JSON.stringify({ dismissals: [record] })
    });
    state.coachDismissals = {
      today: new Map(),
      pattern: new Set()
    };
    mergeCoachDismissalRecords(response.dismissals || []);
  } catch (error) {
    console.warn('Failed to sync coach dismissal:', error);
  }
}

function bindCoachSlots() {
  for (const [pageKey, slot] of Object.entries(coachSlotEls)) {
    if (!slot) {
      continue;
    }
    slot.addEventListener('click', async (event) => {
      const target = event.target.closest('[data-coach-action], [data-coach-dismiss], [data-coach-why]');
      if (!(target instanceof HTMLElement)) {
        return;
      }
      const actionType = target.dataset.coachAction;
      const dismissalType = target.dataset.coachDismiss;
      if (target.dataset.coachWhy) {
        showCoachWhyModal(state.visibleCoachSuggestions[pageKey]);
        return;
      }
      if (actionType) {
        await runCoachAction(actionType);
        return;
      }
      if (dismissalType) {
        await dismissVisibleCoachSuggestion(pageKey, dismissalType);
      }
    });
  }
}

function getLogPaging(kind) {
  state.logPaging = state.logPaging || {};
  if (!state.logPaging[kind]) {
    state.logPaging[kind] = { offset: 0, hasMore: true, loading: false };
  }
  return state.logPaging[kind];
}

function resetLogPaging(kind) {
  state.logPaging = state.logPaging || {};
  state.logPaging[kind] = { offset: 0, hasMore: true, loading: false };
  return state.logPaging[kind];
}

function appendUniqueById(existingEntries, nextEntries) {
  const existingIds = new Set((existingEntries || []).map((entry) => entry.id));
  return [
    ...(existingEntries || []),
    ...(nextEntries || []).filter((entry) => !existingIds.has(entry.id))
  ];
}

function buildLogPageUrl(path, params, paging) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params || {})) {
    if (value != null && value !== '') {
      query.set(key, value);
    }
  }
  query.set('limit', String(LOG_PAGE_SIZE));
  query.set('offset', String(paging.offset || 0));
  return `${path}?${query.toString()}`;
}

function renderPagedLogList({ kind, listEl, entries, renderCard, emptyText }) {
  if (!listEl) {
    return;
  }

  const paging = getLogPaging(kind);
  const cardsHtml = entries?.length
    ? `<div class="entry-cards">${entries.map((entry) => renderCard(entry)).join('')}</div>`
    : paging.loading
      ? '<p class="entry-page-status" aria-live="polite">Loading...</p>'
      : `<p class="empty-note">${escapeHtml(emptyText)}</p>`;
  const statusHtml = paging.loading && entries?.length
    ? '<p class="entry-page-status" aria-live="polite">Loading...</p>'
    : '';
  const sentinelHtml = paging.hasMore
    ? `<div class="entry-page-sentinel" data-log-page="${escapeAttr(kind)}" aria-hidden="true"></div>`
    : '';

  listEl.innerHTML = `${cardsHtml}${statusHtml}${sentinelHtml}`;
  observeLogPageSentinels();
}

let logPageObserver = null;

function observeLogPageSentinels() {
  if (typeof IntersectionObserver === 'undefined') {
    return;
  }
  if (!logPageObserver) {
    logPageObserver = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) {
          continue;
        }
        const kind = entry.target?.dataset?.logPage;
        if (kind) {
          loadMoreLogEntries(kind);
        }
      }
    }, { rootMargin: '360px 0px' });
  }

  logPageObserver.disconnect();
  for (const sentinel of document.querySelectorAll('.entry-page-sentinel[data-log-page]')) {
    logPageObserver.observe(sentinel);
  }
}

function loadMoreLogEntries(kind) {
  const paging = getLogPaging(kind);
  if (!paging.hasMore || paging.loading) {
    return;
  }

  if (kind === 'weight') {
    refreshWeightData({ reset: false });
  } else if (kind === 'workout') {
    refreshWorkoutData({ reset: false });
  } else if (kind === 'sleep') {
    refreshSleepData({ reset: false });
  } else if (kind === 'health') {
    refreshHealthData({ reset: false });
  }
}

async function exportAccountData() {
  const data = await api('/api/account/export');
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'daily-macros-account-export.json';
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

async function deleteAccount() {
  if (!window.confirm('Delete your account and all app data? This cannot be undone.')) {
    return;
  }
  await api('/api/account', { method: 'DELETE' });
  window.location.href = '/login';
}

async function addStarterQuickAdds() {
  const result = await api('/api/starter-quick-adds', { method: 'POST' });
  await loadQuickEntries({ force: true });
  renderSavedItems();
  return result;
}

async function copyYesterdayEntries() {
  const targetDay = getLocalIsoDay();
  const sourceDay = shiftIsoDay(targetDay, -1);
  const result = await api('/api/entries/copy-day', {
    method: 'POST',
    body: JSON.stringify({
      sourceDay,
      targetDay,
      tz: getTimezone()
    })
  });
  await refreshDashboard();
  return result;
}

function canCopyEntryToToday(entry) {
  return Boolean(entry?.consumedAt) && getLocalIsoDay(entry.consumedAt) < getLocalIsoDay();
}

async function copyEntryOrMealToToday(payload, targetDay = getLocalIsoDay()) {
  if (state.copyEntryBusy) throw new Error('A copy is already in progress.');
  state.copyEntryBusy = true;
  try {
    const body = { targetDay, tz: getTimezone() };
    if (payload?.mealGroup) body.mealGroup = payload.mealGroup;
    else body.entryId = payload?.entryId;
    return await postCopiedEntries('/api/entries/copy-to-today', body);
  } finally { state.copyEntryBusy = false; }
}

function buildCopyEntryToTodayHandler(entry) {
  if (!entry || !canCopyEntryToToday(entry)) return null;
  return async (targetDay = getLocalIsoDay()) => {
    validateCopyDay(entry.consumedAt, targetDay);
    const result = await copyEntryOrMealToToday({ entryId: entry.id }, targetDay);
    await refreshAfterMealSave(result.copiedCount > 0 ? `Copied item to ${targetDay}.` : 'No item copied.');
  };
}

function buildCopyMealToTodayHandler(mealGroup, mealEntry) {
  if (!mealGroup || !mealEntry || !canCopyEntryToToday(mealEntry)) return null;
  return async (targetDay = getLocalIsoDay()) => {
    validateCopyDay(mealEntry.consumedAt, targetDay);
    const result = await copyEntryOrMealToToday({ mealGroup }, targetDay);
    await refreshAfterMealSave(result.copiedCount > 0 ? `Copied meal to ${targetDay}.` : 'No meal copied.');
  };
}

function validateCopyDay(consumedAt, day) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day <= getLocalIsoDay(consumedAt) || day > getLocalIsoDay()) {
    throw new Error('Choose a date after the source day and no later than today.');
  }
}

function copyDateControls(prefix, consumedAt) {
  return `<label for="${prefix}-copy-date">Copy saved entry to</label>
    <input id="${prefix}-copy-date" type="date" required min="${shiftIsoDay(getLocalIsoDay(consumedAt), 1)}" max="${getLocalIsoDay()}" value="${getLocalIsoDay()}" />
    <p class="muted">Copies the saved amounts and original local time. Unsaved edits stay here.</p>
    <p id="${prefix}-copy-error" role="alert"></p>`;
}

function wireCopyDateControls(overlay, prefix, onCopy) {
  let copying = false;
  const copy = async (today) => {
    if (copying) return;
    const date = overlay.querySelector(`#${prefix}-copy-date`);
    if (!today && !date.reportValidity()) return;
    const targetDay = today ? getLocalIsoDay() : date.value;
    copying = true;
    const controls = Array.from(overlay.querySelectorAll('input,button'));
    const disabled = controls.map(control => control.disabled);
    controls.forEach(control => { control.disabled = true; });
    overlay.dataset.copying = 'true';
    try {
      await onCopy(targetDay);
      overlay.remove();
    } catch (error) {
      overlay.querySelector(`#${prefix}-copy-error`).textContent = error.message;
    } finally {
      copying = false;
      delete overlay.dataset.copying;
      controls.forEach((control, index) => { control.disabled = disabled[index]; });
    }
  };
  overlay.querySelector(`#${prefix}-copy-today-btn`).addEventListener('click', () => void copy(true));
  overlay.querySelector(`#${prefix}-copy-date-btn`).addEventListener('click', () => void copy(false));
}

function webIntegrationAccessSources(payload) {
  const candidates = Array.isArray(payload)
    ? payload
    : Array.isArray(payload?.sources)
      ? payload.sources
      : payload?.source && typeof payload.source === 'object'
        ? [payload.source]
        : payload?.id && typeof payload === 'object'
          ? [payload]
          : [];
  return candidates.filter((source) => (
    source
    && typeof source === 'object'
    && String(source.id || '').trim()
  ));
}

function integrationAccessSource(sourceId) {
  const normalizedId = String(sourceId || '').trim().toLowerCase();
  return state.integrationAccessSources.find(
    (source) => String(source?.id || '').trim().toLowerCase() === normalizedId
  ) || null;
}

function storeIntegrationAccessSource(source) {
  if (!source?.id || String(source.id).trim().toLowerCase() === 'healthkit') return;
  const normalizedId = String(source.id).trim().toLowerCase();
  const sourceIndex = state.integrationAccessSources.findIndex(
    (candidate) => String(candidate?.id || '').trim().toLowerCase() === normalizedId
  );
  if (sourceIndex < 0) {
    state.integrationAccessSources = [...state.integrationAccessSources, source];
    return;
  }
  state.integrationAccessSources = state.integrationAccessSources.map(
    (candidate, index) => index === sourceIndex ? source : candidate
  );
}

function isBrowserManagedIntegrationSource(source) {
  return String(source?.id || '').trim().toLowerCase() !== 'healthkit'
    && source?.connected === true
    && source?.available === true;
}

function integrationAccessMatrixDataTypes(sources) {
  const dataTypes = new Map();
  for (const source of Array.isArray(sources) ? sources : []) {
    for (const dataType of Array.isArray(source?.dataTypes) ? source.dataTypes : []) {
      const id = String(dataType?.id || '').trim();
      if (id && !dataTypes.has(id)) {
        dataTypes.set(id, {
          id,
          displayName: dataType.displayName || id
        });
      }
    }
  }
  return [...dataTypes.values()];
}

function integrationAccessMatrixSourceState(source) {
  const sourceId = String(source?.id || '').trim().toLowerCase();
  if (sourceId === 'healthkit') {
    return {
      label: 'Manage on iPhone',
      detail: 'DailyMacros choices and Apple system permission are managed on your iPhone.',
      state: 'device'
    };
  }
  if (source?.available === false) {
    return {
      label: source?.connected === true ? 'Unavailable' : 'Not connected · Unavailable',
      detail: source.unavailableReason || 'This source is not available right now.',
      state: 'unavailable'
    };
  }
  if (source?.connected !== true) {
    return {
      label: 'Not connected',
      detail: 'Connect this source before choosing data access.',
      state: 'disconnected'
    };
  }
  if (source?.configurationRequired === true) {
    return {
      label: 'Choices required',
      detail: 'Review this column, then save your choices. All off is allowed.',
      state: 'required'
    };
  }
  return {
    label: 'Access saved',
    detail: 'Read and write choices are current.',
    state: 'ready'
  };
}

function integrationAccessMatrixDirection(source, dataType, direction) {
  const directionName = direction === 'read' ? 'Read' : 'Write';
  const capability = dataType?.[direction] || {};
  const sourceId = String(source?.id || '').trim().toLowerCase();
  const sourceName = source?.displayName || source?.id || 'integration';
  const dataTypeName = dataType?.displayName || dataType?.id || 'data';
  const enabledKey = direction === 'read' ? 'readEnabled' : 'writeEnabled';
  const enabled = dataType?.selection?.[enabledKey] === true;
  const hasSelection = Boolean(dataType?.selection);

  if (capability.supported !== true) {
    const reason = capability.disabledReason || `${directionName} is not supported.`;
    return `
      <span class="integration-access-matrix-direction is-unsupported" title="${escapeAttr(reason)}">
        <span>${directionName}</span>
        <strong>Not supported</strong>
      </span>
    `;
  }

  if (sourceId === 'healthkit') {
    // Optional types (Activity, Heart) are off until chosen on iPhone.
    const choice = dataType?.selection ? (enabled ? 'On' : 'Off') : (dataType?.optional ? 'Off' : 'Not chosen');
    return `
      <span class="integration-access-matrix-direction is-device-managed">
        <span>${directionName}</span>
        <strong>${choice}</strong>
      </span>
    `;
  }

  if (source?.available === false) {
    return `
      <span class="integration-access-matrix-direction is-unavailable">
        <span>${directionName}</span>
        <strong>Unavailable</strong>
      </span>
    `;
  }

  if (source?.connected !== true) {
    return `
      <span class="integration-access-matrix-direction is-unavailable">
        <span>${directionName}</span>
        <strong>Connect first</strong>
      </span>
    `;
  }

  const relationship = direction === 'read' ? 'from' : 'to';
  const baseLabel = `${directionName} ${dataTypeName} ${relationship} ${sourceName}`;
  return `
    <label class="integration-access-matrix-toggle${hasSelection ? '' : ' is-not-chosen'}">
      <span class="integration-access-matrix-toggle-copy">
        <span>${directionName}</span>
        <small data-integration-matrix-control-state>${hasSelection ? (enabled ? 'On' : 'Off') : 'Not chosen'}</small>
      </span>
      <input
        type="checkbox"
        data-integration-matrix-source="${escapeAttr(source.id)}"
        data-integration-matrix-data-type="${escapeAttr(dataType.id)}"
        data-integration-matrix-direction="${direction}"
        data-integration-matrix-initial-enabled="${enabled ? 'true' : 'false'}"
        data-integration-matrix-initial-choice-state="${hasSelection ? 'chosen' : 'not-chosen'}"
        data-integration-matrix-choice-state="${hasSelection ? 'chosen' : 'not-chosen'}"
        data-integration-matrix-base-label="${escapeAttr(baseLabel)}"
        aria-label="${escapeAttr(`${baseLabel}, ${hasSelection ? (enabled ? 'on' : 'off') : 'not chosen'}`)}"
        ${enabled ? 'checked' : ''}
      />
    </label>
  `;
}

function integrationAccessMatrixCell(source, matrixDataType) {
  const dataType = (Array.isArray(source?.dataTypes) ? source.dataTypes : []).find(
    (candidate) => String(candidate?.id || '').trim() === matrixDataType.id
  );
  if (!dataType) {
    return '<span class="integration-access-matrix-not-available">Not available</span>';
  }
  return `
    <div class="integration-access-matrix-directions"${dataType.detail ? ` title="${escapeAttr(dataType.detail)}"` : ''}>
      ${integrationAccessMatrixDirection(source, dataType, 'read')}
      ${integrationAccessMatrixDirection(source, dataType, 'write')}
    </div>
  `;
}

function integrationAccessMatrixSelections(container, source) {
  const inputs = Array.from(container.querySelectorAll('[data-integration-matrix-source]')).filter(
    (input) => input.dataset.integrationMatrixSource === String(source?.id || '')
  );
  return (Array.isArray(source?.dataTypes) ? source.dataTypes : []).map((dataType) => {
    const inputFor = (direction) => inputs.find((input) => (
      input.dataset.integrationMatrixDataType === String(dataType.id || '')
      && input.dataset.integrationMatrixDirection === direction
    ));
    return {
      id: dataType.id,
      readEnabled: inputFor('read')?.checked === true,
      writeEnabled: inputFor('write')?.checked === true
    };
  });
}

function renderAccountIntegrationAccessControls(overlay) {
  const list = overlay?.querySelector('#account-integration-access-list');
  if (!list) return;
  const sources = state.integrationAccessSources;
  const matrixDataTypes = integrationAccessMatrixDataTypes(sources);
  if (!sources.length || !matrixDataTypes.length) {
    list.innerHTML = '<p class="account-integration-access-empty">Integration data access is not available right now.</p>';
    return;
  }

  const matrixHeadingId = 'integration-access-matrix-heading';
  const matrixStatusId = 'integration-access-matrix-status';
  list.innerHTML = `
    <p class="integration-access-matrix-intro" id="${matrixHeadingId}">
      Compare every source at once. Read imports data into DailyMacros; Write adds new DailyMacros records to that source.
    </p>
    <div
      class="integration-access-matrix-scroll"
      role="region"
      aria-labelledby="${matrixHeadingId}"
      tabindex="0"
    >
      <table class="integration-access-matrix">
        <caption>Integration data access by data type and source</caption>
        <thead>
          <tr>
            <th scope="col" class="integration-access-matrix-data-type-heading">Data type</th>
            ${sources.map((source) => {
              const sourceState = integrationAccessMatrixSourceState(source);
              const hasEnabledChoice = (Array.isArray(source.dataTypes) ? source.dataTypes : []).some((dataType) => (
                dataType?.selection?.readEnabled === true || dataType?.selection?.writeEnabled === true
              ));
              const reviewActionLabel = hasEnabledChoice ? 'Use shown choices' : 'Keep all Off';
              const sourceName = source.displayName || source.id || 'Integration';
              return `
                <th
                  scope="col"
                  data-integration-matrix-column="${escapeAttr(source.id)}"
                  data-integration-matrix-configuration-required="${source.configurationRequired === true ? 'true' : 'false'}"
                >
                  <span class="integration-access-matrix-source-name">${escapeHtml(sourceName)}</span>
                  <span class="integration-access-matrix-source-state" data-state="${escapeAttr(sourceState.state)}">${escapeHtml(sourceState.label)}</span>
                  <small class="integration-access-matrix-source-detail">${escapeHtml(sourceState.detail)}</small>
                  ${isBrowserManagedIntegrationSource(source) && source.configurationRequired === true ? `
                    <button
                      type="button"
                      class="integration-access-matrix-review-button"
                      data-integration-matrix-review-source="${escapeAttr(source.id)}"
                      aria-pressed="false"
                      aria-label="${escapeAttr(`${reviewActionLabel} for ${sourceName}`)}"
                    >${reviewActionLabel}</button>
                  ` : ''}
                </th>
              `;
            }).join('')}
          </tr>
        </thead>
        <tbody>
          ${matrixDataTypes.map((dataType) => `
            <tr>
              <th scope="row">${escapeHtml(dataType.displayName)}</th>
              ${sources.map((source) => `
                <td data-integration-matrix-column="${escapeAttr(source.id)}">
                  ${integrationAccessMatrixCell(source, dataType)}
                </td>
              `).join('')}
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
    <div class="integration-access-matrix-footer">
      <p id="${matrixStatusId}" role="status" aria-live="polite" tabindex="-1">No unsaved changes.</p>
      <button type="button" class="btn-success table-action-btn" id="account-integration-access-save-btn" disabled>
        Save Data Access Changes
      </button>
    </div>
  `;

  const valueChangedSources = new Set();
  const changedSources = new Set();
  const reviewedSources = new Set();
  const status = list.querySelector(`#${matrixStatusId}`);
  const saveButton = list.querySelector('#account-integration-access-save-btn');
  const inputsForSource = (sourceId) => Array.from(
    list.querySelectorAll('[data-integration-matrix-source]')
  ).filter((input) => input.dataset.integrationMatrixSource === sourceId);
  const reviewButtonForSource = (sourceId) => Array.from(
    list.querySelectorAll('[data-integration-matrix-review-source]')
  ).find((button) => button.dataset.integrationMatrixReviewSource === sourceId) || null;
  const sourceHeaderFor = (sourceId) => Array.from(
    list.querySelectorAll('thead [data-integration-matrix-column]')
  ).find((header) => header.dataset.integrationMatrixColumn === sourceId) || null;
  const sourceRequiresReview = (sourceId) => (
    sourceHeaderFor(sourceId)?.dataset.integrationMatrixConfigurationRequired === 'true'
  );
  const renderedSourceFor = (sourceId) => sources.find(
    (source) => String(source?.id || '') === sourceId
  ) || null;
  const sourceDisplayName = (sourceId) => (
    renderedSourceFor(sourceId)?.displayName || sourceId
  );
  const updateInputChoicePresentation = (input) => {
    const matchesInitialValue = input.checked
      === (input.dataset.integrationMatrixInitialEnabled === 'true');
    const remainsNotChosen = input.dataset.integrationMatrixInitialChoiceState === 'not-chosen'
      && matchesInitialValue;
    const choiceLabel = remainsNotChosen ? 'Not chosen' : (input.checked ? 'On' : 'Off');
    const label = input.closest('.integration-access-matrix-toggle');
    label?.classList.toggle('is-not-chosen', remainsNotChosen);
    const choiceState = label?.querySelector('[data-integration-matrix-control-state]');
    if (choiceState) choiceState.textContent = choiceLabel;
    input.dataset.integrationMatrixChoiceState = remainsNotChosen ? 'not-chosen' : 'chosen';
    input.setAttribute(
      'aria-label',
      `${input.dataset.integrationMatrixBaseLabel || 'Integration access'}, ${choiceLabel.toLowerCase()}`
    );
  };
  const updateChangedState = () => {
    for (const column of list.querySelectorAll('[data-integration-matrix-column]')) {
      const sourceId = column.dataset.integrationMatrixColumn;
      column.classList.toggle(
        'has-unsaved-changes',
        changedSources.has(sourceId)
      );
      column.classList.toggle(
        'needs-explicit-review',
        valueChangedSources.has(sourceId)
          && sourceRequiresReview(sourceId)
          && !reviewedSources.has(sourceId)
      );
    }
    if (saveButton) saveButton.disabled = changedSources.size === 0;
    if (status) {
      const changedNames = [...changedSources].map(sourceDisplayName);
      const reviewNames = [...valueChangedSources]
        .filter((sourceId) => sourceRequiresReview(sourceId) && !reviewedSources.has(sourceId))
        .map(sourceDisplayName);
      const messages = [];
      if (changedNames.length) messages.push(`Ready to save: ${changedNames.join(', ')}.`);
      if (reviewNames.length) {
        messages.push(`Review ${reviewNames.join(', ')} with its source action before saving.`);
      }
      status.textContent = messages.join(' ') || 'No unsaved changes.';
    }
    list.dataset.integrationAccessDirty = (
      valueChangedSources.size || reviewedSources.size || changedSources.size
    ) ? 'true' : 'false';
  };
  const updateSourceChangedState = (sourceId) => {
    const sourceInputs = inputsForSource(sourceId);
    const hasValueChanges = sourceInputs.some((input) => (
      input.checked !== (input.dataset.integrationMatrixInitialEnabled === 'true')
    ));
    if (hasValueChanges) valueChangedSources.add(sourceId);
    else valueChangedSources.delete(sourceId);

    const reviewed = reviewedSources.has(sourceId);
    const saveAuthorized = sourceRequiresReview(sourceId) ? reviewed : hasValueChanges;
    if (saveAuthorized) changedSources.add(sourceId);
    else changedSources.delete(sourceId);

    const reviewButton = reviewButtonForSource(sourceId);
    if (reviewButton) {
      const reviewLabel = sourceInputs.some((input) => input.checked)
        ? 'Use shown choices'
        : 'Keep all Off';
      reviewButton.textContent = reviewLabel;
      reviewButton.setAttribute('aria-pressed', reviewed ? 'true' : 'false');
      reviewButton.setAttribute('aria-label', `${reviewLabel} for ${sourceDisplayName(sourceId)}`);
    }
    sourceInputs.forEach(updateInputChoicePresentation);
    updateChangedState();
  };
  const refreshSavedSourceColumn = (savedSource) => {
    const sourceId = String(savedSource?.id || '');
    const header = sourceHeaderFor(sourceId);
    if (header) {
      const sourceState = integrationAccessMatrixSourceState(savedSource);
      header.dataset.integrationMatrixConfigurationRequired = savedSource.configurationRequired === true
        ? 'true'
        : 'false';
      const stateEl = header.querySelector('.integration-access-matrix-source-state');
      if (stateEl) {
        stateEl.textContent = sourceState.label;
        stateEl.dataset.state = sourceState.state;
      }
      const detailEl = header.querySelector('.integration-access-matrix-source-detail');
      if (detailEl) detailEl.textContent = sourceState.detail;
    }

    for (const input of inputsForSource(sourceId)) {
      const dataType = (Array.isArray(savedSource?.dataTypes) ? savedSource.dataTypes : []).find(
        (candidate) => String(candidate?.id || '') === input.dataset.integrationMatrixDataType
      );
      const enabledKey = input.dataset.integrationMatrixDirection === 'read'
        ? 'readEnabled'
        : 'writeEnabled';
      input.checked = dataType?.selection?.[enabledKey] === true;
      input.dataset.integrationMatrixInitialEnabled = input.checked ? 'true' : 'false';
      input.dataset.integrationMatrixInitialChoiceState = 'chosen';
      updateInputChoicePresentation(input);
    }
    valueChangedSources.delete(sourceId);
    reviewedSources.delete(sourceId);
    changedSources.delete(sourceId);
    reviewButtonForSource(sourceId)?.remove();
  };
  const focusDescriptor = () => {
    const active = document.activeElement;
    if (active?.matches?.('[data-integration-matrix-source]')) {
      return {
        type: 'input',
        sourceId: active.dataset.integrationMatrixSource,
        dataTypeId: active.dataset.integrationMatrixDataType,
        direction: active.dataset.integrationMatrixDirection
      };
    }
    if (active?.matches?.('[data-integration-matrix-review-source]')) {
      return {
        type: 'review',
        sourceId: active.dataset.integrationMatrixReviewSource
      };
    }
    return { type: active === saveButton ? 'save' : 'status' };
  };
  const restoreFocus = (descriptor) => {
    const refreshedList = overlay.querySelector('#account-integration-access-list');
    if (!refreshedList) return;
    let target = null;
    if (descriptor?.type === 'input') {
      target = Array.from(refreshedList.querySelectorAll('[data-integration-matrix-source]')).find((input) => (
        input.dataset.integrationMatrixSource === descriptor.sourceId
        && input.dataset.integrationMatrixDataType === descriptor.dataTypeId
        && input.dataset.integrationMatrixDirection === descriptor.direction
      )) || null;
    } else if (descriptor?.type === 'review') {
      target = Array.from(refreshedList.querySelectorAll('[data-integration-matrix-review-source]')).find(
        (button) => button.dataset.integrationMatrixReviewSource === descriptor.sourceId
      ) || null;
    } else if (descriptor?.type === 'save') {
      target = refreshedList.querySelector('#account-integration-access-save-btn');
    }
    if (!target || target.disabled) {
      target = refreshedList.querySelector(`#${matrixStatusId}`);
    }
    target?.focus({ preventScroll: true });
  };

  list.querySelectorAll('[data-integration-matrix-source]').forEach((input) => {
    input.addEventListener('change', () => {
      const sourceId = input.dataset.integrationMatrixSource;
      updateSourceChangedState(sourceId);
    });
  });
  list.querySelectorAll('[data-integration-matrix-review-source]').forEach((button) => {
    button.addEventListener('click', () => {
      const sourceId = button.dataset.integrationMatrixReviewSource;
      if (reviewedSources.has(sourceId)) reviewedSources.delete(sourceId);
      else reviewedSources.add(sourceId);
      updateSourceChangedState(sourceId);
    });
  });
  list.querySelectorAll('[data-integration-matrix-source]').forEach(updateInputChoicePresentation);
  updateChangedState();

  saveButton?.addEventListener('click', async () => {
    const focusAfterSave = focusDescriptor();
    const sourceIds = [...changedSources];
    const savedNames = [];
    const failures = [];
    if (document.activeElement === saveButton) {
      status?.focus({ preventScroll: true });
    }
    list.dataset.integrationAccessSaving = 'true';
    saveButton.disabled = true;
    list.querySelector('.integration-access-matrix')?.setAttribute('aria-busy', 'true');
    list.querySelectorAll('[data-integration-matrix-source]').forEach((input) => {
      input.disabled = true;
    });
    list.querySelectorAll('[data-integration-matrix-review-source]').forEach((button) => {
      button.disabled = true;
    });

    for (const sourceId of sourceIds) {
      const source = renderedSourceFor(sourceId);
      if (!isBrowserManagedIntegrationSource(source)) {
        failures.push(`${source?.displayName || sourceId}: this source is no longer available to manage here.`);
        continue;
      }
      try {
        const selections = integrationAccessMatrixSelections(list, source);
        const response = await api(`/api/integrations/${encodeURIComponent(source.id)}/access`, {
          method: 'PUT',
          body: JSON.stringify({ dataTypes: selections })
        });
        const savedSource = webIntegrationAccessSources(response)[0] || {
          ...source,
          configurationRequired: false,
          dataTypes: source.dataTypes.map((dataType) => {
            const savedSelection = selections.find((selection) => selection.id === dataType.id);
            return savedSelection ? { ...dataType, selection: savedSelection } : dataType;
          })
        };
        storeIntegrationAccessSource(savedSource);
        refreshSavedSourceColumn(savedSource);
        savedNames.push(source.displayName || source.id);
      } catch (error) {
        failures.push(`${source.displayName || source.id}: ${error.message}`);
      }
    }

    list.querySelector('.integration-access-matrix')?.removeAttribute('aria-busy');
    list.querySelectorAll('[data-integration-matrix-source]').forEach((input) => {
      input.disabled = false;
    });
    list.querySelectorAll('[data-integration-matrix-review-source]').forEach((button) => {
      button.disabled = false;
    });
    delete list.dataset.integrationAccessSaving;
    updateChangedState();

    if (failures.length) {
      const message = [
        savedNames.length ? `Saved ${savedNames.join(', ')}.` : '',
        `Could not save ${failures.join(' ')}`
      ].filter(Boolean).join(' ');
      if (status) status.textContent = message;
      setActionBanner(message, 'error');
      restoreFocus(focusAfterSave);
      return;
    }

    const successMessage = savedNames.length
      ? `${savedNames.join(', ')} data access saved.`
      : 'No data access changes to save.';
    if (overlay.isConnected) await loadOuraAccountControls(overlay);
    const refreshedStatus = overlay.querySelector(`#${matrixStatusId}`);
    if (refreshedStatus) {
      const pendingStatus = refreshedStatus.textContent === 'No unsaved changes.'
        ? ''
        : ` ${refreshedStatus.textContent}`;
      refreshedStatus.textContent = `${successMessage}${pendingStatus}`;
    }
    setActionBanner(successMessage, 'success');
    restoreFocus(focusAfterSave);
  });
}

let integrationAccessLoadRevision = 0;

async function loadIntegrationAccessSources({ commit = true, requestRevision = null } = {}) {
  const revision = requestRevision ?? ++integrationAccessLoadRevision;
  const payload = await api('/api/integrations/access');
  const sources = webIntegrationAccessSources(payload);
  if (commit && revision === integrationAccessLoadRevision) {
    state.integrationAccessSources = sources;
  }
  return sources;
}

function requiredWebIntegrationAccessSource(sources, preferredSourceId = null) {
  const requiredSources = (Array.isArray(sources) ? sources : []).filter((source) => (
    String(source?.id || '').trim().toLowerCase() !== 'healthkit'
    && source?.connected === true
    && source?.available !== false
    && source?.configurationRequired === true
  ));
  const preferredId = String(preferredSourceId || '').trim().toLowerCase();
  return requiredSources.find(
    (source) => String(source.id || '').trim().toLowerCase() === preferredId
  ) || requiredSources[0] || null;
}

function integrationAccessDirectionControl(source, dataType, direction, index) {
  const directionName = direction === 'read' ? 'Read' : 'Write';
  const capability = dataType?.[direction] || {};
  const supported = capability.supported === true;
  const selectionKey = direction === 'read' ? 'readEnabled' : 'writeEnabled';
  const checked = supported && dataType?.selection?.[selectionKey] === true;
  const inputId = `integration-access-${String(source.id || 'source').replace(/[^a-z0-9_-]/gi, '-')}-${index}-${direction}`;
  const sourceName = source.displayName || source.id || 'integration';
  const dataTypeName = dataType.displayName || dataType.id || 'data';
  const disabledReason = String(capability.disabledReason || '').trim();
  const actionCopy = direction === 'read'
    ? `Allow DailyMacros to import ${dataTypeName.toLowerCase()} from ${sourceName}.`
    : `Allow DailyMacros to add ${dataTypeName.toLowerCase()} to ${sourceName}.`;

  return `
    <div class="integration-access-direction-wrap">
      <label class="integration-access-direction${supported ? '' : ' is-disabled'}" for="${escapeAttr(inputId)}">
        <input
          id="${escapeAttr(inputId)}"
          type="checkbox"
          data-integration-access-direction="${direction}"
          aria-label="${escapeAttr(`${directionName} ${dataTypeName} ${direction === 'read' ? 'from' : 'to'} ${sourceName}`)}"
          ${checked ? 'checked' : ''}
          ${supported ? '' : 'disabled'}
        />
        <span class="integration-access-direction-copy">
          <strong>${directionName}</strong>
          <small>${escapeHtml(supported ? actionCopy : (disabledReason || `${directionName} is not supported.`))}</small>
        </span>
        <span class="account-setting-check" aria-hidden="true"></span>
      </label>
    </div>
  `;
}

function showIntegrationAccessModal(source) {
  if (!source?.id || String(source.id).trim().toLowerCase() === 'healthkit') return;
  document.getElementById('integration-access-modal-overlay')?.remove();

  const previousFocus = document.activeElement;
  const sourceName = source.displayName || source.id || 'Integration';
  const dataTypes = Array.isArray(source.dataTypes) ? source.dataTypes : [];
  const headingId = 'integration-access-modal-heading';
  const overlay = document.createElement('div');
  overlay.id = 'integration-access-modal-overlay';
  overlay.className = 'combine-modal-overlay integration-access-modal-overlay';
  overlay.innerHTML = `
    <div
      class="combine-modal entry-modal account-privacy-modal integration-access-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="${headingId}"
    >
      <div class="integration-access-header">
        <span class="integration-access-eyebrow">${escapeHtml(sourceName)}</span>
        <h3 id="${headingId}" tabindex="-1">Data Access</h3>
        <p>Choose what DailyMacros may read from or write to this data source. These choices can be changed later in Account &amp; Privacy.</p>
      </div>
      <div class="integration-access-data-types">
        ${dataTypes.map((dataType, index) => `
          <fieldset
            class="integration-access-data-type"
            data-integration-access-data-type="${escapeAttr(dataType.id || '')}"
          >
            <legend>${escapeHtml(dataType.displayName || dataType.id || 'Data')}</legend>
            ${dataType.detail ? `<p class="integration-access-data-type-detail">${escapeHtml(dataType.detail)}</p>` : ''}
            <div class="integration-access-directions">
              ${integrationAccessDirectionControl(source, dataType, 'read', index)}
              ${integrationAccessDirectionControl(source, dataType, 'write', index)}
            </div>
          </fieldset>
        `).join('')}
      </div>
      ${source.available === false && source.unavailableReason
        ? `<p class="integration-access-notice" role="status">${escapeHtml(source.unavailableReason)}</p>`
        : ''}
      <p class="integration-access-retention-note">Turning access off stops future reads or writes. Data already imported into DailyMacros remains until it is deleted under that integration's existing controls.</p>
      <div class="combine-modal-actions integration-access-actions">
        <button type="button" class="btn-success table-action-btn" id="integration-access-save-btn">Save Data Access</button>
        <button type="button" class="btn-muted table-action-btn" id="integration-access-cancel-btn">${source.configurationRequired ? 'Not Now' : 'Cancel'}</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);

  const close = () => {
    overlay.remove();
    if (previousFocus instanceof HTMLElement && previousFocus.isConnected) {
      previousFocus.focus();
    }
  };
  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) close();
  });
  overlay.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      close();
      return;
    }
    if (event.key !== 'Tab') return;
    const focusable = Array.from(overlay.querySelectorAll(
      'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    )).filter((element) => !element.hidden);
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const heading = overlay.querySelector(`#${headingId}`);
    if (event.shiftKey && (document.activeElement === first || document.activeElement === heading)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });
  overlay.querySelector('#integration-access-cancel-btn')?.addEventListener('click', close);
  overlay.querySelector('#integration-access-save-btn')?.addEventListener('click', async (event) => {
    const saveButton = event.currentTarget;
    const selections = Array.from(overlay.querySelectorAll('[data-integration-access-data-type]')).map((row) => ({
      id: row.dataset.integrationAccessDataType,
      readEnabled: row.querySelector('[data-integration-access-direction="read"]')?.checked === true,
      writeEnabled: row.querySelector('[data-integration-access-direction="write"]')?.checked === true
    }));

    saveButton.disabled = true;
    overlay.querySelector('.integration-access-modal')?.setAttribute('aria-busy', 'true');
    try {
      const response = await api(`/api/integrations/${encodeURIComponent(source.id)}/access`, {
        method: 'PUT',
        body: JSON.stringify({ dataTypes: selections })
      });
      const savedSource = webIntegrationAccessSources(response)[0] || {
        ...source,
        configurationRequired: false,
        dataTypes: dataTypes.map((dataType) => {
          const savedSelection = selections.find((selection) => selection.id === dataType.id);
          return savedSelection ? { ...dataType, selection: savedSelection } : dataType;
        })
      };
      storeIntegrationAccessSource(savedSource);
      close();
      setActionBanner(
        selections.some((selection) => selection.readEnabled || selection.writeEnabled)
          ? `${sourceName} data access saved.`
          : `${sourceName} data access saved. No read or write access is enabled.`,
        'success'
      );
    } catch (error) {
      setActionBanner(error.message, 'error');
    } finally {
      if (saveButton.isConnected) saveButton.disabled = false;
      overlay.querySelector('.integration-access-modal')?.removeAttribute('aria-busy');
    }
  });

  window.requestAnimationFrame(() => {
    overlay.querySelector(`#${headingId}`)?.focus();
  });
}

function ouraConnectionLabel(status) {
  if (!status?.configured) return 'Not configured';
  if (!status.connected) return 'Not connected';
  if (status.state === 'permissions_required') return 'Choose data access';
  if (status.state === 'syncing') return 'Syncing';
  if (status.state === 'reauthorization_required') return 'Reconnect required';
  if (status.state === 'error') return 'Needs attention';
  return 'Connected';
}

function renderOuraAccountControls(overlay, status) {
  const statusEl = overlay.querySelector('#account-oura-status');
  const detailEl = overlay.querySelector('#account-oura-detail');
  const connectButton = overlay.querySelector('#account-oura-connect-btn');
  const syncButton = overlay.querySelector('#account-oura-sync-btn');
  const disconnectButton = overlay.querySelector('#account-oura-disconnect-btn');
  if (!statusEl || !detailEl || !connectButton || !syncButton || !disconnectButton) return;

  statusEl.textContent = ouraConnectionLabel(status);
  statusEl.dataset.state = status?.state || 'unknown';
  const accessSource = integrationAccessSource('oura');
  const accessRequired = status?.state === 'permissions_required'
    || accessSource?.configurationRequired === true;
  const canReconnect = status?.state === 'reauthorization_required' || status?.state === 'error';
  connectButton.hidden = !status?.configured || (status.connected && !canReconnect);
  connectButton.textContent = status?.connected ? 'Reconnect Oura' : 'Connect Oura';
  syncButton.hidden = !status?.connected || accessRequired;
  disconnectButton.hidden = !status?.connected;

  if (!status?.configured) {
    detailEl.textContent = 'The Oura integration still needs server credentials before it can be connected.';
    return;
  }
  if (!status.connected) {
    detailEl.textContent = 'Connect Oura, then choose which sleep, readiness, activity, stress, resilience, bedtime, and optional workout data DailyMacros may read. No Oura data is imported until those choices are saved. Oura API data is never provided to AI models.';
    return;
  }
  if (accessRequired) {
    detailEl.textContent = 'Your Oura account is connected. Choose which data types DailyMacros may read before the first sync. DailyMacros does not write health data to Oura.';
    return;
  }

  const details = [];
  if (status.lastSyncedAt) details.push(`Last data sync ${formatDateTimeLabel(status.lastSyncedAt)}`);
  if (status.lastWebhookAt) details.push(`Last Oura update ${formatDateTimeLabel(status.lastWebhookAt)}`);
  details.push(status.updateMode === 'webhook'
    ? 'New cloud data should arrive about 30 seconds after Oura syncs.'
    : 'Webhook delivery is not configured; scheduled reconciliation is active.');
  details.push('Only the data types enabled in Data Access are read from Oura. Imported records remain until you disconnect Oura or delete your account and may be combined with your app history for deterministic trends and coaching, never AI-model input.');
  if (status.lastError) details.push(status.lastError);
  detailEl.textContent = details.join(' · ');
}

async function loadOuraAccountControls(overlay) {
  const loadRevision = ++integrationAccessLoadRevision;
  const accessLoad = loadIntegrationAccessSources({
    commit: false,
    requestRevision: loadRevision
  })
    .then((sources) => {
      if (loadRevision !== integrationAccessLoadRevision || !overlay.isConnected) return;
      const currentList = overlay.querySelector('#account-integration-access-list');
      if (currentList?.dataset.integrationAccessDirty === 'true') return;
      state.integrationAccessSources = sources;
      renderAccountIntegrationAccessControls(overlay);
    })
    .catch((error) => {
      if (loadRevision !== integrationAccessLoadRevision) return;
      console.warn('Failed to load integration data access:', error);
      if (overlay.isConnected && !state.integrationAccessSources.length) {
        const list = overlay.querySelector('#account-integration-access-list');
        if (list) {
          list.innerHTML = `<p class="account-integration-access-empty" role="status">${escapeHtml(error.message)}</p>`;
        }
      }
    });
  try {
    const status = await api('/api/oura/status');
    await accessLoad;
    if (loadRevision === integrationAccessLoadRevision && overlay.isConnected) {
      renderOuraAccountControls(overlay, status);
    }
  } catch (error) {
    await accessLoad;
    if (loadRevision !== integrationAccessLoadRevision) return;
    const detailEl = overlay.querySelector('#account-oura-detail');
    if (detailEl) detailEl.textContent = error.message;
  }
}

function showAccountPrivacyModal() {
  const activeElement = document.activeElement;
  const previousFocus = activeElement instanceof HTMLElement
    && activeElement.getClientRects().length > 0
    ? activeElement
    : profileChipEl;
  let overlay = document.getElementById('entry-modal-overlay');
  if (overlay) overlay.remove();

  const version = state.appVersion || {};
  const build = formatBuildLabel(version.appBuild || 'local');
  const packageVersion = version.packageVersion || 'unknown';
  const sexualActivityCopy = state.features?.sexualActivity
    ? 'sexual activity entries, '
    : 'sexual activity entries only if an admin enables that view, ';
  const aiProcessingCopy = canViewCoachSourceDetails()
    ? 'Meal text, workout text, and meal photos may be sent to Anthropic only when you ask the app to parse or analyze them. Coach Tony P. uses local rule gates for eligible coach cards; on supported iOS versions, the on-device Apple model may rank or phrase those cards.'
    : 'Meal text, workout text, and meal photos may be sent to Anthropic only when you ask the app to parse or analyze them. Coach Tony P. suggestions are generated from your app data for routine coaching, not sent to Anthropic.';
  const sexualActivityPageControl = state.features?.sexualActivity
    ? `
      <fieldset class="account-preference-controls">
        <legend>Sexual Activity</legend>
        <label class="account-preference-toggle">
          <input id="account-sexual-activity-page-toggle" type="checkbox"${state.sexualActivityPageVisible !== false ? ' checked' : ''} />
          <span class="account-setting-label">Show page</span>
          <span class="account-setting-check" aria-hidden="true"></span>
        </label>
      </fieldset>
    `
    : '';
  const currentTimezone = state.currentUser?.timezone || getTimezone();
  const browserTimezone = detectBrowserTimezone();
  const timezoneOptions = renderTimezoneOptions(currentTimezone, browserTimezone);
  const coachCategoryControls = coachCategoryControlDefinitions().map((control) => {
    const checked = state.disabledCoachCategories.has(control.id) ? '' : ' checked';
    return `
      <label class="account-coach-category-toggle">
        <input type="checkbox" data-coach-category="${escapeAttr(control.id)}"${checked} />
        <span class="account-setting-label">${escapeHtml(control.label)}</span>
        <span class="account-setting-check" aria-hidden="true"></span>
      </label>
    `;
  }).join('');

  overlay = document.createElement('div');
  overlay.id = 'entry-modal-overlay';
  overlay.className = 'combine-modal-overlay';
  const headingId = 'account-privacy-heading';
  overlay.innerHTML = `
    <div
      class="combine-modal entry-modal account-privacy-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="${headingId}"
    >
      <h3 id="${headingId}" tabindex="-1">Account & Privacy</h3>
      <div class="account-privacy-copy">
        <p><strong>Support</strong><span>Email <a href="mailto:info@macrovana.com">info@macrovana.com</a> or visit our <a href="/support.html">support page</a>. Include any request reference shown in an error message and the build details below.</span></p>
        <p><strong>Your data</strong><span>Daily Macros stores nutrition, weight, workouts, sleep, optional Apple Health activity and heart metrics (daily steps, walking and running distance, flights climbed, walking speed and step length, active energy, exercise minutes, heart rate, resting heart rate, HRV, respiratory rate, blood oxygen and VO₂ max), optional Oura aggregate metrics, ${sexualActivityCopy}meal photos you submit for parsing, account details, and app usage needed to run the beta.</span></p>
        <p><strong>AI processing</strong><span>${escapeHtml(aiProcessingCopy)}</span></p>
        <p><strong>Diagnostics</strong><span>Optional browser diagnostics contain only a generic error category, route template, status, request reference, app version, and script location. They are retained for 30 days and never include request bodies, meal or health values, tokens, query strings, stacks, or full user agents.</span></p>
        <p><strong>Controls</strong><span>You can stop future optional diagnostic uploads, export a JSON copy of your account data, or permanently delete your account from here. Essential security and audit records remain enabled. <a href="/privacy" target="_blank" rel="noopener">Privacy Policy</a></span></p>
      </div>
      <fieldset class="account-preference-controls account-oura-controls">
        <legend>Oura Ring</legend>
        <div class="account-oura-summary">
          <span id="account-oura-status" class="account-oura-status" data-state="loading">Checking connection…</span>
          <span id="account-oura-detail" class="account-oura-detail">Loading Oura status.</span>
        </div>
        <div class="account-preference-actions">
          <button type="button" class="btn-success table-action-btn" id="account-oura-connect-btn" hidden>Connect Oura</button>
          <button type="button" class="btn-secondary table-action-btn" id="account-oura-sync-btn" hidden>Sync Now</button>
          <button type="button" class="btn-secondary table-action-btn" id="account-oura-evidence-btn">Copy sync diagnostics</button>
          <button type="button" class="btn-danger table-action-btn" id="account-oura-disconnect-btn" hidden>Disconnect &amp; Delete Oura Data</button>
        </div>
      </fieldset>
      <fieldset class="account-preference-controls">
        <legend>Integration Data Access</legend>
        <div id="account-integration-access-list" class="account-integration-access-list">
          <p class="account-integration-access-empty" role="status">Loading integration data access…</p>
        </div>
      </fieldset>
      ${sexualActivityPageControl}
      <fieldset class="account-preference-controls">
        <legend>Preferences</legend>
        <label class="account-preference-toggle">
          <input id="account-optional-diagnostics-toggle" type="checkbox"${state.currentUser?.optionalDiagnosticsEnabled !== false ? ' checked' : ''} />
          <span class="account-setting-label">Share Optional Diagnostics</span>
          <span class="account-setting-check" aria-hidden="true"></span>
        </label>
        <div class="account-preference-row">
          <label for="account-timezone-select">Timezone</label>
          <select id="account-timezone-select">
            ${timezoneOptions}
          </select>
        </div>
        <div class="account-preference-actions">
          <button type="button" class="btn-secondary table-action-btn" id="account-use-browser-timezone-btn">Use ${escapeHtml(browserTimezone)}</button>
          <button type="button" class="btn-success table-action-btn" id="account-save-timezone-btn">Save Timezone</button>
        </div>
      </fieldset>
      <fieldset class="account-preference-controls">
        <legend>Setup Shortcuts</legend>
        <div class="account-preference-actions">
          <button type="button" class="btn-secondary table-action-btn" id="account-starter-quick-adds-btn">Add Starter Quick Adds</button>
        </div>
      </fieldset>
      <fieldset class="account-preference-controls">
        <legend>Signed-in Devices</legend>
        <div id="account-session-inventory" class="account-privacy-copy">
          <p><span>Loading active browser sessions and mobile credentials…</span></p>
        </div>
        <div class="account-preference-actions">
          <button type="button" class="btn-danger table-action-btn" id="account-sign-out-everywhere-btn">Sign Out Everywhere</button>
        </div>
      </fieldset>
      <fieldset class="account-coach-category-controls">
        <legend>Coach Tony P. Cards</legend>
        <div class="account-coach-category-grid">
          ${coachCategoryControls}
        </div>
      </fieldset>
      <div class="account-build-meta">
        <span>Web ${escapeHtml(packageVersion)}</span>
        <span>Build ${escapeHtml(build)}</span>
      </div>
      <div class="combine-modal-actions">
        <button type="button" class="btn-info table-action-btn" id="account-export-btn">Export Data</button>
        <button type="button" class="btn-danger table-action-btn" id="account-delete-btn">Delete Account</button>
        <span style="flex:1"></span>
        <button type="button" class="btn-muted table-action-btn" id="account-close-btn">Close</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);
  if (state.integrationAccessSources.length) {
    renderAccountIntegrationAccessControls(overlay);
  }

  const close = () => {
    const accessList = overlay.querySelector('#account-integration-access-list');
    if (accessList?.dataset.integrationAccessSaving === 'true') {
      setActionBanner('Wait for data access changes to finish saving.', 'info');
      return false;
    }
    if (accessList?.dataset.integrationAccessDirty === 'true') {
      const discard = window.confirm('Discard unsaved data access changes?');
      if (!discard) return false;
    }
    overlay.remove();
    if (previousFocus instanceof HTMLElement && previousFocus.isConnected) {
      previousFocus.focus();
    }
    return true;
  };
  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) close();
  });
  const sexualActivityPageToggleEl = overlay.querySelector('#account-sexual-activity-page-toggle');
  if (sexualActivityPageToggleEl) {
    sexualActivityPageToggleEl.addEventListener('change', () => {
      writeSexualActivityPageVisible(sexualActivityPageToggleEl.checked);
      syncFeatureVisibility();
    });
  }
  overlay.querySelectorAll('[data-coach-category]').forEach((input) => {
    input.addEventListener('change', () => {
      const category = input.dataset.coachCategory;
      if (!category) return;
      const disabled = new Set(state.disabledCoachCategories);
      if (input.checked) {
        disabled.delete(category);
      } else {
        disabled.add(category);
      }
      writeDisabledCoachCategories(disabled);
      for (const pageKey of Object.keys(coachSlotEls)) {
        renderCoachForPage(pageKey);
      }
    });
  });
  overlay.querySelector('#account-close-btn')?.addEventListener('click', close);
  const timezoneSelectEl = document.getElementById('account-timezone-select');
  const optionalDiagnosticsToggleEl = document.getElementById('account-optional-diagnostics-toggle');
  optionalDiagnosticsToggleEl?.addEventListener('change', async () => {
    const previousValue = state.currentUser?.optionalDiagnosticsEnabled !== false;
    optionalDiagnosticsToggleEl.disabled = true;
    try {
      const response = await api('/api/account/preferences', {
        method: 'PATCH',
        body: JSON.stringify({
          optionalDiagnosticsEnabled: optionalDiagnosticsToggleEl.checked
        })
      });
      state.currentUser = response.user || state.currentUser;
      setActionBanner(
        optionalDiagnosticsToggleEl.checked
          ? 'Optional diagnostics enabled.'
          : 'Optional diagnostics disabled.',
        'success'
      );
    } catch (error) {
      optionalDiagnosticsToggleEl.checked = previousValue;
      setActionBanner(error.message, 'error');
    } finally {
      optionalDiagnosticsToggleEl.disabled = false;
    }
  });
  document.getElementById('account-use-browser-timezone-btn')?.addEventListener('click', () => {
    if (timezoneSelectEl) {
      timezoneSelectEl.value = detectBrowserTimezone();
    }
  });
  document.getElementById('account-save-timezone-btn')?.addEventListener('click', async () => {
    const timezone = String(timezoneSelectEl?.value || '').trim();
    try {
      const response = await api('/api/account/preferences', {
        method: 'PATCH',
        body: JSON.stringify({ timezone })
      });
      state.currentUser = response.user || state.currentUser;
      setActionBanner('Timezone saved.', 'success');
      await refreshDashboard();
    } catch (error) {
      setActionBanner(error.message, 'error');
    }
  });
  document.getElementById('account-starter-quick-adds-btn')?.addEventListener('click', async () => {
    try {
      const result = await addStarterQuickAdds();
      setActionBanner(
        result.addedCount > 0 ? `Added ${result.addedCount} starter quick add${result.addedCount === 1 ? '' : 's'}.` : 'Starter quick adds already exist.',
        'success'
      );
    } catch (error) {
      setActionBanner(error.message, 'error');
    }
  });
  const sessionInventoryEl = document.getElementById('account-session-inventory');
  api('/api/auth/sessions')
    .then((result) => {
      const sessions = Array.isArray(result.sessions) ? result.sessions : [];
      sessionInventoryEl.innerHTML = sessions.length
        ? sessions.map((session) => `
            <p>
              <strong>${escapeHtml(session.name || (session.kind === 'web' ? 'Web browser' : 'Mobile credential'))}${session.current ? ' · Current' : ''}</strong>
              <span>${escapeHtml(session.lastUsedAt ? `Active ${formatDateTimeLabel(session.lastUsedAt)}` : `Created ${formatDateTimeLabel(session.createdAt)}`)}</span>
            </p>
          `).join('')
        : '<p><span>No active credentials found.</span></p>';
    })
    .catch((error) => {
      sessionInventoryEl.innerHTML = `<p><span>${escapeHtml(error.message)}</span></p>`;
    });
  document.getElementById('account-sign-out-everywhere-btn')?.addEventListener('click', async () => {
    const confirmed = window.confirm(
      'Sign out every browser and mobile device? Protected pending iOS work stays with its account.'
    );
    if (!confirmed) return;
    try {
      await api('/api/auth/tokens', { method: 'DELETE' });
      window.location.assign('/login');
    } catch (error) {
      setActionBanner(error.message, 'error');
    }
  });
  document.getElementById('account-oura-connect-btn')?.addEventListener('click', async () => {
    try {
      const result = await api('/api/oura/connect', {
        method: 'POST',
        body: JSON.stringify({ returnTo: 'web' })
      });
      window.location.assign(result.authorizationUrl);
    } catch (error) {
      setActionBanner(error.message, 'error');
    }
  });
  document.getElementById('account-oura-evidence-btn')?.addEventListener('click', async () => {
    try {
      const evidence = await api('/api/oura/evidence');
      await navigator.clipboard.writeText(JSON.stringify(evidence, null, 2));
      setActionBanner('Copied Oura sync timestamps and counts.', 'success');
    } catch (error) { setActionBanner(error.message, 'error'); }
  });
  document.getElementById('account-oura-sync-btn')?.addEventListener('click', async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      await api('/api/oura/sync', {
        method: 'POST',
        body: JSON.stringify({ days: 14 })
      });
      setActionBanner('Oura data synced.', 'success');
      await loadOuraAccountControls(overlay);
    } catch (error) {
      setActionBanner(error.message, 'error');
    } finally {
      button.disabled = false;
    }
  });
  document.getElementById('account-oura-disconnect-btn')?.addEventListener('click', async (event) => {
    if (!window.confirm('Disconnect Oura and permanently delete imported Oura data from DailyMacros?')) return;
    const button = event.currentTarget;
    button.disabled = true;
    try {
      await api('/api/oura/connection', { method: 'DELETE' });
      setActionBanner('Oura disconnected and imported data deleted.', 'success');
      await loadOuraAccountControls(overlay);
    } catch (error) {
      setActionBanner(error.message, 'error');
    } finally {
      button.disabled = false;
    }
  });
  document.getElementById('account-export-btn').addEventListener('click', async () => {
    try {
      await exportAccountData();
      setActionBanner('Account export created.', 'success');
    } catch (error) {
      setActionBanner(error.message, 'error');
    }
  });
  document.getElementById('account-delete-btn').addEventListener('click', async () => {
    try {
      await deleteAccount();
    } catch (error) {
      setActionBanner(error.message, 'error');
    }
  });
  overlay.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      close();
      return;
    }
    if (event.key !== 'Tab') return;
    const focusable = Array.from(overlay.querySelectorAll(
      'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'
    )).filter((element) => !element.hidden && element.getClientRects().length > 0);
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const heading = overlay.querySelector(`#${headingId}`);
    if (event.shiftKey && (document.activeElement === first || document.activeElement === heading)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });
  overlay.querySelector(`#${headingId}`)?.focus();
  loadOuraAccountControls(overlay);
}

function formatDateTimeLabel(isoString) {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return 'Unknown date';
  }
  return date.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit'
  });
}

function fillAnalysisList(listEl, items) {
  if (!listEl) {
    return;
  }
  listEl.innerHTML = '';
  const rows = Array.isArray(items) ? items : [];
  if (!rows.length) {
    const li = document.createElement('li');
    li.textContent = 'No data yet.';
    listEl.appendChild(li);
    return;
  }
  for (const item of rows) {
    const li = document.createElement('li');
    li.textContent = String(item || '').trim();
    listEl.appendChild(li);
  }
}

function toPercent(value) {
  const num = Number(value || 0);
  return `${Math.round(num)}%`;
}

function fmtSigned(value, decimals = 1) {
  const num = Number(value || 0);
  const fixed = num.toFixed(decimals);
  return num > 0 ? `+${fixed}` : fixed;
}

function renderAnalysisReport(record) {
  state.analysisReport = record || null;
  const report = record?.report || null;
  if (!report) {
    if (analysisMetaEl) analysisMetaEl.textContent = 'No analysis yet.';
    if (analysisSummaryEl) analysisSummaryEl.textContent = '';
    fillAnalysisList(analysisGoalListEl, []);
    fillAnalysisList(analysisAdherenceListEl, []);
    fillAnalysisList(analysisWowListEl, []);
    fillAnalysisList(analysisNutritionListEl, []);
    fillAnalysisList(analysisConfidenceListEl, []);
    fillAnalysisList(analysisProgressListEl, []);
    fillAnalysisList(analysisNeedsListEl, []);
    fillAnalysisList(analysisNextWeekListEl, []);
    return;
  }

  if (analysisMetaEl) {
    const windowDays = Number(record.periodDays || 0);
    const trackedDays = Number(report.stats?.periodDays || 0);
    const generatedAt = formatDateTimeLabel(record.createdAt);
    const confidence = String(report.confidence || '').trim();
    const coverageLabel = trackedDays > 0 && windowDays > 0 && trackedDays < windowDays
      ? `${trackedDays} tracked day${trackedDays === 1 ? '' : 's'} in a ${windowDays}-day window`
      : `${windowDays || trackedDays} days of data`;
    analysisMetaEl.textContent =
      `Generated ${generatedAt} using ${coverageLabel}` +
      (confidence ? ` (${confidence} confidence).` : '.');
  }
  if (analysisSummaryEl) {
    analysisSummaryEl.textContent = String(report.summary || '').trim();
  }
  const goalAlignment = report.goalAlignment || {};
  const adherence = report.adherence || {};
  const wow = report.weekOverWeek || {};
  const nutrition = report.nutritionSignals || {};
  const confidence = report.dataConfidence || {};
  fillAnalysisList(analysisGoalListEl, [
    `Goal: ${goalAlignment.goal || 'n/a'}`,
    `Status: ${String(goalAlignment.status || 'n/a').replaceAll('_', ' ')}`,
    `Score: ${Math.round(Number(goalAlignment.score || 0))}/100`,
    String(goalAlignment.reason || '')
  ]);
  fillAnalysisList(analysisAdherenceListEl, [
    `Complete-day coverage: ${toPercent(adherence.completeDayCoveragePct ?? adherence.mealLoggingPct)}`,
    `Nutrition samples: ${Number(adherence.nutritionSampleCount || 0)} complete · ${Number(adherence.partialDayCount || 0)} partial · ${Number(adherence.unknownDayCount || 0)} unknown`,
    adherence.calorieTargetSet && adherence.calorieTargetDelta != null
      ? `Calories vs target: ${fmtSigned(adherence.calorieTargetDelta, 1)} cal (${fmtSigned(adherence.calorieTargetDeltaPct, 1)}%)`
      : Number(adherence.nutritionSampleCount || 0) > 0
        ? 'Calories vs target: No target set for eligible days'
        : 'Calories vs target: Not enough complete days',
    adherence.proteinTargetSet && adherence.proteinTargetDelta != null
      ? `Protein vs target: ${fmtSigned(adherence.proteinTargetDelta, 1)}g (${fmtSigned(adherence.proteinTargetDeltaPct, 1)}%)`
      : Number(adherence.nutritionSampleCount || 0) > 0
        ? 'Protein vs target: No target set for eligible days'
        : 'Protein vs target: Not enough complete days',
    `Workouts: ${Number(adherence.completedWorkoutCount || 0)} / ${Number(adherence.plannedWorkoutCount || 0)}`
  ]);
  fillAnalysisList(analysisWowListEl, [
    `Weight change delta: ${fmtSigned(wow.weightChangeDelta, 2)}`,
    wow.avgCaloriesDelta == null
      ? 'Avg calories delta: Not enough complete days'
      : `Avg calories delta: ${fmtSigned(wow.avgCaloriesDelta, 1)}`,
    wow.avgProteinDelta == null
      ? 'Avg protein delta: Not enough complete days'
      : `Avg protein delta: ${fmtSigned(wow.avgProteinDelta, 1)}g`,
    `Workout hours delta: ${fmtSigned(wow.workoutHoursDelta, 2)}`
  ]);
  fillAnalysisList(analysisNutritionListEl, [
    `Protein consistency: ${String(nutrition.proteinConsistency || 'n/a').replaceAll('_', ' ')}`,
    nutrition.calorieVolatility == null
      ? 'Calorie volatility: Not enough complete days'
      : `Calorie volatility: ${fmtSigned(nutrition.calorieVolatility, 1)}`,
    `Late-night eating: ${toPercent(nutrition.lateNightEatingPct)}`,
    nutrition.weekendCalorieDrift == null
      ? 'Weekend calorie drift: Not enough complete weekday and weekend samples'
      : `Weekend calorie drift: ${fmtSigned(nutrition.weekendCalorieDrift, 1)}`
  ]);
  fillAnalysisList(analysisConfidenceListEl, [
    `Score: ${Math.round(Number(confidence.score || 0))}/100`,
    String(confidence.notes || '')
  ]);
  fillAnalysisList(analysisProgressListEl, report.progress);
  fillAnalysisList(analysisNeedsListEl, report.needsImprovement);
  fillAnalysisList(analysisNextWeekListEl, report.nextWeekPlan);
}

async function refreshAnalysisData() {
  if (!analysisMetaEl) {
    return;
  }
  const response = await api('/api/analysis/latest');
  renderAnalysisReport(response.report || null);
}

function renderWeeklyRecap(recap) {
  state.weeklyRecap = recap || null;
  if (!weeklyRecapMetaEl) {
    return;
  }
  if (!recap) {
    weeklyRecapMetaEl.textContent = 'No recap yet.';
    if (weeklyRecapSummaryEl) weeklyRecapSummaryEl.textContent = '';
    fillAnalysisList(weeklyRecapWinsListEl, []);
    fillAnalysisList(weeklyRecapFocusListEl, []);
    fillAnalysisList(weeklyRecapActionsListEl, []);
    return;
  }
  const generatedAt = formatDateTimeLabel(recap.generatedAt);
  const recapMetrics = recap.metrics || {};
  weeklyRecapMetaEl.textContent =
    `Generated ${generatedAt} (${recap.confidence || 'low'} confidence) · ` +
    `${Number(recapMetrics.completeDays || 0)} complete, ` +
    `${Number(recapMetrics.partialDays || 0)} partial, ` +
    `${Number(recapMetrics.unknownDays || 0)} unknown nutrition days.`;
  if (weeklyRecapSummaryEl) {
    weeklyRecapSummaryEl.textContent = String(recap.summary || '');
  }
  fillAnalysisList(weeklyRecapWinsListEl, recap.wins);
  fillAnalysisList(weeklyRecapFocusListEl, recap.focus);
  fillAnalysisList(weeklyRecapActionsListEl, recap.nextActions);
}

async function refreshWeeklyRecap() {
  if (!weeklyRecapMetaEl) {
    return;
  }
  try {
    const response = await api(`/api/coach/weekly-recap?tz=${encodeURIComponent(getTimezone())}`);
    renderWeeklyRecap(response.recap || null);
  } catch (error) {
    state.weeklyRecap = null;
    weeklyRecapMetaEl.textContent = error.message;
    if (weeklyRecapSummaryEl) weeklyRecapSummaryEl.textContent = '';
    fillAnalysisList(weeklyRecapWinsListEl, []);
    fillAnalysisList(weeklyRecapFocusListEl, []);
    fillAnalysisList(weeklyRecapActionsListEl, []);
  }
}

async function generateAnalysis() {
  if (!analysisGenerateBtnEl) {
    return;
  }
  const days = Number(analysisDaysEl?.value || 30);
  analysisGenerateBtnEl.disabled = true;
  if (analysisNoteEl) {
    analysisNoteEl.textContent = 'Generating analysis...';
  }
  try {
    const response = await api('/api/analysis', {
      method: 'POST',
      body: JSON.stringify({ days, tz: getTimezone() })
    });

    renderAnalysisReport(response.report || null);
    if (analysisNoteEl) {
      analysisNoteEl.textContent = 'Analysis generated.';
    }
    setActionBanner('Analysis generated.', 'success');
  } catch (error) {
    if (analysisNoteEl) {
      analysisNoteEl.textContent = error.message;
    }
    setActionBanner(error.message, 'error');
  } finally {
    analysisGenerateBtnEl.disabled = false;
  }
}

function isAnalysisDueWeekly(record) {
  const createdAtMs = new Date(record?.createdAt || '').getTime();
  if (!Number.isFinite(createdAtMs)) {
    return true;
  }
  const weekMs = 7 * 24 * 60 * 60 * 1000;
  return Date.now() - createdAtMs >= weekMs;
}

function renderParsedItems(parsedMeal) {
  parsedItemsContainerEl.innerHTML = '';

  if (parsedMeal.items.length > 1) {
    const mealQty = parsedMeal.mealQuantity || 1;
    const mealUnit = parsedMeal.mealUnit || 'serving';
    const totals = parsedMeal.items.reduce((acc, it) => {
      acc.calories += Number(it.calories || 0) * mealQty;
      acc.protein += Number(it.protein || 0) * mealQty;
      acc.carbs += Number(it.carbs || 0) * mealQty;
      acc.fat += Number(it.fat || 0) * mealQty;
      return acc;
    }, { calories: 0, protein: 0, carbs: 0, fat: 0 });

    const header = document.createElement('div');
    header.className = 'parsed-meal-header parsed-item-card';
    header.innerHTML = `
      <div class="parsed-item-summary">
        <span class="parsed-item-name">${escapeHtml(parsedMeal.mealName || 'Meal')}</span>
        <span class="parsed-item-macros">${fmtNumber(mealQty)} ${escapeHtml(mealUnit)} &middot; ${fmtNumber(totals.calories)} cal &middot; ${fmtNumber(totals.protein)}g protein &middot; ${fmtNumber(totals.carbs)}g carbs &middot; ${fmtNumber(totals.fat)}g fat &middot; ${fiberText(scaledFiber(totalFiber(parsedMeal.items), mealQty))}</span>
      </div>
      <div class="parsed-item-right">
        <div class="parsed-item-btn-row">
          <button type="button" class="btn-warning table-action-btn" id="parsed-meal-edit-btn">Edit</button>
          <button type="button" class="btn-success table-action-btn" id="parsed-meal-save-btn">Save</button>
        </div>
        <label class="inline-check parsed-item-quickadd"><input type="checkbox" id="parsed-meal-save-quickadd" /><span>Save as quick-add</span></label>
      </div>
    `;
    parsedItemsContainerEl.appendChild(header);

    document.getElementById('parsed-meal-edit-btn').addEventListener('click', () => {
      showCombineModal(null, {
        name: parsedMeal.mealName || 'Meal',
        quantity: parsedMeal.mealQuantity || 1,
        unit: parsedMeal.mealUnit || 'serving',
        onSave: (name, qty, unit) => {
          parsedMeal.mealName = name;
          parsedMeal.mealQuantity = qty;
          parsedMeal.mealUnit = unit;
          renderParsedItems(parsedMeal);
        }
      });
    });

    document.getElementById('parsed-meal-save-btn').addEventListener('click', () => {
      saveParsedBtnEl.click();
    });
  }

  parsedMeal.items.forEach((item, index) => {
    const wrapper = document.createElement('article');
    wrapper.className = 'parsed-item parsed-item-card';

    const summary = document.createElement('div');
    summary.className = 'parsed-item-summary';
    const quality = renderNutritionQualityChips(item);
    summary.innerHTML = `
      <span class="parsed-item-name">${escapeHtml(item.itemName)}</span>
      <span class="parsed-item-macros">${fmtNumber(item.quantity)} ${escapeHtml(item.unit || 'serving')} &middot; ${fmtNumber(item.calories)} cal &middot; ${fmtNumber(item.protein)}g protein &middot; ${fmtNumber(item.carbs)}g carbs &middot; ${fmtNumber(item.fat)}g fat &middot; ${fiberText(item.fiber)}</span>
      ${quality ? `<span class="parsed-quality-row">${quality}</span>` : ''}
    `;

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'btn-warning table-action-btn';
    editBtn.textContent = 'Edit';
    editBtn.addEventListener('click', () => {
      const currentItem = parsedMeal.items[index];
      showEntryModal(currentItem, {
        title: 'Edit Parsed Item',
        onSave: (updated) => {
          parsedMeal.items[index] = { ...currentItem, ...updated };
          renderParsedItems(parsedMeal);
        }
      });
    });

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'btn-danger table-action-btn';
    removeBtn.textContent = 'Remove';
    removeBtn.addEventListener('click', () => {
      parsedMeal.items.splice(index, 1);
      renderParsedItems(parsedMeal);
    });

    const actions = document.createElement('div');
    actions.className = 'parsed-item-btn-row';
    actions.appendChild(editBtn);
    actions.appendChild(removeBtn);

    if (parsedMeal.items.length === 1) {
      const saveBtn = document.createElement('button');
      saveBtn.type = 'button';
      saveBtn.className = 'btn-success table-action-btn';
      saveBtn.id = 'parsed-meal-save-btn';
      saveBtn.textContent = 'Save';
      saveBtn.addEventListener('click', () => saveParsedBtnEl.click());
      actions.appendChild(saveBtn);

      const label = document.createElement('label');
      label.className = 'inline-check parsed-item-quickadd';
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.id = 'parsed-meal-save-quickadd';
      const text = document.createElement('span');
      text.textContent = 'Save as quick-add';
      label.appendChild(checkbox);
      label.appendChild(text);

      const rightCol = document.createElement('div');
      rightCol.className = 'parsed-item-right';
      rightCol.appendChild(actions);
      rightCol.appendChild(label);
      wrapper.appendChild(summary);
      wrapper.appendChild(rightCol);
    } else {
      wrapper.appendChild(summary);
      wrapper.appendChild(actions);
    }
    parsedItemsContainerEl.appendChild(wrapper);
  });

  saveParsedBtnEl.disabled = parsedMeal.items.length === 0;
}

function collectParsedItemsFromUi() {
  if (!state.parsedMeal || !Array.isArray(state.parsedMeal.items)) {
    return [];
  }
  return state.parsedMeal.items.map((item) => ({
    itemName: String(item.itemName || 'Item').trim() || 'Item',
    quantity: Number(item.quantity || 0),
    unit: String(item.unit || 'serving').trim() || 'serving',
    calories: Number(item.calories || 0),
    protein: Number(item.protein || 0),
    carbs: Number(item.carbs || 0),
    fiber: scaledFiber(item.fiber),
    fat: Number(item.fat || 0),
    confidence: item.confidence,
    source: item.source,
    sourceDetail: item.sourceDetail,
    needsReview: item.needsReview
  }));
}

function roundSavedMacro(value) {
  return Number(Number(value || 0).toFixed(2));
}

function savedItemComponents(item) {
  return Array.isArray(item?.components) ? item.components : [];
}

function buildSavedMealQuickAddPayload({ name, quantity, unit, components, source, sourceDetail }) {
  const mealQuantity = Math.max(Number(quantity || 1), 0.0001);
  const normalizedComponents = (components || []).map((component) => ({
    itemName: String(component.itemName || component.name || 'Item').trim() || 'Item',
    quantity: Math.max(Number(component.quantity || 0), 0.0001),
    unit: String(component.unit || 'serving').trim() || 'serving',
    calories: roundSavedMacro(component.calories),
    protein: roundSavedMacro(component.protein),
    carbs: roundSavedMacro(component.carbs),
    fiber: scaledFiber(component.fiber),
    fat: roundSavedMacro(component.fat)
  }));
  const perUnitTotals = normalizedComponents.reduce((acc, component) => {
    acc.calories += Number(component.calories || 0);
    acc.protein += Number(component.protein || 0);
    acc.carbs += Number(component.carbs || 0);
    acc.fat += Number(component.fat || 0);
    return acc;
  }, { calories: 0, protein: 0, carbs: 0, fat: 0 });

  return {
    name: String(name || 'Meal').trim() || 'Meal',
    quantity: mealQuantity,
    unit: String(unit || 'serving').trim() || 'serving',
    calories: roundSavedMacro(perUnitTotals.calories * mealQuantity),
    protein: roundSavedMacro(perUnitTotals.protein * mealQuantity),
    carbs: roundSavedMacro(perUnitTotals.carbs * mealQuantity),
    fiber: scaledFiber(totalFiber(normalizedComponents), mealQuantity),
    fat: roundSavedMacro(perUnitTotals.fat * mealQuantity),
    components: normalizedComponents,
    source: source || undefined,
    sourceDetail: sourceDetail || undefined
  };
}

function buildSavedMealQuickAddPayloadFromEntries(entries, { name, quantity, unit }) {
  const sourceMealQuantity = Math.max(Number(entries?.[0]?.mealQuantity || 1), 0.0001);
  const components = (entries || []).map((entry) => ({
    itemName: entry.itemName,
    quantity: Number(entry.quantity || 0) / sourceMealQuantity,
    unit: entry.unit || 'serving',
    calories: Number(entry.calories || 0) / sourceMealQuantity,
    protein: Number(entry.protein || 0) / sourceMealQuantity,
    carbs: Number(entry.carbs || 0) / sourceMealQuantity,
    fiber: scaledFiber(entry.fiber, 1 / sourceMealQuantity),
    fat: Number(entry.fat || 0) / sourceMealQuantity
  }));
  return buildSavedMealQuickAddPayload({ name, quantity, unit, components });
}

function getSelectedSavedItem() {
  const raw = String(state.quickSelectedKey || '');
  if (!raw.startsWith('saved:')) {
    return null;
  }
  const id = Number(raw.slice('saved:'.length));
  return state.savedItems.find((item) => item.id === id) || null;
}

function getSelectedQuickTemplate() {
  const raw = String(state.quickSelectedKey || '');
  if (raw.startsWith('saved:')) {
    const item = getSelectedSavedItem();
    if (!item) {
      return null;
    }
    return {
      type: 'saved',
      key: raw,
      id: item.id,
      name: item.name,
      quantity: Number(item.quantity || 0),
      unit: item.unit || 'serving',
      calories: Number(item.calories || 0),
      protein: Number(item.protein || 0),
      carbs: Number(item.carbs || 0),
      sourceDetail: item.sourceDetail,
      fiber: scaledFiber(item.fiber),
      fat: Number(item.fat || 0),
      components: savedItemComponents(item),
      usageCount: Number(item.usageCount || 0),
      count: Number(item.usageCount || 0),
      lastUsedAt: item.lastUsedAt || ''
    };
  }
  if (raw.startsWith('entry:')) {
    const exact = state.historyQuickItems.find((item) => item.key === raw);
    if (exact) {
      return exact;
    }

    const safeDecode = (value) => {
      try {
        return decodeURIComponent(value);
      } catch (_error) {
        return value;
      }
    };

    const rawSuffix = raw.slice('entry:'.length);
    const decodedRawSuffix = safeDecode(rawSuffix);
    return state.historyQuickItems.find((item) => {
      if (!String(item.key || '').startsWith('entry:')) {
        return false;
      }
      const keySuffix = String(item.key).slice('entry:'.length);
      const decodedKeySuffix = safeDecode(keySuffix);
      return (
        keySuffix === rawSuffix ||
        keySuffix === decodedRawSuffix ||
        decodedKeySuffix === rawSuffix ||
        decodedKeySuffix === decodedRawSuffix
      );
    }) || null;
  }
  return null;
}

function quickEntryOptionGroups() {
  const groups = [];
  if (state.quickSourceFilter !== 'recent' && state.savedItems.length) {
    groups.push({
      label: 'Saved quick entries',
      items: state.savedItems.map((item) => ({
        key: 'saved:' + String(item.id),
        label: formatSavedItemOption(item, true),
        searchText: [item.name, item.unit, ...savedItemComponents(item).map(component => component.itemName)].join(' ').toLowerCase()
      }))
    });
  }
  if (state.quickSourceFilter !== 'saved' && state.historyQuickItems.length) {
    groups.push({
      label: 'Recent from previous days',
      items: state.historyQuickItems.map((item) => ({
        key: item.key,
        label: formatSavedItemOption(item),
        searchText: [item.name, item.unit, ...savedItemComponents(item).map(component => component.itemName)].join(' ').toLowerCase()
      }))
    });
  }
  const terms = state.quickSearchText.toLowerCase().split(/\s+/).filter(Boolean);
  return groups.map(group => ({ ...group, items: group.items.filter(item =>
    terms.every(term => item.searchText.includes(term))) })).filter(group => group.items.length);
}

function setQuickSourceFilter(source) {
  if (!['all', 'saved', 'recent'].includes(source)) return;
  state.quickSourceFilter = source;
  document.querySelectorAll('[data-quick-source]').forEach((button) => {
    const selected = button.dataset.quickSource === source;
    button.setAttribute('aria-pressed', String(selected));
    button.classList.toggle('active', selected);
  });
  renderSavedItems();
}

function flattenQuickPickerGroups(groups) {
  return groups.flatMap((group) => group.items);
}

function findQuickPickerOption(key) {
  return flattenQuickPickerGroups(quickEntryOptionGroups()).find((option) => option.key === key) || null;
}

function quickAddPortion(template, rawMultiplier) {
  if (!template) return null;
  const multiplier = Number(rawMultiplier || 1);
  if (!Number.isFinite(multiplier) || multiplier <= 0) return null;
  const portion = { name: template.name, unit: template.unit || 'serving', sourceDetail: template.sourceDetail, fiber: scaledFiber(template.fiber, multiplier) };
  for (const field of ['quantity', 'calories', 'protein', 'carbs', 'fat']) {
    portion[field] = Number(template[field] || 0) * multiplier;
    if (!Number.isFinite(portion[field])) return null;
  }
  return portion;
}

function renderQuickMultiplierShortcuts() {
  const multiplier = Number(quickMultiplierEl.value);
  document.querySelectorAll('[data-quick-multiplier]').forEach((button) => {
    button.setAttribute('aria-pressed', String(multiplier === Number(button.dataset.quickMultiplier)));
    button.disabled = state.quickAddBusy;
  });
}

function setQuickMultiplierShortcut(multiplier) {
  if (state.quickAddBusy || !['0.5', '1', '2'].includes(multiplier)) return;
  quickMultiplierEl.value = multiplier;
  renderQuickAddPreview();
}

function renderQuickAddPreview() {
  renderQuickMultiplierShortcuts();
  if (!quickAddPreviewEl) return;
  const template = getSelectedQuickTemplate();
  const portion = quickAddPortion(template, quickMultiplierEl.value);
  quickAddBtnEl.disabled = state.quickAddBusy || !portion;
  quickAddPreviewEl.hidden = !template;
  if (!template) {
    quickAddPreviewEl.textContent = '';
    return;
  }
  if (!portion) {
    quickAddPreviewEl.textContent = 'Enter a multiplier greater than 0 to preview this portion.';
    return;
  }
  const lastUsed = formatLastUsed(template.lastUsedAt, template.type === 'saved' && !template.usageCount);
  quickAddPreviewEl.innerHTML = `<strong>${escapeHtml(portion.name)} · ${fmtNumber(portion.quantity)} ${escapeHtml(portion.unit)}</strong><span>${formatMacros(portion)}</span>${lastUsed ? `<span>${escapeHtml(lastUsed)}</span>` : ''}`;
}

function selectQuickEntry(key) {
  const option = findQuickPickerOption(key);
  state.quickSelectedKey = option ? option.key : '';
  if (quickSelectEl) {
    quickSelectEl.value = state.quickSelectedKey;
  }
  const selectedTemplate = getSelectedQuickTemplate();
  quickAddBtnEl.disabled = state.quickAddBusy || !selectedTemplate;
  quickEditToggleBtnEl.disabled = state.quickAddBusy || !selectedTemplate;
  renderQuickAddPreview();
}

function renderQuickEntrySelect(message = '') {
  renderQuickAddPreview();
  if (!quickSelectEl) {
    return;
  }

  const hasKnownEntries = Boolean(state.savedItems.length || state.historyQuickItems.length);
  const groups = quickEntryOptionGroups();
  const options = flattenQuickPickerGroups(groups);

  quickSelectEl.innerHTML = '';

  if (state.quickEntriesLoading && !hasKnownEntries) {
    quickSelectEl.append(new Option('Loading quick entries...', ''));
    quickSelectEl.disabled = true;
    return;
  }
  if (state.quickEntriesError && !hasKnownEntries) {
    quickSelectEl.append(new Option('Quick entries unavailable', ''));
    quickSelectEl.disabled = true;
    return;
  }
  if (!hasKnownEntries) {
    quickSelectEl.append(new Option('No quick add history yet', ''));
    quickSelectEl.disabled = true;
    return;
  }
  if (!options.length) {
    quickSelectEl.append(new Option(message || (state.quickSearchText.trim() ? 'No matching quick entries' : state.quickSourceFilter === 'saved' ? 'No saved quick entries' : 'No recent quick entries'), ''));
    quickSelectEl.disabled = true;
    return;
  }

  for (const group of groups) {
    const groupEl = document.createElement('optgroup');
    groupEl.label = group.label;
    for (const option of group.items) {
      const optionEl = document.createElement('option');
      optionEl.value = option.key;
      optionEl.textContent = option.label;
      groupEl.appendChild(optionEl);
    }
    quickSelectEl.appendChild(groupEl);
  }
  quickSelectEl.disabled = false;
  quickSelectEl.value = state.quickSelectedKey;
}


function quickAddById(savedItemId) {
  return postQuickAdd('/api/quick-add', {
    savedItemId,
    multiplier: Number(quickMultiplierEl.value || 1),
    consumedAt: mealConsumedAt()
  });
}

function quickAddByTemplate(template) {
  const multiplier = Number(quickMultiplierEl.value || 1);
  const consumedAt = mealConsumedAt();
  const components = savedItemComponents(template);
  if (components.length) {
    return postQuickAdd('/api/entries/bulk', {
      consumedAt,
      items: components.map((component) => ({
        itemName: component.itemName || component.name || 'Item',
        quantity: Number(component.quantity || 0),
        unit: component.unit || 'serving',
        calories: Number(component.calories || 0),
        protein: Number(component.protein || 0),
        carbs: Number(component.carbs || 0),
        fiber: scaledFiber(component.fiber),
        fat: Number(component.fat || 0),
        consumedAt,
        source: 'quick_add',
        sourceDetail: template.savedItemId ? `saved_item:${template.savedItemId}` : 'recent_history'
      })),
      mealName: template.name || 'Meal',
      mealQuantity: Math.max(Number(template.quantity || 1) * multiplier, 0.0001),
      mealUnit: template.unit || 'serving',
      itemsAreMealUnit: true,
      source: 'quick_add',
      sourceDetail: template.savedItemId ? `saved_item:${template.savedItemId}` : 'recent_history'
    });
  }

  return postQuickAdd('/api/entries/bulk', {
    consumedAt,
    items: [
      {
        itemName: template.name,
        quantity: Number(template.quantity || 0) * multiplier,
        unit: template.unit || 'serving',
        calories: Number(template.calories || 0) * multiplier,
        protein: Number(template.protein || 0) * multiplier,
        carbs: Number(template.carbs || 0) * multiplier,
        fiber: scaledFiber(template.fiber, multiplier),
        fat: Number(template.fat || 0) * multiplier,
        consumedAt,
        source: 'quick_add',
        sourceDetail: template.savedItemId ? `saved_item:${template.savedItemId}` : 'recent_history'
      }
    ]
  });
}

function buildHistoryQuickItems(entries, savedItems) {
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - 7);
  cutoff.setHours(0, 0, 0, 0);

  const savedSignatures = new Set(
    (savedItems || []).map((item) =>
      [
        String(item.name || '').trim().toLowerCase(),
        String(item.unit || 'serving').trim().toLowerCase(),
        Number(item.quantity || 0).toFixed(3),
        Number(item.calories || 0).toFixed(3),
        Number(item.protein || 0).toFixed(3),
        Number(item.carbs || 0).toFixed(3),
        Number(item.fat || 0).toFixed(3)
      ].join('|')
    )
  );

  const historyBySignature = new Map();
  for (const entry of entries || []) {
    if (new Date(entry.consumedAt) < cutoff) {
      continue;
    }
    const signature = [
      String(entry.itemName || '').trim().toLowerCase(),
      String(entry.unit || 'serving').trim().toLowerCase(),
      Number(entry.quantity || 0).toFixed(3),
      Number(entry.calories || 0).toFixed(3),
      Number(entry.protein || 0).toFixed(3),
      Number(entry.carbs || 0).toFixed(3),
      Number(entry.fat || 0).toFixed(3)
    ].join('|');
    if (savedSignatures.has(signature)) {
      continue;
    }
    const existing = historyBySignature.get(signature);
    if (existing) {
      if (new Date(entry.consumedAt).getTime() > new Date(existing.lastUsedAt).getTime()) {
        existing.lastUsedAt = entry.consumedAt;
      }
      continue;
    }
    historyBySignature.set(signature, {
      type: 'entry',
      key: 'entry:' + encodeURIComponent(signature),
      name: entry.itemName,
      quantity: Number(entry.quantity || 0),
      unit: entry.unit || 'serving',
      calories: Number(entry.calories || 0),
      protein: Number(entry.protein || 0),
      carbs: Number(entry.carbs || 0),
      fiber: scaledFiber(entry.fiber),
      fat: Number(entry.fat || 0),
      lastUsedAt: entry.consumedAt
    });
  }

  return Array.from(historyBySignature.values())
    .sort((a, b) => new Date(b.lastUsedAt || 0).getTime() - new Date(a.lastUsedAt || 0).getTime());
}


function renderSavedItems() {
  const selectedBefore = state.quickSelectedKey;

  if (state.quickEntriesLoading && !state.savedItems.length && !state.historyQuickItems.length) {
    state.quickSelectedKey = '';
    quickAddBtnEl.disabled = true;
    quickEditToggleBtnEl.disabled = true;
    renderQuickEntrySelect();
    return;
  }

  if (state.quickEntriesError && !state.savedItems.length && !state.historyQuickItems.length) {
    state.quickSelectedKey = '';
    quickAddBtnEl.disabled = true;
    quickEditToggleBtnEl.disabled = true;
    renderQuickEntrySelect();
    return;
  }

  if (!state.savedItems.length && !state.historyQuickItems.length) {
    state.quickSelectedKey = '';
    quickAddBtnEl.disabled = true;
    quickEditToggleBtnEl.disabled = true;
    renderQuickEntrySelect();
    return;
  }

  const allOptions = flattenQuickPickerGroups(quickEntryOptionGroups());
  const selectedOption = allOptions.find((option) => option.key === selectedBefore) || allOptions[0] || null;
  state.quickSelectedKey = selectedOption ? selectedOption.key : '';

  renderQuickEntrySelect();
  const selectedTemplate = getSelectedQuickTemplate();
  quickAddBtnEl.disabled = state.quickAddBusy || !quickAddPortion(selectedTemplate, quickMultiplierEl.value);
  quickEditToggleBtnEl.disabled = state.quickAddBusy || !selectedTemplate;
}

function renderMacroCard(entry) {
  const checked = state.selectedEntryIds.has(entry.id) ? 'checked' : '';
  const inGroup = Boolean(entry.mealGroup);
  const timeStr = new Date(entry.consumedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const entryId = safeId(entry.id);
  const mealGroup = escapeAttr(entry.mealGroup || '');
  const qualityChips = renderNutritionQualityChips(entry);
  return `
    <div class="macro-card" data-entry-id="${entryId}">
      <div class="macro-card-check"><input type="checkbox" class="entry-checkbox" data-entry-id="${entryId}" ${inGroup ? `data-in-group="1" data-meal-group="${mealGroup}"` : ''} ${checked} /></div>
      <div class="macro-card-body" data-edit-entry-id="${entryId}">
        <div class="macro-card-title">${escapeHtml(entry.itemName)}</div>
        <div class="entry-card-chips">
          <span class="entry-card-chip">${fmtNumber(entry.quantity)} ${escapeHtml(entry.unit || '')}</span>
          <span class="entry-card-chip entry-card-chip--accent">${fmtNumber(entry.calories)} cal</span>
          <span class="entry-card-chip">${fmtNumber(entry.protein)}g protein</span>
          <span class="entry-card-chip">${fmtNumber(entry.carbs)}g carbs</span>
          <span class="entry-card-chip">${fmtNumber(entry.fat)}g fat</span><span class="entry-card-chip">${fiberText(entry.fiber)}</span>
          ${qualityChips}
        </div>
      </div>
      <div class="macro-card-time">${timeStr}</div>
    </div>
  `;
}

function nutritionSourceLabel(source) {
  const labels = {
    manual: 'Manual',
    ai_text: 'AI parse',
    ai_photo: 'Photo parse',
    barcode: 'Barcode',
    quick_add: 'Quick Add',
    copy_day: 'Copied',
    starter_template: 'Starter',
    manual_correction: 'Corrected',
    food_correction: 'Remembered'
  };
  return labels[source] || 'Manual';
}

function renderNutritionQualityChips(entry) {
  const source = String(entry?.source || 'manual');
  const chips = [];
  if (source && source !== 'manual') {
    chips.push(`<span class="entry-card-chip entry-card-chip--source">${escapeHtml(nutritionSourceLabel(source))}</span>`);
  }
  if (entry?.needsReview) {
    chips.push('<span class="entry-card-chip entry-card-chip--review">Review</span>');
  }
  return chips.join('');
}

function renderMealQualityChips(entries) {
  const rows = Array.isArray(entries) ? entries : [];
  if (!rows.length) {
    return '';
  }
  if (rows.some((entry) => entry?.needsReview)) {
    return '<span class="entry-card-chip entry-card-chip--review">Review</span>';
  }
  const source = rows.find((entry) => entry?.source && entry.source !== 'manual')?.source;
  if (!source) {
    return '';
  }
  return `<span class="entry-card-chip entry-card-chip--source">${escapeHtml(nutritionSourceLabel(source))}</span>`;
}

function renderEditRowMobile(entry) {
  const consumedAtValue = isoToLocalInputValue(entry.consumedAt);
  const entryId = safeId(entry.id);
  return `
    <td data-label="Edit" colspan="8">
      <table class="edit-vertical-table">
        <tbody>
          <tr><th>Item</th><td><input data-field="itemName" value="${escapeAttr(entry.itemName)}" /></td></tr>
          <tr><th>Quantity</th><td><input type="number" step="0.1" data-field="quantity" value="${escapeAttr(entry.quantity)}" data-base-quantity="${escapeAttr(entry.quantity)}" data-base-calories="${escapeAttr(entry.calories)}" data-base-protein="${escapeAttr(entry.protein)}" data-base-carbs="${escapeAttr(entry.carbs)}" data-base-fat="${escapeAttr(entry.fat)}" /></td></tr>
          <tr><th>Unit</th><td><input data-field="unit" value="${escapeAttr(entry.unit || '')}" /></td></tr>
          <tr><th>Calories</th><td><input type="number" step="0.1" data-field="calories" value="${escapeAttr(entry.calories)}" /></td></tr>
          <tr><th>Protein</th><td><input type="number" step="0.1" data-field="protein" value="${escapeAttr(entry.protein)}" /></td></tr>
          <tr><th>Carbs</th><td><input type="number" step="0.1" data-field="carbs" value="${escapeAttr(entry.carbs)}" /></td></tr>
          <tr><th>Fat</th><td><input type="number" step="0.1" data-field="fat" value="${escapeAttr(entry.fat)}" /></td></tr>
          <tr><th>Time</th><td><input type="datetime-local" data-field="consumedAt" value="${escapeAttr(consumedAtValue)}" /></td></tr>
          <tr>
            <th>Actions</th>
            <td>
              <div class="edit-vertical-actions">
                <button type="button" class="btn-success table-action-btn" data-action="save" data-id="${entryId}">Save</button>
                <button type="button" class="btn-warning table-action-btn" data-action="cancel" data-id="${entryId}">Cancel</button>
                <button type="button" class="btn-danger table-action-btn" data-action="delete" data-id="${entryId}">Delete</button>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </td>
  `;
}

function renderEditRow(entry) {
  return renderEditRowMobile(entry);
}

function formatScaledMacroValue(value) {
  if (!Number.isFinite(value)) {
    return '0';
  }
  return (Math.round(value * 100) / 100).toString();
}

function updateTrendLegend(average, hasAverage, targetValue, hasTarget, unit) {
  if (trendAverageValueEl) {
    trendAverageValueEl.textContent = hasAverage ? `${fmtNumber(average)} ${unit}` : '—';
  }
  if (trendTargetValueEl) {
    trendTargetValueEl.textContent = hasTarget ? `${fmtNumber(targetValue)} ${unit}` : 'none';
  }
}

function syncEditMacrosWithQuantity(row, quantityInput) {
  if (!row || !quantityInput) {
    return;
  }

  const nextQuantity = Number(quantityInput.value || 0);
  const baseQuantity = Number(quantityInput.dataset.baseQuantity || 0);
  if (!Number.isFinite(nextQuantity) || nextQuantity < 0 || !Number.isFinite(baseQuantity) || baseQuantity <= 0) {
    return;
  }

  const factor = nextQuantity / baseQuantity;
  const macroFields = ['calories', 'protein', 'carbs', 'fat'];
  for (const field of macroFields) {
    const input = row.querySelector(`[data-field="${field}"]`);
    if (!(input instanceof HTMLInputElement)) {
      continue;
    }
    const baseValue = Number(quantityInput.dataset[`base${field.charAt(0).toUpperCase()}${field.slice(1)}`] || 0);
    input.value = formatScaledMacroValue(baseValue * factor);
  }
}

function macroTrendDays(period) {
  return period === 'annual' ? 365 : period === 'monthly' ? 30 : 7;
}

// Trend windows end yesterday so an in-progress today doesn't count against
// coverage; once today is marked complete, the window rolls forward to include it.
function macroTrendEndDay(dailyTotals, today = getLocalIsoDay()) {
  const todayRow = (dailyTotals || []).find(row => row?.day === today);
  return todayRow?.completeness?.state === 'complete' ? today : shiftIsoDay(today, -1);
}

function macroTrendWindowRows(dailyTotals, period, endDay = macroTrendEndDay(dailyTotals)) {
  const firstDay = shiftIsoDay(endDay, 1 - macroTrendDays(period));
  return (dailyTotals || []).filter(row => row?.day >= firstDay && row.day <= endDay);
}

function completedMacroTrendRows(dailyTotals, period, endDay = macroTrendEndDay(dailyTotals), macro = null) {
  return macroTrendWindowRows(dailyTotals, period, endDay)
    .filter(row => row?.completeness?.state === 'complete' && (macro !== 'fiber' || row.fiber != null));
}

function buildTrendPoints(dailyTotals, period, baseIsoDay) {
  const dayMap = new Map();
  for (const dt of completedMacroTrendRows(dailyTotals, period, baseIsoDay, state.selectedTrendMacro)) {
    dayMap.set(dt.day, Number(dt[state.selectedTrendMacro] || 0));
  }
  const macro = state.selectedTrendMacro;
  const targetForDay = (day) => {
    const target = Number(targetsForDay(day)?.[macro] || 0);
    return Number.isFinite(target) && target > 0 ? target : 0;
  };

  if (period === 'annual') {
    const points = [];
    for (let w = 52; w >= 0; w -= 1) {
      const weekEndDay = shiftIsoDay(baseIsoDay, -w * 7);
      const weekStartDay = w === 52 ? weekEndDay : shiftIsoDay(weekEndDay, -6);
      const bucketDays = w === 52 ? 1 : 7;
      let total = 0;
      let daysWithData = 0;
      let targetTotal = 0;
      for (let d = 0; d < bucketDays; d += 1) {
        const day = shiftIsoDay(weekStartDay, d);
        if (dayMap.has(day)) {
          total += dayMap.get(day);
          daysWithData += 1;
        }
        targetTotal += targetForDay(day);
      }
      const hasData = daysWithData > 0;
      const value = hasData ? total / daysWithData : 0;
      const targetValue = targetTotal / bucketDays;
      const startDate = fromIsoDayLocal(weekStartDay);
      const label = 'Week of ' + startDate.toLocaleDateString([], { month: 'short', day: 'numeric' });
      points.push({ day: weekStartDay, label, value, targetValue, hasData });
    }
    return points;
  }

  const numDays = period === 'monthly' ? 30 : 7;
  const points = [];
  for (let i = numDays - 1; i >= 0; i -= 1) {
    const day = shiftIsoDay(baseIsoDay, -i);
    points.push({ day, value: dayMap.get(day) || 0, targetValue: targetForDay(day), hasData: dayMap.has(day) });
  }
  return points;
}

function spacedAxisLabels(labels, measureText, gap = 8) {
  const selected = [];
  for (const [index, label] of labels.entries()) {
    const width = measureText(label.text);
    const left = label.x - (label.align === 'right' ? width : label.align === 'left' ? 0 : width / 2);
    const candidate = { ...label, left, right: left + width };
    // Reserve the final date even when the preceding label crowds it.
    if (index === labels.length - 1) {
      while (selected.length && left < selected[selected.length - 1].right + gap) selected.pop();
    }
    if (!selected.length || left >= selected[selected.length - 1].right + gap) selected.push(candidate);
  }
  return selected;
}

function drawTrend(dailyTotals, baseIsoDay = macroTrendEndDay(dailyTotals)) {
  if (!trendCanvasEl) {
    return;
  }
  const period = state.macroSnapshotPeriod || 'weekly';
  const completedRows = completedMacroTrendRows(dailyTotals, period, baseIsoDay, state.selectedTrendMacro);
  trendCanvasEl.hidden = completedRows.length === 0;
  if (trendEmptyStateEl) {
    trendEmptyStateEl.hidden = completedRows.length > 0;
    trendEmptyStateEl.textContent = state.selectedTrendMacro === 'fiber'
      ? 'No completed days with full fiber data. Unknown fiber is excluded.'
      : 'No completed days in this period. Mark a day complete to include it in trends.';
  }
  hideTrendTooltip();
  const targetLineColor = 'rgba(255, 202, 40, 0.95)';
  const averageLineColor = 'rgba(5, 255, 161, 0.95)';
  const cssWidth = Math.max(1, Math.floor(trendCanvasEl.clientWidth || 0));
  const cssHeight = 120;
  if (cssWidth > 0 && (trendCanvasEl.width !== cssWidth || trendCanvasEl.height !== cssHeight)) {
    trendCanvasEl.width = cssWidth;
    trendCanvasEl.height = cssHeight;
  }

  const ctx = trendCanvasEl.getContext('2d');
  const w = trendCanvasEl.width;
  const h = trendCanvasEl.height;
  ctx.clearRect(0, 0, w, h);

  const points = buildTrendPoints(dailyTotals, period, baseIsoDay);

  const targetValues = points.map((p) => Number(p.targetValue || 0)).filter((value) => Number.isFinite(value) && value > 0);
  const max = Math.max(...points.map((p) => p.value), ...targetValues, 1);
  const min = Math.min(...points.map((p) => p.value), 0);
  const range = Math.max(max - min, 1);
  const trendMacro = getTrendMacroConfig();

  const tickCount = 4;
  const tickLabels = Array.from({ length: tickCount + 1 }, (_, i) => fmtNumber(max - (i / tickCount) * range));
  ctx.save();
  ctx.font = '11px system-ui, -apple-system, sans-serif';
  const widestTick = Math.max(...tickLabels.map((label) => ctx.measureText(label).width));
  ctx.restore();
  const padX = Math.max(34, Math.ceil(widestTick) + 10);
  const padRight = 34;
  const padY = 14;
  const xLabelH = period !== 'weekly' ? 14 : 0;
  const usableW = w - padX - padRight;
  const usableH = h - padY * 2 - xLabelH;

  const coords = points.map((p, i) => {
    const x = padX + (i / (points.length - 1)) * usableW;
    const y = padY + ((max - p.value) / range) * usableH;
    return { ...p, x, y };
  });

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, 'rgba(0,207,255,0.28)');
  grad.addColorStop(1, 'rgba(0,207,255,0.02)');

  if (targetValues.length) {
    ctx.save();
    ctx.beginPath();
    ctx.setLineDash([5, 4]);
    let startedTargetLine = false;
    for (let i = 0; i < coords.length; i += 1) {
      const pointTarget = Number(coords[i].targetValue || 0);
      if (!Number.isFinite(pointTarget) || pointTarget <= 0) {
        startedTargetLine = false;
        continue;
      }
      const targetY = padY + ((max - pointTarget) / range) * usableH;
      if (!startedTargetLine) {
        ctx.moveTo(coords[i].x, targetY);
        startedTargetLine = true;
      } else {
        ctx.lineTo(coords[i].x, targetY);
      }
    }
    ctx.strokeStyle = targetLineColor;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // Missing, partial and unknown dates have no point; never draw them at zero.
  const dataCoords = coords.filter(point => point.hasData);
  if (dataCoords.length) {
    ctx.beginPath();
    ctx.moveTo(dataCoords[0].x, dataCoords[0].y);
    for (const point of dataCoords.slice(1)) ctx.lineTo(point.x, point.y);
    ctx.lineTo(dataCoords.at(-1).x, h - padY - xLabelH + 4);
    ctx.lineTo(dataCoords[0].x, h - padY - xLabelH + 4);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.shadowBlur = 14;
    ctx.shadowColor = 'rgba(0, 207, 255, 0.75)';
    ctx.beginPath();
    ctx.moveTo(dataCoords[0].x, dataCoords[0].y);
    for (const point of dataCoords.slice(1)) ctx.lineTo(point.x, point.y);
    ctx.strokeStyle = '#00cfff';
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.fillStyle = '#00cfff';
    for (const point of dataCoords) {
      ctx.beginPath();
      ctx.arc(point.x, point.y, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.shadowBlur = 0;
  }

  // Average completed days, not weekly bucket averages, so every day has equal weight.
  let average = 0;
  let hasAverage = false;
  const trendSource = completedRows;
  if (trendSource.length >= 1) {
    hasAverage = true;
    average = trendSource.reduce((sum, row) => sum + Number(row[state.selectedTrendMacro] || 0), 0) / trendSource.length;
    const avgY = padY + ((max - average) / range) * usableH;

    ctx.save();
    ctx.shadowBlur = 10;
    ctx.shadowColor = 'rgba(5, 255, 161, 0.8)';
    ctx.beginPath();
    ctx.setLineDash([5, 4]);
    ctx.moveTo(padX, avgY);
    ctx.lineTo(w - padRight, avgY);
    ctx.strokeStyle = averageLineColor;
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }
  const avgTargetValue = targetValues.length
    ? targetValues.reduce((sum, value) => sum + value, 0) / targetValues.length
    : 0;
  updateTrendLegend(average, hasAverage, avgTargetValue, targetValues.length > 0, trendMacro.unit);

  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
  ctx.fillStyle = 'rgba(160, 180, 204, 0.85)';
  ctx.lineWidth = 1;
  ctx.font = '11px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';

  for (let i = 0; i <= tickCount; i += 1) {
    const ratio = i / tickCount;
    const y = padY + ratio * usableH;
    ctx.beginPath();
    ctx.moveTo(padX, y);
    ctx.lineTo(w - padRight, y);
    ctx.stroke();
    ctx.fillText(tickLabels[i], padX - 6, y);
  }

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
  ctx.beginPath();
  ctx.moveTo(padX, padY);
  ctx.lineTo(padX, h - padY - xLabelH);
  ctx.stroke();
  ctx.restore();

  // X-axis date labels for monthly and annual views.
  if (period !== 'weekly' && points.length > 0) {
    ctx.save();
    ctx.fillStyle = 'rgba(160, 180, 204, 0.65)';
    ctx.font = '10px system-ui, -apple-system, sans-serif';
    ctx.textBaseline = 'bottom';
    const labelY = h - 2;

    if (period === 'monthly') {
      const fmtShort = (d) => d.toLocaleDateString([], { month: 'short', day: 'numeric' });
      ctx.textAlign = 'left';
      ctx.fillText(fmtShort(fromIsoDayLocal(points[0].day)), padX + 2, labelY);
      ctx.textAlign = 'right';
      ctx.fillText(fmtShort(fromIsoDayLocal(points[points.length - 1].day)), w - padRight - 2, labelY);
    } else {
      // Annual: candidates stay at the first weekly point of each month. Thin
      // only their labels to fit the canvas; every data point keeps its tooltip.
      const monthLabels = [];
      let lastMonthShown = -1;
      for (let i = 0; i < points.length; i += 1) {
        const d = fromIsoDayLocal(points[i].day);
        const month = d.getMonth();
        if (month !== lastMonthShown) {
          lastMonthShown = month;
          const x = padX + (i / (points.length - 1)) * usableW;
          monthLabels.push({ text: d.toLocaleDateString([], { month: 'short' }), x, align: i === 0 ? 'left' : 'center' });
        }
      }
      monthLabels[monthLabels.length - 1].align = 'right';
      for (const label of spacedAxisLabels(monthLabels, (text) => ctx.measureText(text).width)) {
        ctx.textAlign = label.align;
        ctx.fillText(label.text, label.x, labelY);
      }
    }
    ctx.restore();
  }

  trendPointCoords = dataCoords;
  const periodLabel = period === 'annual' ? '365-day' : period === 'monthly' ? '30-day' : '7-day';
  trendCanvasEl.setAttribute('aria-label', `${periodLabel} ${trendMacro.label.toLowerCase()} trend, completed days only`);
  bindTrendInteractions();
}

function bindTrendResize() {
  if (trendResizeBound) {
    return;
  }

  window.addEventListener('resize', () => {
    if (!state.macroDailyTotals) {
      return;
    }
    drawTrend(state.macroDailyTotals);
  });

  trendResizeBound = true;
}

function syncTrendMacroCards() {
  for (const card of trendMacroCards) {
    const isActive = card.dataset.trendMacro === state.selectedTrendMacro;
    card.classList.toggle('is-active', isActive);
    card.setAttribute('aria-pressed', isActive ? 'true' : 'false');
  }
}

function setTrendMacro(macro) {
  const allowed = new Set(['calories', 'protein', 'carbs', 'fat', 'fiber']);
  if (!allowed.has(macro) || state.selectedTrendMacro === macro) {
    return;
  }
  state.selectedTrendMacro = macro;
  syncTrendMacroCards();
  hideTrendTooltip();
  if (state.macroDailyTotals) {
    drawTrend(state.macroDailyTotals);
  }
}

function bindTrendMacroCards() {
  if (trendMacroBound) {
    return;
  }

  for (const card of trendMacroCards) {
    card.addEventListener('click', () => {
      setTrendMacro(card.dataset.trendMacro || '');
    });
    card.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') {
        return;
      }
      event.preventDefault();
      setTrendMacro(card.dataset.trendMacro || '');
    });
  }

  syncTrendMacroCards();
  trendMacroBound = true;
}

const PERIOD_HEADING = {
  weekly: 'Weekly Snapshot',
  monthly: 'Monthly Snapshot',
  annual: 'Annual Snapshot'
};

let snapshotToggleBound = false;

function syncPeriodToggle(toggleEl, period) {
  if (!toggleEl) {
    return;
  }
  for (const btn of toggleEl.querySelectorAll('.period-btn')) {
    const active = btn.dataset.period === period;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
  }
}

let macroSnapshotRequestRevision = 0;

async function refreshMacroSnapshotData() {
  const requestRevision = ++macroSnapshotRequestRevision;
  const periodToScope = { weekly: 'week', monthly: 'month', annual: 'year' };
  const scope = periodToScope[state.macroSnapshotPeriod] || 'week';
  try {
    const data = await api(`/api/daily-totals?scope=${scope}&tz=${encodeURIComponent(getTimezone())}`);
    if (requestRevision !== macroSnapshotRequestRevision) return;
    state.macroDailyTotals = data.dailyTotals || [];
    cacheDayCompletenessRows(state.macroDailyTotals);
    if (data.targets) {
      state.dashboardData.targets = data.targets;
    }
    if (data.targetHistory) {
      setMacroTargetHistory(data.targetHistory);
    }
    drawTrend(state.macroDailyTotals);
    renderSnapshotStats(state.macroDailyTotals, state.dashboardData.targets);
    renderAllCoachSlots();
  } catch (error) {
    if (requestRevision !== macroSnapshotRequestRevision) return;
    console.error('Failed to refresh macro snapshot:', error);
  }
}

function bindSnapshotToggles() {
  if (snapshotToggleBound) {
    return;
  }

  if (macroPeriodToggleEl) {
    for (const btn of macroPeriodToggleEl.querySelectorAll('.period-btn')) {
      btn.addEventListener('click', async () => {
        const period = btn.dataset.period;
        if (!period || period === state.macroSnapshotPeriod) {
          return;
        }
        state.macroSnapshotPeriod = period;
        syncPeriodToggle(macroPeriodToggleEl, period);
        if (macroSnapshotHeadingEl) {
          macroSnapshotHeadingEl.textContent = PERIOD_HEADING[period] || 'Snapshot';
        }
        hideTrendTooltip();
        await refreshMacroSnapshotData();
      });
    }
  }

  if (weightPeriodToggleEl) {
    for (const btn of weightPeriodToggleEl.querySelectorAll('.period-btn')) {
      btn.addEventListener('click', async () => {
        const period = btn.dataset.period;
        if (!period || period === state.weightSnapshotPeriod) {
          return;
        }
        state.weightSnapshotPeriod = period;
        syncPeriodToggle(weightPeriodToggleEl, period);
        if (weightSnapshotHeadingEl) {
          weightSnapshotHeadingEl.textContent = PERIOD_HEADING[period] || 'Snapshot';
        }
        await refreshWeightData();
      });
    }
  }

  if (workoutPeriodToggleEl) {
    for (const btn of workoutPeriodToggleEl.querySelectorAll('.period-btn')) {
      btn.addEventListener('click', async () => {
        const period = btn.dataset.period;
        if (!period || period === state.workoutSnapshotPeriod) {
          return;
        }
        state.workoutSnapshotPeriod = period;
        syncPeriodToggle(workoutPeriodToggleEl, period);
        if (workoutSnapshotHeadingEl) {
          workoutSnapshotHeadingEl.textContent = PERIOD_HEADING[period] || 'Snapshot';
        }
        await refreshWorkoutData();
      });
    }
  }

  snapshotToggleBound = true;
}

function renderSnapshotStats(dailyTotals, targets) {
  const period = state.macroSnapshotPeriod || 'weekly';
  const numDays = macroTrendDays(period);
  const periodLabel = `${numDays} days`;

  const allRows = macroTrendWindowRows(dailyTotals, period);
  const eligibleRows = allRows.filter((row) => row?.completeness?.state === 'complete');
  const daysWithData = eligibleRows.length;
  const partialDays = allRows.filter((row) => row?.completeness?.state === 'partial').length;
  const unknownDays = Math.max(
    0,
    numDays - daysWithData - partialDays
  );
  setText(trendCoverageCountEl, `${daysWithData} of ${numDays} days complete`);
  setText(trendCoverageDetailEl, `${partialDays} partial · ${unknownDays} unmarked`);
  if (trendCoverageProgressEl) {
    trendCoverageProgressEl.max = numDays;
    trendCoverageProgressEl.value = daysWithData;
    trendCoverageProgressEl.setAttribute('aria-valuetext', `${daysWithData} of ${numDays} days complete`);
  }
  let avgCalories = 0;
  let avgProtein = 0;
  let avgCarbs = 0;
  let avgFat = 0;
  if (daysWithData > 0) {
    for (const dt of eligibleRows) {
      avgCalories += dt.calories;
      avgProtein += dt.protein;
      avgCarbs += dt.carbs;
      avgFat += dt.fat;
    }
    avgCalories /= daysWithData;
    avgProtein /= daysWithData;
    avgCarbs /= daysWithData;
    avgFat /= daysWithData;
  }

  setText(avgCaloriesEl, daysWithData ? fmtNumber(avgCalories) : '—');
  setText(avgProteinEl, daysWithData ? `${fmtNumber(avgProtein)}g` : '—');
  setText(avgCarbsEl, daysWithData ? `${fmtNumber(avgCarbs)}g` : '—');
  setText(avgFatEl, daysWithData ? `${fmtNumber(avgFat)}g` : '—');
  const fiberRows = eligibleRows.filter(row => row.fiber != null);
  setText(document.getElementById('avg-fiber'), fiberRows.length
    ? `${fmtNumber(fiberRows.reduce((sum, row) => sum + Number(row.fiber), 0) / fiberRows.length)}g` : '—');
  const fiberGoal = Number(averageTargetsForRows(fiberRows, targets || {}).fiber || 0);
  setText(document.getElementById('avg-fiber-target'), fiberGoal > 0 ? `Target: ${fmtNumber(fiberGoal)} g` : 'Target: none');
  setText(document.getElementById('weekly-fiber'), fiberRows.length
    ? `Fiber: ${fmtNumber(fiberRows.reduce((sum, row) => sum + Number(row.fiber), 0) / fiberRows.length)} g/day · ${fiberRows.length}/${daysWithData} complete days have full fiber coverage`
    : 'Fiber: no complete days with full fiber coverage');
  const effectiveTargets = averageTargetsForRows(eligibleRows, targets || {});
  renderWeeklyTargets(
    { calories: avgCalories, protein: avgProtein, carbs: avgCarbs, fat: avgFat },
    effectiveTargets,
    daysWithData > 0
  );
  setText(
    weeklyAvgNoteEl,
    daysWithData > 0
      ? `Based on ${daysWithData} explicitly complete day${daysWithData === 1 ? '' : 's'} in the last ${periodLabel}; ${partialDays} partial and ${unknownDays} unknown day${unknownDays === 1 ? '' : 's'} excluded.`
      : `No explicitly complete nutrition days in the last ${periodLabel}; partial and unknown days are excluded from averages.`
  );
}

function renderDashboard(data) {
  const compactMobile = isCompactMobileView();
  setSleepTargetFromTargets(data.targets || {});
  cacheDayCompletenessRows([
    data.currentDayTotals,
    ...(data.previousDays || []),
    ...(state.macroDailyTotals || [])
  ]);

  if (state.macroDailyTotals) {
    drawTrend(state.macroDailyTotals);
    renderSnapshotStats(state.macroDailyTotals, data.targets);
  }

  const baseDay = getLocalIsoDay();
  if (!state.selectedEntriesDay) {
    state.selectedEntriesDay = baseDay;
  }
  if (state.selectedEntriesDay > baseDay) {
    state.selectedEntriesDay = baseDay;
  }

  if (entriesDayLabelEl) {
    entriesDayLabelEl.textContent = formatIsoDayLabel(state.selectedEntriesDay);
  }
  if (entriesNextDayBtnEl) {
    entriesNextDayBtnEl.disabled = state.selectedEntriesDay >= baseDay;
  }
  if (entriesTodayBtnEl) {
    entriesTodayBtnEl.hidden = state.selectedEntriesDay === baseDay;
  }
  renderSelectedDayCompleteness();

  const selectedLog = selectedEntriesLog();
  const dayItems = (selectedLog ? (selectedLog.loaded ? selectedLog.entries : []) : data.entries)
    .filter((entry) => getLocalIsoDay(entry.consumedAt) === state.selectedEntriesDay)
    .sort((a, b) => new Date(b.consumedAt).getTime() - new Date(a.consumedAt).getTime());
  const dayTotals = selectedLog?.totals || dayItems.reduce((acc, entry) => {
    acc.calories += Number(entry.calories || 0);
    acc.protein += Number(entry.protein || 0);
    acc.carbs += Number(entry.carbs || 0);
    acc.fat += Number(entry.fat || 0);
    return acc;
  }, { calories: 0, protein: 0, carbs: 0, fat: 0 });

  const totalsKnown = !selectedLog || Boolean(selectedLog.totals);
  setText(todayCaloriesEl, totalsKnown ? fmtNumber(dayTotals.calories) : '—');
  setText(todayProteinEl, totalsKnown ? `${fmtNumber(dayTotals.protein)}g` : '—');
  setText(todayCarbsEl, totalsKnown ? `${fmtNumber(dayTotals.carbs)}g` : '—');
  setText(todayFatEl, totalsKnown ? `${fmtNumber(dayTotals.fat)}g` : '—');
  renderMacroTargets(totalsKnown ? dayTotals : {}, selectedLog?.targets || data.targets || {});
  const fiberDay = selectedLog?.totals || [data.currentDayTotals, ...(data.previousDays || [])].find(row => row?.day === state.selectedEntriesDay);
  const fiberTarget = Number((selectedLog?.targets || data.targets)?.fiber || 0);
  const fiberKnown = Number(fiberDay?.fiberKnownCount || 0);
  const fiberCount = Number(fiberDay?.fiberItemCount || 0);
  setText(document.getElementById('daily-fiber'), fiberDay?.fiber != null
    ? `${fmtNumber(fiberDay.fiber)} g fiber` : fiberCount ? `${fmtNumber(fiberDay?.fiberKnownGrams || 0)} g known fiber · partial` : 'Fiber unknown');
  setText(document.getElementById('daily-fiber-detail'), `${fiberKnown}/${fiberCount} foods have fiber data${fiberTarget > 0 ? ` · Goal: ${fmtNumber(fiberTarget)} g` : ' · Set a fiber goal in Edit targets'}`);
  renderCoachForPage('macros');


  entriesByDayEl.innerHTML = '';
  if (!dayItems.length) {
    if (!selectedLog?.loading && !selectedLog?.error) entriesByDayEl.textContent = 'No entries for this day.';
    renderSelectedDayPaging();
    return;
  }

  // Edit meals link
  const editBar = document.createElement('div');
  editBar.className = 'macro-cards-header';
  editBar.innerHTML = `<a href="#" class="edit-items-link" data-edit-entries>${state.editingEntries ? '(done)' : '(edit meals)'}</a>`;
  entriesByDayEl.appendChild(editBar);

  const container = document.createElement('div');
  container.className = 'entry-cards';

  const rendered = new Set();
  for (const item of dayItems) {
    if (rendered.has(item.id)) continue;

    if (item.mealGroup) {
      const groupItems = dayItems.filter((e) => e.mealGroup === item.mealGroup);
      if (groupItems.every((e) => rendered.has(e.id))) continue;

      const totals = groupItems.reduce((acc, e) => {
        acc.calories += Number(e.calories || 0);
        acc.protein += Number(e.protein || 0);
        acc.carbs += Number(e.carbs || 0);
        acc.fat += Number(e.fat || 0);
        return acc;
      }, { calories: 0, protein: 0, carbs: 0, fat: 0 });

      const isExpanded = state.expandedMealGroups && state.expandedMealGroups.has(item.mealGroup);
      const timeStr = new Date(item.consumedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
      const mealQty = item.mealQuantity || 1;
      const mealUnit = item.mealUnit || 'serving';
      const mealGroupChecked = state.selectedMealGroups.has(item.mealGroup) ? 'checked' : '';
      const mealQualityChips = renderMealQualityChips(groupItems);

      let childrenHtml = '';
      for (const child of groupItems) {
        rendered.add(child.id);
        const childChecked = state.selectedEntryIds.has(child.id) ? 'checked' : '';
        const childId = safeId(child.id);
        const groupId = escapeAttr(item.mealGroup);
        const childGroupId = escapeAttr(child.mealGroup);
        const unitScale = mealQty > 0 ? mealQty : 1;
        const childQuantity = Number(child.quantity || 0) / unitScale;
        const childCalories = Number(child.calories || 0) / unitScale;
        const childProtein = Number(child.protein || 0) / unitScale;
        const childCarbs = Number(child.carbs || 0) / unitScale;
        const childFat = Number(child.fat || 0) / unitScale;
        childrenHtml += `
          <div class="macro-card-child" data-entry-id="${childId}" data-meal-group="${groupId}">
            <div class="macro-card-check"><input type="checkbox" class="entry-checkbox" data-entry-id="${childId}" data-in-group="1" data-meal-group="${childGroupId}" ${childChecked} /></div>
            <div class="macro-card-child-body" data-edit-entry-id="${childId}">
              <span class="macro-card-child-name">${escapeHtml(child.itemName)}</span>
              <span class="macro-card-child-detail">${fmtNumber(childQuantity)} ${escapeHtml(child.unit || '')} · ${fmtNumber(childCalories)} cal · ${fmtNumber(childProtein)}g protein · ${fmtNumber(childCarbs)}g carbs · ${fmtNumber(childFat)}g fat · ${fiberText(scaledFiber(child.fiber, 1 / unitScale))}</span>
            </div>
          </div>
        `;
      }

      const mealCard = document.createElement('div');
      mealCard.className = 'macro-card macro-card--meal' + (isExpanded ? ' expanded' : '');
      mealCard.dataset.mealGroup = item.mealGroup;
      const mealGroupAttr = escapeAttr(item.mealGroup);
      mealCard.innerHTML = `
        <div class="meal-group-header" data-meal-group="${mealGroupAttr}">
          <div class="macro-card-check"><input type="checkbox" class="meal-group-checkbox" data-meal-group="${mealGroupAttr}" ${mealGroupChecked} /></div>
          <div class="macro-card-toggle">${isExpanded ? '\u25BC' : '\u25B6'}</div>
          <div class="macro-card-body" data-edit-meal-group="${mealGroupAttr}">
            <div class="macro-card-title"><strong>${escapeHtml(item.mealName || 'Meal')}</strong></div>
            <div class="entry-card-chips">
              <span class="entry-card-chip">${fmtNumber(mealQty)} ${escapeHtml(mealUnit)}</span>
              <span class="entry-card-chip entry-card-chip--accent">${fmtNumber(totals.calories)} cal</span>
              <span class="entry-card-chip">${fmtNumber(totals.protein)}g protein</span>
              <span class="entry-card-chip">${fmtNumber(totals.carbs)}g carbs</span>
              <span class="entry-card-chip">${fmtNumber(totals.fat)}g fat</span>
              <span class="entry-card-chip">${fiberText(totalFiber(groupItems))}</span>
              ${mealQualityChips}
            </div>
          </div>
          <div class="macro-card-time">${timeStr}</div>
        </div>
        <div class="macro-card-children" ${isExpanded ? '' : 'style="display:none"'}>
          ${childrenHtml}
        </div>
      `;
      container.appendChild(mealCard);
    } else {
      rendered.add(item.id);
      const wrapper = document.createElement('div');
      wrapper.innerHTML = renderMacroCard(item);
      container.appendChild(wrapper.firstElementChild);
    }
  }

  entriesByDayEl.appendChild(container);
  renderSelectedDayPaging();

  renderSelectionActions();
}

function getSelectionMode() {
  if (state.selectedMealGroups.size > 0) return 'meals';
  if (state.selectedEntryIds.size > 0) {
    const entries = macroEntrySelectionRows();
    const anyInGroup = [...state.selectedEntryIds].some((id) => {
      const entry = entries.find((e) => e.id === id);
      return entry && entry.mealGroup;
    });
    return anyInGroup ? 'sub-items' : 'items';
  }
  return null;
}

function clearSelection() {
  state.selectedEntryIds.clear();
  state.selectedMealGroups.clear();
}

function renderSelectionActions() {
  let bar = document.getElementById('selection-action-bar');
  const mode = getSelectionMode();
  const entryCount = state.selectedEntryIds.size;
  const mealCount = state.selectedMealGroups.size;

  if (!mode) {
    if (bar) bar.remove();
    return;
  }

  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'selection-action-bar';
    bar.className = 'selection-action-bar';
    entriesByDayEl.appendChild(bar);
  }

  let html = '';

  if (mode === 'meals') {
    html += `<span class="selection-count">${mealCount} meal${mealCount > 1 ? 's' : ''} selected</span>`;
    html += '<button type="button" class="btn-danger table-action-btn" data-sel-action="delete-meal">Delete</button>';
    html += '<button type="button" class="btn-info table-action-btn" data-sel-action="split-meal">Split</button>';
  } else if (mode === 'sub-items') {
    html += `<span class="selection-count">${entryCount} item${entryCount > 1 ? 's' : ''} selected</span>`;
    html += '<button type="button" class="btn-danger table-action-btn" data-sel-action="delete-item">Delete</button>';
    html += '<button type="button" class="btn-info table-action-btn" data-sel-action="remove-from-meal">Remove</button>';
  } else {
    html += `<span class="selection-count">${entryCount} item${entryCount > 1 ? 's' : ''} selected</span>`;
    html += '<button type="button" class="btn-danger table-action-btn" data-sel-action="delete-item">Delete</button>';
    if (entryCount === 1) {
      html += '<button type="button" class="btn-info table-action-btn" data-sel-action="edit-item">Edit</button>';
    }
    if (entryCount >= 2) {
      html += '<button type="button" class="btn-success table-action-btn" data-sel-action="combine">Combine</button>';
    }
  }

  bar.innerHTML = html;
}

function toggleEditEntries() {
  state.editingEntries = !state.editingEntries;
  entriesByDayEl.classList.toggle('editing', state.editingEntries);
  entriesByDayEl.querySelectorAll('[data-edit-entries]').forEach(el => {
    el.textContent = state.editingEntries ? '(done)' : '(edit meals)';
  });
  if (!state.editingEntries) {
    clearSelection();
    renderSelectionActions();
  }
}

entriesByDayEl.addEventListener('click', (event) => {
  const editLink = event.target.closest('[data-edit-entries]');
  if (editLink) {
    event.preventDefault();
    toggleEditEntries();
    return;
  }

  // Pencil icon: edit individual entry
  const editEntryIcon = event.target.closest('[data-edit-entry-id]');
  if (editEntryIcon) {
    event.preventDefault();
    event.stopPropagation();
    const entryId = Number(editEntryIcon.dataset.editEntryId);
    const entries = macroEntrySelectionRows();
    const entry = entries.find((e) => e.id === entryId);
    if (!entry) return;
    showEntryModal(entry, {
      title: 'Edit Item',
      onSave: async (updated) => {
        try {
          await api(`/api/entries/${entryId}`, {
            method: 'PUT',
            body: JSON.stringify(updated)
          });
          setActionBanner('Entry updated.', 'success');
          await refreshDashboard();
        } catch (error) {
          setActionBanner(error.message, 'error');
        }
      },
      onDelete: async () => {
        if (!window.confirm('Delete this entry?')) return;
        try {
          await api(`/api/entries/${entryId}`, { method: 'DELETE' });
          setActionBanner('Entry deleted.', 'success');
          await refreshDashboard();
        } catch (error) {
          setActionBanner(error.message, 'error');
        }
      },
      onCopyToToday: buildCopyEntryToTodayHandler(entry)
    });
    return;
  }

  // Pencil icon: edit meal group
  const editMealIcon = event.target.closest('[data-edit-meal-group]');
  if (editMealIcon) {
    event.preventDefault();
    event.stopPropagation();
    const groupId = editMealIcon.dataset.editMealGroup;
    const mealEntry = (macroEntrySelectionRows()).find(e => e.mealGroup === groupId);
    if (!mealEntry) return;
    showCombineModal([], {
      name: mealEntry.mealName || 'Meal',
      quantity: mealEntry.mealQuantity || 1,
      unit: mealEntry.mealUnit || 'serving',
      mealGroup: groupId,
      consumedAt: mealEntry?.consumedAt,
      onCopyToToday: buildCopyMealToTodayHandler(groupId, mealEntry),
      onSave: async (name, quantity, unit, consumedAt) => {
        try {
          await api(`/api/meal-group/${encodeURIComponent(groupId)}/scale`, {
            method: 'PUT',
            body: JSON.stringify({ quantity, unit, name: name || undefined, consumedAt })
          });
          setActionBanner('Meal updated.', 'success');
          await refreshDashboard();
        } catch (error) {
          setActionBanner(error.message, 'error');
        }
      }
    });
    return;
  }
});

entriesByDayEl.addEventListener('change', (event) => {
  const target = event.target;
  if (!(target instanceof HTMLInputElement)) return;

  if (target.classList.contains('meal-group-checkbox')) {
    const groupId = target.dataset.mealGroup;
    if (!groupId) return;

    // Don't allow mixing meals and individual items
    if (target.checked && state.selectedEntryIds.size > 0) {
      // Check if any selected entries are NOT in a group (standalone items)
      const entries = macroEntrySelectionRows();
      const anyStandalone = [...state.selectedEntryIds].some((id) => {
        const e = entries.find((entry) => entry.id === id);
        return e && !e.mealGroup;
      });
      if (anyStandalone) {
        target.checked = false;
        setActionBanner('Cannot mix meal and item selections.', 'info');
        return;
      }
    }

    if (target.checked) {
      state.selectedMealGroups.add(groupId);
    } else {
      state.selectedMealGroups.delete(groupId);
    }
    renderSelectionActions();
    return;
  }

  if (target.classList.contains('entry-checkbox')) {
    const entryId = Number(target.dataset.entryId);
    if (!entryId) return;

    const inGroup = target.dataset.inGroup === '1';

    // Don't allow mixing meals and individual items
    if (target.checked) {
      if (inGroup && state.selectedEntryIds.size > 0) {
        const entries = macroEntrySelectionRows();
        const anyStandalone = [...state.selectedEntryIds].some((id) => {
          const e = entries.find((entry) => entry.id === id);
          return e && !e.mealGroup;
        });
        if (anyStandalone) {
          target.checked = false;
          setActionBanner('Cannot mix meal sub-items and standalone item selections.', 'info');
          return;
        }
      }
      if (!inGroup && state.selectedEntryIds.size > 0) {
        const entries = macroEntrySelectionRows();
        const anyInGroup = [...state.selectedEntryIds].some((id) => {
          const e = entries.find((entry) => entry.id === id);
          return e && e.mealGroup;
        });
        if (anyInGroup) {
          target.checked = false;
          setActionBanner('Cannot mix standalone items and meal sub-item selections.', 'info');
          return;
        }
      }
      if (!inGroup && state.selectedMealGroups.size > 0) {
        target.checked = false;
        setActionBanner('Cannot mix meal and item selections.', 'info');
        return;
      }
      if (inGroup && state.selectedMealGroups.size > 0) {
        target.checked = false;
        setActionBanner('Cannot mix meal and sub-item selections.', 'info');
        return;
      }
    }

    if (target.checked) {
      state.selectedEntryIds.add(entryId);
    } else {
      state.selectedEntryIds.delete(entryId);
    }
    renderSelectionActions();
    return;
  }
});

entriesByDayEl.addEventListener('click', async (event) => {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;

  const selAction = target.dataset.selAction;
  if (!selAction) return;

  if (selAction === 'clear') {
    clearSelection();
    renderDashboard(state.dashboardData);
    return;
  }

  if (selAction === 'edit-item') {
    const entryId = [...state.selectedEntryIds][0];
    if (!entryId) return;
    const entries = macroEntrySelectionRows();
    const entry = entries.find((e) => e.id === entryId);
    if (!entry) return;
    clearSelection();
    renderDashboard(state.dashboardData);
    showEntryModal(entry, {
      title: 'Edit Item',
      onSave: async (updated) => {
        try {
          await api(`/api/entries/${entryId}`, {
            method: 'PUT',
            body: JSON.stringify(updated)
          });
          setActionBanner('Entry updated.', 'success');
          await refreshDashboard();
        } catch (error) {
          setActionBanner(error.message, 'error');
        }
      },
      onDelete: async () => {
        if (!window.confirm('Delete this entry?')) return;
        try {
          await api(`/api/entries/${entryId}`, { method: 'DELETE' });
          setActionBanner('Entry deleted.', 'success');
          await refreshDashboard();
        } catch (error) {
          setActionBanner(error.message, 'error');
        }
      },
      onCopyToToday: buildCopyEntryToTodayHandler(entry)
    });
    return;
  }

  if (selAction === 'edit-meal') {
    const groupId = [...state.selectedMealGroups][0];
    if (!groupId) return;
    const mealEntry = (macroEntrySelectionRows()).find(e => e.mealGroup === groupId);
    showCombineModal([], {
      name: mealEntry?.mealName || 'Meal',
      quantity: mealEntry?.mealQuantity || 1,
      unit: mealEntry?.mealUnit || 'serving',
      mealGroup: groupId,
      consumedAt: mealEntry?.consumedAt,
      onCopyToToday: buildCopyMealToTodayHandler(groupId, mealEntry),
      onSave: async (name, quantity, unit, consumedAt) => {
        try {
          await api(`/api/meal-group/${encodeURIComponent(groupId)}/scale`, {
            method: 'PUT',
            body: JSON.stringify({ quantity, unit, name: name || undefined, consumedAt })
          });
          clearSelection();
          setActionBanner('Meal updated.', 'success');
          await refreshDashboard();
        } catch (error) {
          setActionBanner(error.message, 'error');
        }
      }
    });
    return;
  }

  if (selAction === 'delete-item') {
    const ids = [...state.selectedEntryIds];
    const confirmed = window.confirm(`Delete ${ids.length} entr${ids.length > 1 ? 'ies' : 'y'}?`);
    if (!confirmed) return;
    try {
      for (const id of ids) {
        await api(`/api/entries/${id}`, { method: 'DELETE' });
      }
      clearSelection();
      setActionBanner(`${ids.length} entr${ids.length > 1 ? 'ies' : 'y'} deleted.`, 'success');
      await refreshDashboard();
    } catch (error) {
      setActionBanner(error.message, 'error');
    }
    return;
  }

  if (selAction === 'delete-meal') {
    const groups = [...state.selectedMealGroups];
    const confirmed = window.confirm(`Delete ${groups.length} meal${groups.length > 1 ? 's' : ''} and all their items?`);
    if (!confirmed) return;
    try {
      const entries = macroEntrySelectionRows();
      for (const groupId of groups) {
        const groupEntries = entries.filter((e) => e.mealGroup === groupId);
        for (const e of groupEntries) {
          await api(`/api/entries/${e.id}`, { method: 'DELETE' });
        }
      }
      clearSelection();
      setActionBanner('Meal(s) deleted.', 'success');
      await refreshDashboard();
    } catch (error) {
      setActionBanner(error.message, 'error');
    }
    return;
  }

  if (selAction === 'split-meal') {
    const groups = [...state.selectedMealGroups];
    try {
      for (const groupId of groups) {
        await api(`/api/meal-group/${encodeURIComponent(groupId)}/split`, { method: 'POST' });
      }
      clearSelection();
      setActionBanner('Meal(s) split into individual items.', 'success');
      await refreshDashboard();
    } catch (error) {
      setActionBanner(error.message, 'error');
    }
    return;
  }

  if (selAction === 'remove-from-meal') {
    const ids = [...state.selectedEntryIds];
    try {
      for (const id of ids) {
        await api(`/api/entries/${id}/remove-from-group`, { method: 'POST' });
      }
      clearSelection();
      setActionBanner('Item(s) removed from meal.', 'success');
      await refreshDashboard();
    } catch (error) {
      setActionBanner(error.message, 'error');
    }
    return;
  }

  if (selAction === 'combine') {
    showCombineModal([...state.selectedEntryIds]);
    return;
  }
});

function showCombineModal(entryIds, options) {
  const isEdit = options && options.onSave;
  const title = isEdit ? 'Edit Meal' : 'Combine into Meal';
  const btnLabel = isEdit ? 'Save' : 'Combine';
  const defaultName = (options && options.name) || 'Meal';
  const defaultQty = (options && options.quantity) || 1;
  const defaultUnit = (options && options.unit) || 'serving';
  const canCopyToToday = Boolean(isEdit && options?.onCopyToToday);
  const originalTime = isEdit ? isoToLocalInputValue(options.consumedAt) : '';

  let overlay = document.getElementById('combine-modal-overlay');
  if (overlay) overlay.remove();

  overlay = document.createElement('div');
  overlay.id = 'combine-modal-overlay';
  overlay.className = 'combine-modal-overlay';
  overlay.innerHTML = `
    <div class="combine-modal">
      <h3>${escapeHtml(title)}</h3>
      <label for="combine-name">Meal Name</label>
      <input id="combine-name" type="text" value="${escapeAttr(defaultName)}" />
      ${isEdit ? `<label for="combine-time">Meal date and time</label>
      <input id="combine-time" type="datetime-local" required value="${escapeAttr(originalTime)}" />
      <p class="muted">Changing this moves every item in the meal to the selected time.</p>` : ''}
      <label for="combine-qty">Quantity</label>
      <input id="combine-qty" type="number" step="0.1" min="0.1" value="${escapeAttr(defaultQty)}" />
      <label for="combine-unit">Unit</label>
      <input id="combine-unit" type="text" value="${escapeAttr(defaultUnit)}" />
      ${isEdit ? '<label class="inline-check entry-modal-quickadd"><input type="checkbox" id="combine-save-quickadd" /><span>Save as quick add</span></label>' : ''}
      ${canCopyToToday ? copyDateControls('combine', options.consumedAt) : ''}
      <div class="combine-modal-actions">
        ${canCopyToToday ? '<button type="button" class="btn-info table-action-btn" id="combine-copy-today-btn">Copy to Today</button><button type="button" class="btn-info table-action-btn" id="combine-copy-date-btn">Copy to date</button><span style="flex:1"></span>' : ''}
        <button type="button" class="btn-muted table-action-btn" id="combine-cancel-btn">Cancel</button>
        <button type="button" class="btn-success table-action-btn" id="combine-confirm-btn">${btnLabel}</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);

  const nameInput = document.getElementById('combine-name');
  nameInput.focus();
  nameInput.select();

  overlay.addEventListener('click', (e) => {
    if (e.target === overlay && !overlay.dataset.copying) overlay.remove();
  });

  document.getElementById('combine-cancel-btn').addEventListener('click', () => overlay.remove());

  if (canCopyToToday) wireCopyDateControls(overlay, 'combine', options.onCopyToToday);

  document.getElementById('combine-confirm-btn').addEventListener('click', async () => {
    const mealName = nameInput.value.trim() || 'Meal';
    const quantity = Number(document.getElementById('combine-qty').value) || 1;
    const unit = document.getElementById('combine-unit').value.trim() || 'serving';
    const timeInput = document.getElementById('combine-time');
    if (isEdit && !timeInput.reportValidity()) return;
    const consumedAt = isEdit && timeInput.value !== originalTime
      ? new Date(timeInput.value).toISOString() : undefined;
    const saveQuickAdd = isEdit && document.getElementById('combine-save-quickadd')?.checked;
    overlay.remove();

    if (isEdit) {
      if (saveQuickAdd && options.mealGroup) {
        try {
          const entries = macroEntrySelectionRows();
          const subItems = entries.filter(e => e.mealGroup === options.mealGroup);
          const payload = buildSavedMealQuickAddPayloadFromEntries(subItems, {
            name: mealName,
            quantity,
            unit
          });
          await api('/api/saved-items', {
            method: 'POST',
            body: JSON.stringify(payload)
          });
          setActionBanner('Quick add item saved.', 'success');
          loadQuickEntries({ force: true });
        } catch (error) {
          setActionBanner(error.message, 'error');
        }
      }
      options.onSave(mealName, quantity, unit, consumedAt);
      return;
    }

    try {
      await api('/api/entries/combine', {
        method: 'POST',
        body: JSON.stringify({ entryIds, mealName, quantity, unit })
      });
      clearSelection();
      setActionBanner('Items combined into a meal.', 'success');
      await refreshDashboard();
    } catch (error) {
      setActionBanner(error.message, 'error');
    }
  });

  overlay.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      document.getElementById('combine-confirm-btn').click();
    }
    if (e.key === 'Escape') {
      overlay.remove();
    }
  });
}

function showEntryModal(entry, { onSave, onDelete, onCopyToToday, title } = {}) {
  let overlay = document.getElementById('entry-modal-overlay');
  if (overlay) overlay.remove();

  const consumedAtValue = entry.consumedAt ? isoToLocalInputValue(entry.consumedAt) : '';
  const canCopyToToday = Boolean(onCopyToToday);

  overlay = document.createElement('div');
  overlay.id = 'entry-modal-overlay';
  overlay.className = 'combine-modal-overlay';
  overlay.innerHTML = `
    <div class="combine-modal entry-modal">
      <h3>${escapeHtml(title || 'Edit Item')}</h3>
      <label for="entry-modal-name">Item</label>
      <input id="entry-modal-name" type="text" value="${escapeAttr(entry.itemName || '')}" />
      <div class="entry-modal-row">
        <div class="entry-modal-field">
          <label for="entry-modal-qty">Quantity</label>
          <input id="entry-modal-qty" type="number" step="0.1" min="0" value="${escapeAttr(entry.quantity || 1)}" />
        </div>
        <div class="entry-modal-field">
          <label for="entry-modal-unit">Unit</label>
          <input id="entry-modal-unit" type="text" value="${escapeAttr(entry.unit || 'serving')}" />
        </div>
      </div>
      <div class="entry-modal-row">
        <div class="entry-modal-field">
          <label for="entry-modal-cal">Calories</label>
          <input id="entry-modal-cal" type="number" step="0.1" min="0" value="${escapeAttr(entry.calories || 0)}" />
        </div>
        <div class="entry-modal-field">
          <label for="entry-modal-protein">Protein</label>
          <input id="entry-modal-protein" type="number" step="0.1" min="0" value="${escapeAttr(entry.protein || 0)}" />
        </div>
      </div>
      <div class="entry-modal-row">
        <div class="entry-modal-field">
          <label for="entry-modal-carbs">Carbs</label>
          <input id="entry-modal-carbs" type="number" step="0.1" min="0" value="${escapeAttr(entry.carbs || 0)}" />
        </div>
        <div class="entry-modal-field">
          <label for="entry-modal-fat">Fat</label>
          <input id="entry-modal-fat" type="number" step="0.1" min="0" value="${escapeAttr(entry.fat || 0)}" />
        </div>
      </div>
      <label for="entry-modal-fiber">Fiber (g; blank means unknown)</label>
      <input id="entry-modal-fiber" type="number" step="0.1" min="0" max="5000" value="${escapeAttr(entry.fiber ?? '')}" placeholder="Unknown" ${entry.components?.length ? 'disabled aria-describedby="fiber-component-note"' : ''} />
      ${entry.components?.length ? '<p id="fiber-component-note">Fiber is calculated from the meal’s components. Edit individual foods when logging the meal.</p>' : ''}
      ${consumedAtValue ? `<label for="entry-modal-time">Time</label><input id="entry-modal-time" type="datetime-local" value="${escapeAttr(consumedAtValue)}" />` : ''}
      <label class="inline-check entry-modal-quickadd"><input type="checkbox" id="entry-modal-save-quickadd" /><span>Save as quick add</span></label>
      ${canCopyToToday ? copyDateControls('entry-modal', entry.consumedAt) : ''}
      <div class="combine-modal-actions">
        ${onDelete ? '<button type="button" class="btn-danger table-action-btn" id="entry-modal-delete-btn">Delete</button>' : ''}
        ${canCopyToToday ? '<button type="button" class="btn-info table-action-btn" id="entry-modal-copy-today-btn">Copy to Today</button><button type="button" class="btn-info table-action-btn" id="entry-modal-copy-date-btn">Copy to date</button>' : ''}
        <span style="flex:1"></span>
        <button type="button" class="btn-muted table-action-btn" id="entry-modal-cancel-btn">Cancel</button>
        <button type="button" class="btn-success table-action-btn" id="entry-modal-save-btn">Save</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);

  document.getElementById('entry-modal-name').focus();

  overlay.addEventListener('click', (e) => {
    if (e.target === overlay && !overlay.dataset.copying) overlay.remove();
  });

  document.getElementById('entry-modal-cancel-btn').addEventListener('click', () => overlay.remove());

  if (onDelete) {
    document.getElementById('entry-modal-delete-btn').addEventListener('click', () => {
      overlay.remove();
      onDelete();
    });
  }

  if (canCopyToToday) wireCopyDateControls(overlay, 'entry-modal', onCopyToToday);

  // Quantity-based macro scaling
  const qtyInput = document.getElementById('entry-modal-qty');
  const baseQty = Number(entry.quantity || 1);
  const baseCal = Number(entry.calories || 0);
  const basePro = Number(entry.protein || 0);
  const baseCarb = Number(entry.carbs || 0);
  const baseFat = Number(entry.fat || 0);
  qtyInput.addEventListener('input', () => {
    const newQty = Number(qtyInput.value || 0);
    if (!Number.isFinite(newQty) || newQty < 0 || baseQty <= 0) return;
    const factor = newQty / baseQty;
    document.getElementById('entry-modal-cal').value = formatScaledMacroValue(baseCal * factor);
    document.getElementById('entry-modal-protein').value = formatScaledMacroValue(basePro * factor);
    document.getElementById('entry-modal-carbs').value = formatScaledMacroValue(baseCarb * factor);
    document.getElementById('entry-modal-fat').value = formatScaledMacroValue(baseFat * factor);
    document.getElementById('entry-modal-fiber').value = scaledFiber(entry.fiber, factor) ?? '';
  });

  document.getElementById('entry-modal-save-btn').addEventListener('click', async () => {
    const fiberInput = document.getElementById('entry-modal-fiber');
    if (!fiberInput.checkValidity()) { fiberInput.reportValidity(); return; }
    const result = {
      fiber: fiberInput.value === '' ? null : Number(fiberInput.value),
      itemName: document.getElementById('entry-modal-name').value.trim() || 'Item',
      quantity: Number(document.getElementById('entry-modal-qty').value) || 1,
      unit: document.getElementById('entry-modal-unit').value.trim() || 'serving',
      calories: Number(document.getElementById('entry-modal-cal').value) || 0,
      protein: Number(document.getElementById('entry-modal-protein').value) || 0,
      carbs: Number(document.getElementById('entry-modal-carbs').value) || 0,
      fat: Number(document.getElementById('entry-modal-fat').value) || 0
    };
    const timeEl = document.getElementById('entry-modal-time');
    if (timeEl) {
      result.consumedAt = asIso(timeEl.value);
    }
    const saveQuickAdd = document.getElementById('entry-modal-save-quickadd').checked;
    overlay.remove();
    if (saveQuickAdd) {
      try {
        await api('/api/saved-items', {
          method: 'POST',
          body: JSON.stringify({
            name: result.itemName,
            quantity: result.quantity,
            unit: result.unit,
            calories: result.calories,
            protein: result.protein,
            carbs: result.carbs,
            fiber: result.fiber ?? null,
      fat: result.fat
          })
        });
        setActionBanner('Quick add item saved.', 'success');
        loadQuickEntries({ force: true });
      } catch (error) {
        setActionBanner(error.message, 'error');
      }
    }
    if (onSave) onSave(result);
  });

  overlay.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      document.getElementById('entry-modal-save-btn').click();
    }
    if (e.key === 'Escape') {
      overlay.remove();
    }
  });
}

// Retain an uncertain manual attempt when the sheet is closed, so reopening can
// retry the exact body/identity without changing its portion or logged time.
let manualEntryEditor;
function showManualEntryModal() {
  const scope = JSON.stringify([state.currentUser?.id, getTimezone()]);
  if (manualEntryEditor?.scope !== scope) {
    manualEntryEditor?.overlay.remove();
    manualEntryEditor = null;
  }
  if (manualEntryEditor) {
    manualEntryEditor.overlay.hidden = false;
    manualEntryEditor.overlay.querySelector('#manual-save').focus();
    return;
  }
  const overlay = document.createElement('div');
  overlay.id = 'manual-entry-overlay';
  overlay.className = 'combine-modal-overlay';
  const numberField = (key, label, min, max, value = '') => `<div class="entry-modal-field"><label for="manual-${key}">${label}</label><input id="manual-${key}" type="number" inputmode="decimal" step="any" min="${min}" max="${max}" value="${value}" required /></div>`;
  overlay.innerHTML = `
    <form class="combine-modal entry-modal" role="dialog" aria-modal="true" aria-labelledby="manual-entry-title" novalidate>
      <h3 id="manual-entry-title">Enter nutrition</h3>
      <p>Enter nutrition totals for the whole portion below. Changing quantity does not scale these numbers.</p>
      <label for="manual-name">Item name</label><input id="manual-name" maxlength="160" required />
      <div class="entry-modal-row">${numberField('quantity', 'Quantity', 0.001, 10000, '1')}<div class="entry-modal-field"><label for="manual-unit">Unit</label><input id="manual-unit" maxlength="32" value="serving" required /></div></div>
      <div class="entry-modal-row">${numberField('calories', 'Calories', 0, 20000)}${numberField('protein', 'Protein (g)', 0, 5000)}</div>
      <div class="entry-modal-row">${numberField('carbs', 'Carbs (g)', 0, 5000)}${numberField('fat', 'Fat (g)', 0, 5000)}</div>
      <label for="manual-fiber">Fiber (g; blank means unknown)</label><input id="manual-fiber" type="number" inputmode="decimal" step="any" min="0" max="5000" placeholder="Unknown" />
      <label for="manual-time">Logged at</label><input id="manual-time" type="datetime-local" value="${escapeAttr(consumedAtEl.value)}" required />
      <label class="inline-check entry-modal-quickadd"><input id="manual-quick-add" type="checkbox" /><span>Save as Quick Add</span></label>
      <p id="manual-entry-error" role="alert"></p>
      <div class="combine-modal-actions"><button type="button" id="manual-cancel" class="btn-muted table-action-btn">Cancel</button><button type="submit" id="manual-save" class="btn-success table-action-btn">Save</button></div>
    </form>`;
  document.body.appendChild(overlay);
  const editor = { overlay, scope, post: createReplaySafePost(), payload: null, busy: false };
  manualEntryEditor = editor;
  const field = key => overlay.querySelector(`#manual-${key}`);
  const error = overlay.querySelector('#manual-entry-error');
  overlay.addEventListener('input', () => { if (!editor.payload) error.textContent = ''; });
  const close = () => {
    if (editor.busy) return;
    if (editor.payload) overlay.hidden = true;
    else { overlay.remove(); manualEntryEditor = null; }
    document.getElementById('manual-entry-btn').focus();
  };
  field('cancel').addEventListener('click', close);
  overlay.addEventListener('click', event => { if (event.target === overlay) close(); });
  overlay.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); close(); }
    if (event.key === 'Tab') {
      const controls = [...overlay.querySelectorAll('input:not(:disabled), button:not(:disabled)')];
      const edge = event.shiftKey ? controls[0] : controls.at(-1);
      if (document.activeElement === edge) {
        event.preventDefault();
        (event.shiftKey ? controls.at(-1) : controls[0])?.focus();
      }
    }
  });
  overlay.querySelector('form').addEventListener('submit', async event => {
    event.preventDefault();
    if (editor.busy) return;
    if (scope !== JSON.stringify([state.currentUser?.id, getTimezone()])) {
      error.textContent = 'Your account or timezone changed. Close this form and open it again.';
      field('save').disabled = true;
      return;
    }
    error.textContent = '';
    if (!editor.payload) {
      const invalid = [...overlay.querySelectorAll('input')].find(input => !input.checkValidity() || (input.required && !input.value.trim()));
      if (invalid) {
        error.textContent = `Check ${overlay.querySelector(`label[for="${invalid.id}"]`)?.textContent || 'the highlighted field'}. Enter a valid value in the allowed range.`;
        invalid.focus();
        return;
      }
      const item = { itemName: field('name').value.trim(), unit: field('unit').value.trim(), source: 'manual', sourceDetail: 'Entered nutrition totals', needsReview: false };
      for (const key of ['quantity', 'calories', 'protein', 'carbs', 'fat']) item[key] = Number(field(key).value);
      item.fiber = field('fiber').value === '' ? null : Number(field('fiber').value);
      const { itemName, needsReview, ...saved } = item;
      editor.payload = { consumedAt: asIso(field('time').value), items: [item], saveItems: field('quick-add').checked ? [{ ...saved, name: itemName }] : [] };
    }
    editor.busy = true;
    overlay.querySelectorAll('input, button').forEach(control => { control.disabled = true; });
    field('save').textContent = 'Saving…';
    try {
      await editor.post('/api/entries/bulk', editor.payload);
      overlay.remove();
      if (manualEntryEditor === editor) manualEntryEditor = null;
      if (scope === JSON.stringify([state.currentUser?.id, getTimezone()])) {
        await refreshAfterMealSave('Nutrition entry saved.');
        if (editor.payload.saveItems.length) await loadQuickEntries({ force: true });
      }
    } catch (_error) {
      if (overlay.isConnected) {
        error.textContent = 'Could not confirm the save. Retry sends the same entry and logged time safely.';
        field('save').textContent = 'Retry save';
        field('save').disabled = false;
        field('cancel').textContent = 'Close';
        field('cancel').disabled = false;
      }
    } finally { editor.busy = false; }
  });
  field('name').focus();
}

document.getElementById('manual-entry-btn').addEventListener('click', showManualEntryModal);

function createLogEditActions(overlay) {
  let busy = false;
  const errorMessage = document.createElement('p');
  errorMessage.setAttribute('role', 'alert');
  errorMessage.hidden = true;
  overlay.querySelector('.combine-modal-actions').before(errorMessage);
  return {
    close() { if (!busy) overlay.remove(); },
    async run(operation, successMessage, refresh) {
      if (busy) return;
      busy = true;
      errorMessage.textContent = '';
      errorMessage.hidden = true;
      const controls = Array.from(overlay.querySelectorAll('input, select, textarea, button'));
      const disabled = controls.map(control => control.disabled);
      controls.forEach(control => { control.disabled = true; });
      overlay.setAttribute('aria-busy', 'true');
      try {
        await operation();
        overlay.remove();
        setActionBanner(successMessage, 'success');
        try { await refresh(); }
        catch (_error) { setActionBanner(`${successMessage} The log could not refresh. Refresh the page to see it.`, 'info'); }
      } catch (error) {
        errorMessage.textContent = error.message;
        errorMessage.hidden = false;
        setActionBanner(error.message, 'error');
      } finally {
        busy = false;
        controls.forEach((control, index) => { control.disabled = disabled[index]; });
        overlay.removeAttribute('aria-busy');
      }
    }
  };
}

function showWeightEditModal(entry) {
  let overlay = document.getElementById('entry-modal-overlay');
  if (overlay) overlay.remove();

  const loggedAtValue = isoToLocalInputValue(entry.loggedAt);
  overlay = document.createElement('div');
  overlay.id = 'entry-modal-overlay';
  overlay.className = 'combine-modal-overlay';
  overlay.innerHTML = `
    <div class="combine-modal entry-modal">
      <h3>Edit Weight</h3>
      <label for="weight-modal-weight">Weight</label>
      <input id="weight-modal-weight" type="number" step="0.1" min="0" value="${escapeAttr(entry.weight)}" />
      <label for="weight-modal-time">Logged At</label>
      <input id="weight-modal-time" type="datetime-local" value="${escapeAttr(loggedAtValue)}" />
      <div class="combine-modal-actions">
        <button type="button" class="btn-danger table-action-btn" id="weight-modal-delete-btn">Delete</button>
        <span style="flex:1"></span>
        <button type="button" class="btn-muted table-action-btn" id="weight-modal-cancel-btn">Cancel</button>
        <button type="button" class="btn-success table-action-btn" id="weight-modal-save-btn">Save</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);
  const actions = createLogEditActions(overlay);
  document.getElementById('weight-modal-weight').focus();

  overlay.addEventListener('click', (e) => { if (e.target === overlay) actions.close(); });
  document.getElementById('weight-modal-cancel-btn').addEventListener('click', actions.close);

  document.getElementById('weight-modal-delete-btn').addEventListener('click', async () => {
    if (!window.confirm('Delete this weight entry?')) return;
    await actions.run(() => deleteWeightEntryApi(entry.id), 'Weight entry deleted.', refreshWeightData);
  });

  document.getElementById('weight-modal-save-btn').addEventListener('click', async () => {
    await actions.run(() => {
      const payload = {
        weight: parseWeightInputValue(document.getElementById('weight-modal-weight').value),
        loggedAt: editedLogTimestamp(document.getElementById('weight-modal-time').value, entry.loggedAt)
      };
      return api(`/api/weights/${entry.id}`, { method: 'PUT', body: JSON.stringify(payload) });
    }, 'Weight entry updated.', refreshWeightData);
  });

  overlay.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); document.getElementById('weight-modal-save-btn').click(); }
    if (e.key === 'Escape') actions.close();
  });
}

function showWorkoutEditModal(entry) {
  let overlay = document.getElementById('entry-modal-overlay');
  if (overlay) overlay.remove();

  const loggedAtValue = isoToLocalInputValue(entry.loggedAt);
  const intensity = normalizeWorkoutIntensity(entry.intensity);
  overlay = document.createElement('div');
  overlay.id = 'entry-modal-overlay';
  overlay.className = 'combine-modal-overlay';
  overlay.innerHTML = `
    <div class="combine-modal entry-modal">
      <h3>Edit Workout</h3>
      <label for="workout-modal-desc">Description</label>
      <input id="workout-modal-desc" type="text" value="${escapeAttr(entry.description || '')}" />
      <div class="entry-modal-row">
        <div class="entry-modal-field">
          <label for="workout-modal-date">Date and time</label>
          <input id="workout-modal-date" type="datetime-local" value="${escapeAttr(loggedAtValue)}" />
        </div>
        <div class="entry-modal-field">
          <label for="workout-modal-intensity">Intensity</label>
          <select id="workout-modal-intensity">
            <option value="low" ${intensity === 'low' ? 'selected' : ''}>Low</option>
            <option value="medium" ${intensity === 'medium' ? 'selected' : ''}>Medium</option>
            <option value="high" ${intensity === 'high' ? 'selected' : ''}>High</option>
          </select>
        </div>
      </div>
      <div class="entry-modal-row">
        <div class="entry-modal-field">
          <label for="workout-modal-duration">Hours</label>
          <input id="workout-modal-duration" type="number" step="0.25" min="0" value="${escapeAttr(entry.durationHours)}" />
        </div>
        <div class="entry-modal-field">
          <label for="workout-modal-calories">Active calories burned</label>
          <input id="workout-modal-calories" type="number" step="1" min="0" value="${escapeAttr(entry.caloriesBurned)}" />
        </div>
      </div>
      <div class="combine-modal-actions">
        <button type="button" class="btn-danger table-action-btn" id="workout-modal-delete-btn">Delete</button>
        <span style="flex:1"></span>
        <button type="button" class="btn-muted table-action-btn" id="workout-modal-cancel-btn">Cancel</button>
        <button type="button" class="btn-success table-action-btn" id="workout-modal-save-btn">Save</button>
      </div>
    </div>
  `;
  if (entry.source === 'oura') {
    overlay.querySelector('h3').textContent = 'Oura workout · read-only';
    overlay.querySelectorAll('input, select, textarea').forEach(input => input.disabled = true);
    overlay.querySelector('#workout-modal-save-btn')?.setAttribute('hidden', '');
    overlay.querySelector('#workout-modal-save-btn')?.setAttribute('disabled', '');
  }
  document.body.appendChild(overlay);
  const actions = createLogEditActions(overlay);
  document.getElementById('workout-modal-desc').focus();

  overlay.addEventListener('click', (e) => { if (e.target === overlay) actions.close(); });
  document.getElementById('workout-modal-cancel-btn').addEventListener('click', actions.close);

  // Duration → calories sync
  const baseDuration = Number(entry.durationHours || 0);
  const baseCalories = Number(entry.caloriesBurned || 0);
  document.getElementById('workout-modal-duration').addEventListener('input', (e) => {
    const newDur = Number(e.target.value || 0);
    if (baseDuration > 0 && Number.isFinite(newDur) && newDur >= 0) {
      document.getElementById('workout-modal-calories').value = String(Math.round(baseCalories * (newDur / baseDuration)));
    }
  });

  document.getElementById('workout-modal-delete-btn').addEventListener('click', async () => {
    if (!window.confirm('Delete this workout?')) return;
    await actions.run(() => api(`/api/workouts/${entry.id}`, { method: 'DELETE' }), 'Workout deleted.', refreshWorkoutData);
  });

  document.getElementById('workout-modal-save-btn').addEventListener('click', async () => {
    await actions.run(() => {
      const payload = {
        description: document.getElementById('workout-modal-desc').value.trim(),
        intensity: normalizeWorkoutIntensity(document.getElementById('workout-modal-intensity').value),
        durationHours: Number(document.getElementById('workout-modal-duration').value || 0),
        caloriesBurned: Number(document.getElementById('workout-modal-calories').value || 0),
        loggedAt: editedLogTimestamp(document.getElementById('workout-modal-date').value, entry.loggedAt)
      };
      return updateWorkoutEntryApi(entry.id, payload);
    }, 'Workout updated.', refreshWorkoutData);
  });

  overlay.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); document.getElementById('workout-modal-save-btn').click(); }
    if (e.key === 'Escape') actions.close();
  });
}

function hydrateStateFromToday(response) {
  const context = response?.context || {};
  const dashboard = context.dashboard;
  if (dashboard) {
    state.dashboardData = dashboard;
    state.macroDailyTotals = [
      ...(dashboard.previousDays || []),
      dashboard.currentDayTotals
    ].filter(Boolean);
    cacheDayCompletenessRows(state.macroDailyTotals);
    syncHistoryQuickItems();
  }

  if (context.workouts) {
    state.workoutEntries = context.workouts.entries || [];
    state.workoutDaysCounted = context.workouts.daysCounted ?? 0;
    state.workoutOccurrenceRows = context.workouts.dailyCalories || [];
    state.workoutCalChartRows = (context.workouts.dailyCalories || []).map((row) => ({
      label: fromIsoDayLocal(row.day).toLocaleDateString(),
      value: Number(row.calories || 0),
      targetValue: Number(row.targetCalories || 0) > 0 ? Number(row.targetCalories) / 7 : 0
    }));
  }

  if (context.weights) {
    state.weightEntries = context.weights.entries || [];
    state.weightChartEntries = context.weights.entries || [];
    state.weightChartRows = state.weightChartEntries.slice().reverse().map((entry) => ({
      label: new Date(entry.loggedAt).toLocaleDateString(),
      value: Number(entry.weight || 0),
      targetValue: Number(entry.targetWeight || 0),
      time: new Date(entry.loggedAt).getTime()
    }));
  }
  if (context.weightTarget) {
    state.weightTargetData = context.weightTarget;
    const targetWeight = Number(context.weightTarget.targetWeight);
    state.weightTarget = Number.isFinite(targetWeight) && targetWeight > 0 ? targetWeight : null;
  }

  if (context.sleep) {
    state.sleepEntries = context.sleep.entries || [];
    state.sleepChartRows = (context.sleep.dailyTotals || []).map((row) => ({
      label: fromIsoDayLocal(row.day).toLocaleDateString(),
      value: Number(row.totalHours || 0),
      targetValue: Number(row.targetHours || 0),
      time: fromIsoDayLocal(row.day).getTime()
    }));
    state.sleepTargetHours = Number(response?.summary?.macros?.targets?.sleepHours ?? 8);
  }
}

function renderTodaySummary() {
  const builder = window.DailyMacrosTodayState?.buildTodayPresentation;
  if (!builder) {
    return;
  }
  const summary = state.todayResponse?.summary || null;
  const presentation = builder({
    summary,
    online: navigator.onLine !== false,
    error: state.todayLoadError,
    lastUpdatedAt: state.todayLastUpdatedAt,
    now: new Date()
  });

  if (todayFreshnessCardEl) {
    todayFreshnessCardEl.dataset.tone = presentation.freshness.tone;
  }
  if (todayFreshnessIconEl) {
    todayFreshnessIconEl.textContent = presentation.freshness.tone === 'success'
      ? '✓'
      : presentation.freshness.tone === 'warning'
        ? '!'
        : '●';
  }
  if (todayFreshnessEl) todayFreshnessEl.textContent = presentation.freshness.title;
  if (todayFreshnessDetailEl) todayFreshnessDetailEl.textContent = presentation.freshness.detail;
  if (todayEmptyCardEl) todayEmptyCardEl.hidden = !presentation.empty;

  if (todayRemainingCaloriesEl) todayRemainingCaloriesEl.textContent = presentation.macro.remainingCalories;
  if (todayRemainingProteinEl) todayRemainingProteinEl.textContent = presentation.macro.remainingProtein;
  if (todayMacroDetailEl) todayMacroDetailEl.textContent = presentation.macro.detail;
  if (todayMacroBarsEl) {
    todayMacroBarsEl.innerHTML = presentation.macro.bars.map((bar) => {
      const percent = bar.target > 0 ? Math.min(100, Math.max(0, (bar.current / bar.target) * 100)) : 0;
      const value = bar.target > 0
        ? `${fmtNumber(bar.current)} / ${fmtNumber(bar.target)} ${bar.unit}`
        : 'Target not set';
      return `
        <div class="today-macro-progress">
          <span><strong>${escapeHtml(bar.label)}</strong><small>${escapeHtml(value)}</small></span>
          <div role="progressbar" aria-label="${escapeAttr(bar.label)} progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(percent)}">
            <i style="width:${percent.toFixed(1)}%"></i>
          </div>
        </div>
      `;
    }).join('');
  }

  renderTodayFits();

  if (todayRecoveryValueEl) todayRecoveryValueEl.textContent = presentation.recovery.value;
  if (todayRecoveryDetailEl) todayRecoveryDetailEl.textContent = presentation.recovery.detail;
  if (todayRecoverySourceEl) todayRecoverySourceEl.textContent = presentation.recovery.source;
  if (todayRecoveryActionEl) todayRecoveryActionEl.textContent = presentation.recovery.actionLabel;

  if (todayWorkoutValueEl) todayWorkoutValueEl.textContent = presentation.workout.value;
  if (todayWorkoutDetailEl) todayWorkoutDetailEl.textContent = presentation.workout.detail;
  if (todayWorkoutActionEl) todayWorkoutActionEl.textContent = presentation.workout.actionLabel;

  if (todayWeightValueEl) todayWeightValueEl.textContent = presentation.weight.value;
  if (todayWeightDetailEl) todayWeightDetailEl.textContent = presentation.weight.detail;
  if (todayWeightActionEl) todayWeightActionEl.textContent = presentation.weight.actionLabel;

  if (todaySyncValueEl) todaySyncValueEl.textContent = presentation.sync.value;
  if (todaySyncDetailEl) todaySyncDetailEl.textContent = presentation.sync.detail;

  renderCoachForPage('today');
}

function renderTodayFits() {
  const rank = window.DailyMacrosTodayState?.rankQuickAddFits;
  if (!todayFitsEl || !todayFitsListEl || !rank) return;
  const macros = state.todayResponse?.summary?.macros;
  const fits = macros?.state === 'needs_targets'
    ? []
    : rank({ savedItems: state.savedItems, remaining: macros?.remaining });
  todayFitsEl.hidden = !fits.length;
  todayFitsListEl.innerHTML = fits.map((fit) => {
    const busy = state.todayFitBusyId === fit.id;
    return `
      <li>
        <span>
          <strong>${escapeHtml(fit.name)}</strong>
          <small>${escapeHtml(`${fmtNumber(fit.calories)} cal · ${fmtNumber(fit.protein)}g protein`)}</small>
          <small class="today-fit-after">${escapeHtml(fit.detail)}</small>
        </span>
        <button type="button" class="btn-secondary today-fit-log" data-today-fit-id="${escapeAttr(String(fit.id))}"${state.todayFitBusyId != null ? ' disabled' : ''} aria-label="${escapeAttr(`Log ${fit.name}`)}">${busy ? 'Logging…' : 'Log'}</button>
      </li>
    `;
  }).join('');
}

async function logTodayFit(savedItemId) {
  const item = state.savedItems.find((saved) => saved.id === savedItemId);
  if (!item || state.todayFitBusyId != null) return;
  state.todayFitBusyId = savedItemId;
  renderTodayFits();
  try {
    await postQuickAdd('/api/quick-add', {
      savedItemId,
      multiplier: 1,
      consumedAt: new Date().toISOString()
    });
    setActionBanner(`Logged ${item.name}.`, 'success');
  } catch (error) {
    setActionBanner(error.message || `Could not log ${item.name}.`, 'error');
    return;
  } finally {
    state.todayFitBusyId = null;
    renderTodayFits();
  }
  await refreshTodayData();
}

async function refreshTodayData() {
  if (todayRefreshBtnEl) {
    todayRefreshBtnEl.disabled = true;
    todayRefreshBtnEl.textContent = 'Refreshing…';
  }

  try {
    await refreshCoachDismissals();
    const response = await api(`/api/today?tz=${encodeURIComponent(getTimezone())}`);
    state.todayResponse = response;
    state.todayLastUpdatedAt = response.generatedAt || new Date().toISOString();
    state.todayLoadError = null;
    hydrateStateFromToday(response);
  } catch (error) {
    state.todayLoadError = error;
    if (!state.todayResponse) {
      setActionBanner(error.message, 'error');
    }
  } finally {
    if (todayRefreshBtnEl) {
      todayRefreshBtnEl.disabled = false;
      todayRefreshBtnEl.textContent = 'Refresh';
    }
    renderTodaySummary();
  }
}

async function refreshDashboard() {
  const tz = encodeURIComponent(getTimezone());
  await refreshCoachDismissals();
  const dashboard = await api(`/api/dashboard?tz=${tz}`);
  state.dashboardData = dashboard;
  syncHistoryQuickItems();
  renderSavedItems();
  renderDashboard(dashboard);
  if (state.entriesDayLog) await loadSelectedDayEntries();
  bindTrendResize();
  bindTrendMacroCards();
  bindEditTargetsLink();
  bindSnapshotToggles();
  refreshMacroSnapshotData().catch((error) => {
    console.error('Failed to refresh macro snapshot:', error);
  });
}

parseBtnEl.addEventListener('click', async () => {
  if (state.mealEditorBusy) return;
  if (state.mealImageLoading) {
    const message = 'Photo is still processing. Please wait a moment and try again.';
    setActionBanner(message, 'info');
    return;
  }

  setActionBanner('Parsing meal...', 'info');
  const unlockEditor = lockMealEditor();

  try {
    const parsed = await api('/api/parse-meal', {
      method: 'POST',
      body: JSON.stringify({
        text: mealTextEl.value,
        consumedAt: mealConsumedAt(),
        imageDataUrls: state.mealImageAttachments.length
          ? state.mealImageAttachments.map((attachment) => attachment.dataUrl)
          : undefined
      })
    });

    state.parsedMeal = parsed;
    renderParsedItems(parsed);
    setActionBanner(parsed.notes || 'Meal parsed.', 'success');
  } catch (error) {
    setActionBanner(error.message, 'error');
    state.parsedMeal = null;
    parsedItemsContainerEl.innerHTML = '';
    saveParsedBtnEl.disabled = true;
  } finally {
    unlockEditor();
  }
});

saveParsedBtnEl.addEventListener('click', async () => {
  if (!state.parsedMeal || state.mealEditorBusy) {
    return;
  }

  const consumedAt = mealConsumedAt();
  const editedItems = collectParsedItemsFromUi();
  const parseSource = state.parsedMeal?.review?.source || (state.mealImageAttachments.length ? 'ai_photo' : 'ai_text');
  const parseSourceDetail = state.mealImageAttachments.length ? 'Claude meal photo parse' : 'Claude meal text parse';

  const items = editedItems.map((item) => ({
    itemName: item.itemName,
    quantity: item.quantity,
    unit: item.unit,
    calories: item.calories,
    protein: item.protein,
    carbs: item.carbs,
    fiber: item.fiber ?? null,
      fat: item.fat,
    consumedAt,
    source: item.source || parseSource,
    sourceDetail: item.sourceDetail || parseSourceDetail,
    confidence: item.confidence,
    needsReview: item.needsReview !== false
  }));

  const saveQuickAdd = document.getElementById('parsed-meal-save-quickadd');
  const saveItems = [];
  if (saveQuickAdd && saveQuickAdd.checked) {
    if (editedItems.length === 1) {
      const item = editedItems[0];
      const qty = Number(item.quantity) || 1;
      const perUnit = (v) => Number((Number(v || 0) / qty).toFixed(2));
      saveItems.push({
        name: item.itemName,
        quantity: 1,
        unit: item.unit || 'serving',
        calories: perUnit(item.calories),
        protein: perUnit(item.protein),
        carbs: perUnit(item.carbs),
        fiber: item.fiber == null ? null : perUnit(item.fiber),
        fat: perUnit(item.fat),
        source: parseSource,
        sourceDetail: 'Saved from parsed meal'
      });
    } else {
      saveItems.push(buildSavedMealQuickAddPayload({
        name: state.parsedMeal.mealName || 'Meal',
        quantity: state.parsedMeal.mealQuantity || 1,
        unit: state.parsedMeal.mealUnit || 'serving',
        components: editedItems,
        source: parseSource,
        sourceDetail: 'Saved from parsed meal'
      }));
    }
  }

  const unlockEditor = lockMealEditor();
  const visibleSaveButton = parsedItemsContainerEl.querySelector('#parsed-meal-save-btn');
  const saveLabel = visibleSaveButton?.textContent;
  if (visibleSaveButton) visibleSaveButton.textContent = 'Saving…';
  try {
    await postParsedMeal('/api/entries/bulk', {
      consumedAt,
      items,
      saveItems,
      mealName: state.parsedMeal.mealName || undefined,
      mealQuantity: state.parsedMeal.mealQuantity || undefined,
      mealUnit: state.parsedMeal.mealUnit || undefined,
      itemsAreMealUnit: items.length > 1,
      source: parseSource,
      sourceDetail: parseSourceDetail
    });

    mealTextEl.value = '';
    state.parsedMeal = null;
    clearMealImageSelection();
    parsedItemsContainerEl.innerHTML = '';
    saveParsedBtnEl.disabled = true;
    await refreshAfterMealSave('Saved parsed items.');
    if (saveItems.length) {
      await loadQuickEntries({ force: true });
    }
  } catch (error) {
    setActionBanner(error.message, 'error');
  } finally {
    if (visibleSaveButton) visibleSaveButton.textContent = saveLabel;
    unlockEditor();
  }
});

quickAddBtnEl.addEventListener('click', async () => {
  if (state.quickAddBusy) return;
  const selectedTemplate = getSelectedQuickTemplate();
  if (!quickAddPortion(selectedTemplate, quickMultiplierEl.value)) {
    return;
  }

  state.quickAddBusy = true;
  quickAddBtnEl.disabled = true;
  quickEditToggleBtnEl.disabled = true;
  quickAddBtnEl.textContent = 'Adding…';
  renderQuickMultiplierShortcuts();
  try {
    if (selectedTemplate.type === 'saved') {
      const consumedAt = mealConsumedAt();
      await quickAddById(selectedTemplate.id);
      // Saved items are not reloaded after logging, so keep the shown date current.
      const savedItem = state.savedItems.find((item) => item.id === selectedTemplate.id);
      if (savedItem && !(new Date(savedItem.lastUsedAt || 0) > new Date(consumedAt))) {
        savedItem.lastUsedAt = consumedAt;
      }
    } else {
      await quickAddByTemplate(selectedTemplate);
    }
    await refreshAfterMealSave('Quick add logged.');
  } catch (error) {
    setActionBanner(error.message, 'error');
  } finally {
    state.quickAddBusy = false;
    quickAddBtnEl.textContent = 'Add';
    selectQuickEntry(state.quickSelectedKey);
  }
});

if (copyYesterdayBtnEl) {
  copyYesterdayBtnEl.addEventListener('click', async () => {
    copyYesterdayBtnEl.disabled = true;
    try {
      const result = await copyYesterdayEntries();
      setActionBanner(
        result.copiedCount > 0 ? `Copied ${result.copiedCount} item${result.copiedCount === 1 ? '' : 's'} from yesterday.` : 'No entries found for yesterday.',
        result.copiedCount > 0 ? 'success' : 'info'
      );
    } catch (error) {
      setActionBanner(error.message, 'error');
    } finally {
      copyYesterdayBtnEl.disabled = false;
    }
  });
}

quickSearchEl.addEventListener('input', () => {
  state.quickSearchText = quickSearchEl.value;
  quickSearchClearEl.hidden = !state.quickSearchText;
  renderSavedItems();
});
quickSearchClearEl.addEventListener('click', () => {
  quickSearchEl.value = '';
  state.quickSearchText = '';
  quickSearchClearEl.hidden = true;
  renderSavedItems();
  quickSearchEl.focus();
});

document.querySelectorAll('[data-quick-source]').forEach((button) => {
  button.addEventListener('click', () => setQuickSourceFilter(button.dataset.quickSource));
});

document.querySelectorAll('[data-quick-multiplier]').forEach((button) => {
  button.addEventListener('click', () => setQuickMultiplierShortcut(button.dataset.quickMultiplier));
});

if (quickMultiplierEl) {
  quickMultiplierEl.addEventListener('input', renderQuickAddPreview);
}

if (quickSelectEl) {
  quickSelectEl.addEventListener('change', () => {
    selectQuickEntry(quickSelectEl.value);
  });
}

quickEditToggleBtnEl.addEventListener('click', () => {
  const selectedTemplate = getSelectedQuickTemplate();
  if (!selectedTemplate) return;

  const selected = getSelectedSavedItem();

  showEntryModal(
    {
      itemName: selectedTemplate.name,
      quantity: selectedTemplate.quantity,
      unit: selectedTemplate.unit || 'serving',
      calories: selectedTemplate.calories,
      protein: selectedTemplate.protein,
      carbs: selectedTemplate.carbs,
      fiber: selectedTemplate.fiber ?? null,
      fat: selectedTemplate.fat,
      components: selectedTemplate.components
    },
    {
      title: 'Edit Quick Add',
      onDelete: selected ? async () => {
        const confirmed = window.confirm(`Delete quick add item "${selected.name}"?`);
        if (!confirmed) return;
        try {
          await api(`/api/saved-items/${selected.id}`, { method: 'DELETE' });
          setActionBanner('Quick add item deleted.', 'success');
          await loadQuickEntries({ force: true });
          await refreshDashboard();
        } catch (error) {
          setActionBanner(error.message, 'error');
        }
      } : null,
      onSave: async (values) => {
        const payload = {
          name: values.itemName,
          quantity: values.quantity,
          unit: values.unit,
          calories: values.calories,
          protein: values.protein,
          carbs: values.carbs,
          fiber: values.fiber ?? null,
      fat: values.fat,
          components: savedItemComponents(selectedTemplate)
        };
        try {
          if (selected) {
            await api(`/api/saved-items/${selected.id}`, {
              method: 'PUT',
              body: JSON.stringify(payload)
            });
            setActionBanner('Quick add item updated.', 'success');
          } else {
            await api('/api/saved-items', {
              method: 'POST',
              body: JSON.stringify(payload)
            });
            setActionBanner('Quick add item saved.', 'success');
          }
          await loadQuickEntries({ force: true });
          await refreshDashboard();
        } catch (error) {
          setActionBanner(error.message, 'error');
        }
      }
    }
  );
});

entriesByDayEl.addEventListener('click', async (event) => {
  const target = event.target;
  if (!(target instanceof HTMLElement)) {
    return;
  }

  const groupAction = target.dataset.action;
  const groupId = target.dataset.mealGroup;

  if (groupAction === 'edit-group' && groupId) {
    const mealEntry = (macroEntrySelectionRows()).find(e => e.mealGroup === groupId);
    showCombineModal([], {
      name: mealEntry?.mealName || 'Meal',
      quantity: mealEntry?.mealQuantity || 1,
      unit: mealEntry?.mealUnit || 'serving',
      mealGroup: groupId,
      consumedAt: mealEntry?.consumedAt,
      onCopyToToday: buildCopyMealToTodayHandler(groupId, mealEntry),
      onSave: async (name, quantity, unit, consumedAt) => {
        try {
          await api(`/api/meal-group/${encodeURIComponent(groupId)}/scale`, {
            method: 'PUT',
            body: JSON.stringify({ quantity, unit, name: name || undefined, consumedAt })
          });
          setActionBanner('Meal updated.', 'success');
          await refreshDashboard();
        } catch (error) {
          setActionBanner(error.message, 'error');
        }
      }
    });
    return;
  }

  const groupHeader = target.closest('.meal-group-header');
  if (groupHeader && !target.closest('button') && !target.closest('input')) {
    const toggleGroupId = groupHeader.dataset.mealGroup;
    if (toggleGroupId) {
      if (state.expandedMealGroups.has(toggleGroupId)) {
        state.expandedMealGroups.delete(toggleGroupId);
      } else {
        state.expandedMealGroups.add(toggleGroupId);
      }
      renderDashboard(state.dashboardData);
      return;
    }
  }

});




function normalizedAppRoute(pageKey, healthPage) {
  if (pageKey === 'analysis') {
    return { page: 'insights', healthPage: null };
  }
  if (pageKey === 'weight' || pageKey === 'sleep' || pageKey === 'activity' || pageKey === 'sexual-activity') {
    return { page: 'health', healthPage: pageKey };
  }
  if (!appPages[pageKey]) {
    return { page: 'today', healthPage: null };
  }
  return { page: pageKey, healthPage: pageKey === 'health' ? healthPage : null };
}

function routeFromLocation() {
  const raw = String(window.location.hash || '')
    .replace(/^#\/?/, '')
    .toLowerCase();
  if (!raw) {
    return { page: 'today', healthPage: null };
  }
  const [page, detail] = raw.split('/');
  if (page === 'health') {
    return normalizedAppRoute('health', detail || state.selectedHealthPage || 'sleep');
  }
  return normalizedAppRoute(page);
}

function updateLocationRoute(page, healthPage, replace = false) {
  const hash = page === 'health'
    ? `#health/${healthPage || state.selectedHealthPage || 'sleep'}`
    : `#${page}`;
  if (window.location.hash === hash) {
    return;
  }
  const method = replace ? 'replaceState' : 'pushState';
  window.history[method]({}, '', hash);
}

function renderHealthPage(pageKey, options = {}) {
  const sexualActivityVisible = Boolean(
    state.features?.sexualActivity && state.sexualActivityPageVisible !== false
  );
  if (pageKey === 'sexual-activity' && !sexualActivityVisible) {
    pageKey = 'sleep';
  }
  if (!healthPanes[pageKey]) {
    pageKey = 'sleep';
  }

  const previousPage = state.selectedHealthPage;
  if (state.selectedPage === 'health' && previousPage && previousPage !== pageKey) {
    state.healthScrollPositions[previousPage] = window.scrollY;
  }
  state.selectedHealthPage = pageKey;

  for (const [key, pane] of Object.entries(healthPanes)) {
    if (!pane) continue;
    const active = key === pageKey;
    pane.hidden = !active;
    pane.classList.toggle('is-active', active);
  }
  for (const item of healthPageMenuItems) {
    const active = item.dataset.healthPage === pageKey;
    item.classList.toggle('is-active', active);
    item.setAttribute('aria-selected', String(active));
    item.tabIndex = active ? 0 : -1;
  }

  renderCoachForPage(pageKey);

  if (options.updateRoute !== false && state.selectedPage === 'health') {
    updateLocationRoute('health', pageKey);
  }
  if (options.restoreScroll !== false && state.selectedPage === 'health' && previousPage !== pageKey) {
    window.requestAnimationFrame(() => {
      window.scrollTo({ top: state.healthScrollPositions[pageKey] || 0, behavior: 'auto' });
    });
  }
}

function renderActivePage(pageKey, options = {}) {
  const route = normalizedAppRoute(pageKey, options.healthPage);
  pageKey = route.page;
  const previousPage = state.selectedPage;
  if (previousPage && previousPage !== pageKey) {
    state.pageScrollPositions[previousPage] = window.scrollY;
    if (previousPage === 'health') {
      state.healthScrollPositions[state.selectedHealthPage] = window.scrollY;
    }
  }

  state.selectedPage = pageKey;
  for (const [key, section] of Object.entries(appPages)) {
    if (!section) {
      continue;
    }
    const active = key === pageKey;
    section.hidden = !active;
    section.classList.toggle('is-active', active);
  }
  for (const item of pageMenuItems) {
    item.classList.toggle('is-active', item.dataset.page === pageKey);
    if (item.dataset.page === pageKey) {
      item.setAttribute('aria-current', 'page');
    } else {
      item.removeAttribute('aria-current');
    }
  }

  if (pageKey === 'health') {
    renderHealthPage(route.healthPage || state.selectedHealthPage || 'sleep', {
      updateRoute: false,
      restoreScroll: false
    });
  } else {
    renderCoachForPage(pageKey);
  }

  if (options.updateRoute !== false) {
    updateLocationRoute(pageKey, pageKey === 'health' ? state.selectedHealthPage : null);
  }
  if (options.restoreScroll !== false && previousPage !== pageKey) {
    const scrollTop = pageKey === 'health'
      ? state.healthScrollPositions[state.selectedHealthPage] || state.pageScrollPositions.health || 0
      : state.pageScrollPositions[pageKey] || 0;
    window.requestAnimationFrame(() => {
      window.scrollTo({ top: scrollTop, behavior: 'auto' });
    });
  }
}

function drawSimpleLineChart(canvasEl, rows, labelKey, valueKey, options = {}) {
  if (!canvasEl) {
    return;
  }
  const ctx = canvasEl.getContext('2d');
  if (!ctx) {
    return;
  }
  const baseline = options.baseline === 'range' ? 'range' : 'zero';
  const showYAxis = Boolean(options.showYAxis);
  const showXAxisLabels = options.showXAxisLabels !== false;
  const yTickCount = Math.max(2, Number(options.yTickCount || 4));
  const showTrendLine = options.showTrendLine !== false;
  const trendLineMode = options.trendLineMode === 'average' ? 'average' : 'regression';
  const averageValueEl = options.averageValueEl || null;
  const tooltipEl = options.tooltipEl || null;
  const tooltipUnit = options.tooltipUnit || '';
  const timeKey = options.timeKey || null;
  const dpr = window.devicePixelRatio || 1;
  const width = Math.max(
    200,
    Math.floor(canvasEl.clientWidth || canvasEl.parentElement?.clientWidth || 0)
  );
  const height = 130;
  canvasEl.style.width = '100%';
  canvasEl.style.height = `${height}px`;
  canvasEl.width = width * dpr;
  canvasEl.height = height * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);

  if (!rows.length) {
    if (averageValueEl) {
      averageValueEl.textContent = 'none';
    }
    ctx.fillStyle = 'rgba(160, 180, 204, 0.85)';
    ctx.font = '13px sans-serif';
    ctx.fillText('No data yet', 12, 24);
    return;
  }

  const pad = {
    top: 16,
    right: 14,
    bottom: showXAxisLabels ? 24 : 10,
    left: showYAxis ? 48 : 30
  };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  // Time-based x positioning
  let tMin = 0, tSpan = 1;
  if (timeKey && rows.length >= 2) {
    const times = rows.map(r => Number(r[timeKey] || 0));
    tMin = Math.min(...times);
    const tMax = Math.max(...times);
    tSpan = Math.max(tMax - tMin, 1);
  }
  function xForIndex(index) {
    if (timeKey && rows.length >= 2) {
      const t = Number(rows[index][timeKey] || 0);
      return pad.left + ((t - tMin) / tSpan) * plotW;
    }
    return pad.left + (index / Math.max(rows.length - 1, 1)) * plotW;
  }

  const values = rows.map((row) => Number(row[valueKey] || 0));
  const maxValue = Math.max(...values, 1);
  const minValue = Math.min(...values);
  // Extract target early so the Y axis always encompasses it
  const targetKey = options.targetKey || null;
  const rowTargetValues = targetKey
    ? rows.map((row) => Number(row[targetKey] || 0)).filter((value) => Number.isFinite(value) && value > 0)
    : [];
  const targetValue = Number.isFinite(options.targetValue) && options.targetValue > 0
    ? options.targetValue : null;
  let yMin = baseline === 'range' ? minValue : 0;
  let yMax = baseline === 'range' ? maxValue : maxValue;
  const yTargetValues = rowTargetValues.length ? rowTargetValues : (targetValue !== null ? [targetValue] : []);
  if (yTargetValues.length) {
    yMin = Math.min(yMin, ...yTargetValues);
    yMax = Math.max(yMax, ...yTargetValues);
  }
  const hasFlatRange = baseline === 'range' && Math.abs(yMax - yMin) < 0.0001;
  const ySpan = hasFlatRange ? 1 : Math.max(yMax - yMin, 1);

  if (showYAxis) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
    ctx.fillStyle = 'rgba(160, 180, 204, 0.85)';
    ctx.lineWidth = 1;
    ctx.font = '11px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';

    for (let i = 0; i <= yTickCount; i += 1) {
      const ratio = i / yTickCount;
      const tickValue = yMax - ratio * ySpan;
      const y = pad.top + ratio * plotH;
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(pad.left + plotW, y);
      ctx.stroke();
      ctx.fillText(fmtNumber(tickValue), pad.left - 6, y);
    }

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
    ctx.beginPath();
    ctx.moveTo(pad.left, pad.top);
    ctx.lineTo(pad.left, pad.top + plotH);
    ctx.stroke();
    ctx.restore();
  } else {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(pad.left, pad.top);
    ctx.lineTo(pad.left, pad.top + plotH);
    ctx.lineTo(pad.left + plotW, pad.top + plotH);
    ctx.stroke();
  }

  ctx.shadowBlur = 10;
  ctx.shadowColor = 'rgba(0, 207, 255, 0.75)';
  ctx.strokeStyle = '#00cfff';
  ctx.lineWidth = 2;
  const coords = [];
  ctx.beginPath();
  rows.forEach((row, index) => {
    const x = xForIndex(index);
    const value = Number(row[valueKey] || 0);
    const y = hasFlatRange
      ? pad.top + plotH / 2
      : pad.top + plotH - ((value - yMin) / ySpan) * plotH;
    coords.push({ x, y, label: row[labelKey], value });
    if (index === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();

  const maxDotsForSize = 60;
  const dotRadius = coords.length > maxDotsForSize ? 1.5 : 2.4;
  ctx.fillStyle = '#00cfff';
  for (const p of coords) {
    ctx.beginPath();
    ctx.arc(p.x, p.y, dotRadius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.shadowBlur = 0;

  // Optional amber target line/path (always in range because yMin/yMax were extended above)
  if (rowTargetValues.length >= 2 && rows.length >= 2) {
    ctx.save();
    ctx.shadowBlur = 8;
    ctx.shadowColor = 'rgba(255, 202, 40, 0.8)';
    ctx.beginPath();
    ctx.setLineDash([5, 4]);
    let startedTargetLine = false;
    for (let i = 0; i < rows.length; i += 1) {
      const pointTarget = Number(rows[i][targetKey] || 0);
      if (!Number.isFinite(pointTarget) || pointTarget <= 0) {
        startedTargetLine = false;
        continue;
      }
      const targetY = hasFlatRange
        ? pad.top + plotH / 2
        : pad.top + plotH - ((pointTarget - yMin) / ySpan) * plotH;
      if (!startedTargetLine) {
        ctx.moveTo(xForIndex(i), targetY);
        startedTargetLine = true;
      } else {
        ctx.lineTo(xForIndex(i), targetY);
      }
    }
    ctx.strokeStyle = 'rgba(255, 202, 40, 0.95)';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  } else {
    const flatTargetValue = rowTargetValues.length ? rowTargetValues[rowTargetValues.length - 1] : targetValue;
    if (flatTargetValue !== null && Number.isFinite(flatTargetValue) && flatTargetValue > 0) {
      const targetY = hasFlatRange
        ? pad.top + plotH / 2
        : pad.top + plotH - ((flatTargetValue - yMin) / ySpan) * plotH;
      ctx.save();
      ctx.shadowBlur = 8;
      ctx.shadowColor = 'rgba(255, 202, 40, 0.8)';
      ctx.beginPath();
      ctx.setLineDash([5, 4]);
      ctx.moveTo(pad.left, targetY);
      ctx.lineTo(pad.left + plotW, targetY);
      ctx.strokeStyle = 'rgba(255, 202, 40, 0.95)';
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }
  }

  if (showTrendLine && rows.length >= 2) {
    if (trendLineMode === 'average') {
      const average = rows.reduce((sum, row) => sum + Number(row[valueKey] || 0), 0) / rows.length;
      const avgY = hasFlatRange
        ? pad.top + plotH / 2
        : pad.top + plotH - ((average - yMin) / ySpan) * plotH;

      ctx.save();
      ctx.shadowBlur = 8;
      ctx.shadowColor = 'rgba(5, 255, 161, 0.8)';
      ctx.beginPath();
      ctx.setLineDash([5, 4]);
      ctx.moveTo(pad.left, avgY);
      ctx.lineTo(pad.left + plotW, avgY);
      ctx.strokeStyle = 'rgba(5, 255, 161, 0.95)';
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.setLineDash([]);
      if (averageValueEl) {
        averageValueEl.textContent = fmtNumber(average);
      } else {
        ctx.fillStyle = 'rgba(5, 255, 161, 0.95)';
        ctx.font = '11px system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'bottom';
        ctx.fillText(`Avg ${fmtNumber(average)}`, width - pad.right, Math.max(12, avgY - 3));
      }
      ctx.restore();
    } else {

    const n = rows.length;
    let sumX = 0;
    let sumY = 0;
    let sumXY = 0;
    let sumX2 = 0;
    for (let i = 0; i < n; i += 1) {
      const x = i;
      const y = Number(rows[i][valueKey] || 0);
      sumX += x;
      sumY += y;
      sumXY += x * y;
      sumX2 += x * x;
    }
    const denominator = n * sumX2 - sumX * sumX;
    if (Math.abs(denominator) > 0.000001) {
      const slope = (n * sumXY - sumX * sumY) / denominator;
      const intercept = (sumY - slope * sumX) / n;
      const startValue = intercept;
      const endValue = slope * (n - 1) + intercept;
      const startY = hasFlatRange
        ? pad.top + plotH / 2
        : pad.top + plotH - ((startValue - yMin) / ySpan) * plotH;
      const endY = hasFlatRange
        ? pad.top + plotH / 2
        : pad.top + plotH - ((endValue - yMin) / ySpan) * plotH;

      ctx.save();
      ctx.shadowBlur = 8;
      ctx.shadowColor = 'rgba(255, 202, 40, 0.8)';
      ctx.beginPath();
      ctx.setLineDash([5, 4]);
      ctx.moveTo(pad.left, startY);
      ctx.lineTo(pad.left + plotW, endY);
      ctx.strokeStyle = 'rgba(255, 202, 40, 0.95)';
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }
    }
  }

  if (averageValueEl && !(showTrendLine && rows.length >= 2 && trendLineMode === 'average')) {
    averageValueEl.textContent = 'none';
  }

  if (showXAxisLabels) {
    ctx.fillStyle = 'rgba(160, 180, 204, 0.85)';
    ctx.font = '11px sans-serif';
    const xLabelCount = options.xLabelCount || 2;
    if (xLabelCount <= 2 || rows.length <= 2) {
      ctx.fillText(String(rows[0][labelKey] || ''), pad.left, height - 6);
      ctx.textAlign = 'right';
      ctx.fillText(String(rows[rows.length - 1][labelKey] || ''), width - pad.right, height - 6);
      ctx.textAlign = 'left';
    } else if (timeKey && rows.length >= 2) {
      // Place labels at evenly-spaced time intervals
      const count = Math.min(xLabelCount, rows.length);
      for (let i = 0; i < count; i++) {
        const tTarget = tMin + (i / (count - 1)) * tSpan;
        // Find the row closest to this time
        let bestIdx = 0, bestDist = Infinity;
        for (let j = 0; j < rows.length; j++) {
          const d = Math.abs(Number(rows[j][timeKey]) - tTarget);
          if (d < bestDist) { bestDist = d; bestIdx = j; }
        }
        const x = xForIndex(bestIdx);
        if (i === 0) ctx.textAlign = 'left';
        else if (i === count - 1) ctx.textAlign = 'right';
        else ctx.textAlign = 'center';
        ctx.fillText(String(rows[bestIdx][labelKey] || ''), x, height - 6);
      }
      ctx.textAlign = 'left';
    } else {
      const count = Math.min(xLabelCount, rows.length);
      for (let i = 0; i < count; i++) {
        const idx = Math.round(i * (rows.length - 1) / (count - 1));
        const x = xForIndex(idx);
        if (i === 0) ctx.textAlign = 'left';
        else if (i === count - 1) ctx.textAlign = 'right';
        else ctx.textAlign = 'center';
        ctx.fillText(String(rows[idx][labelKey] || ''), x, height - 6);
      }
      ctx.textAlign = 'left';
    }
  }

  if (tooltipEl && coords.length) {
    bindSimpleChartTooltip(canvasEl, tooltipEl, coords, tooltipUnit);
  }
}

function bindSimpleChartTooltip(canvasEl, tooltipEl, coords, unit) {
  const key = '_simpleChartTooltipBound';
  // Store coords for reuse; always update on redraw
  canvasEl._tooltipCoords = coords;
  canvasEl._tooltipUnit = unit;
  canvasEl._tooltipEl = tooltipEl;

  if (canvasEl[key]) {
    return;
  }

  function showTooltip(clientX, clientY, persist) {
    const pts = canvasEl._tooltipCoords;
    const tip = canvasEl._tooltipEl;
    const u = canvasEl._tooltipUnit || '';
    if (!pts || !pts.length || !tip) return;

    const rect = canvasEl.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const scaleX = canvasEl.width / rect.width;
    const scaleY = canvasEl.height / rect.height;
    const x = (clientX - rect.left) * scaleX;
    const y = (clientY - rect.top) * scaleY;

    let nearest = null;
    let minDist = Number.POSITIVE_INFINITY;
    for (const point of pts) {
      const dx = point.x - x;
      const dy = point.y - y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < minDist) {
        minDist = dist;
        nearest = point;
      }
    }

    const threshold = persist ? 42 : 40;
    if (!nearest || minDist > threshold) {
      tip.hidden = true;
      return;
    }

    const suffix = u ? ` ${u}` : '';
    tip.textContent = `${nearest.label}: ${fmtNumber(nearest.value)}${suffix}`;
    tip.hidden = false;

    const wrap = canvasEl.parentElement;
    if (!wrap) return;

    const wrapRect = wrap.getBoundingClientRect();
    const canvasOffsetX = rect.left - wrapRect.left;
    const canvasOffsetY = rect.top - wrapRect.top;
    const cssX = nearest.x / scaleX;
    const cssY = nearest.y / scaleY;

    const tipW = tip.offsetWidth || 0;
    const tipH = tip.offsetHeight || 0;
    const minLeft = tipW / 2 + 8;
    const maxLeft = wrap.clientWidth - tipW / 2 - 8;

    const left = Math.min(Math.max(canvasOffsetX + cssX, minLeft), maxLeft);
    const top = Math.max(canvasOffsetY + cssY, tipH + 10);

    tip.style.left = `${left}px`;
    tip.style.top = `${top}px`;
  }

  canvasEl.addEventListener('mousemove', (e) => showTooltip(e.clientX, e.clientY, false));
  canvasEl.addEventListener('mouseleave', () => { canvasEl._tooltipEl.hidden = true; });
  canvasEl.addEventListener('click', (e) => showTooltip(e.clientX, e.clientY, true));
  canvasEl.addEventListener('touchstart', (e) => {
    const touch = e.touches && e.touches[0];
    if (!touch) return;
    showTooltip(touch.clientX, touch.clientY, true);
    e.preventDefault();
  }, { passive: false });

  canvasEl[key] = true;
}

function renderWeightChart() {
  drawSimpleLineChart(weightCanvasEl, state.weightChartRows, 'label', 'value', {
    baseline: 'range',
    showYAxis: true,
    showXAxisLabels: true,
    xLabelCount: 4,
    timeKey: 'time',
    yTickCount: 4,
    showTrendLine: true,
    trendLineMode: 'average',
    averageValueEl: weightAverageValueEl,
    targetKey: 'targetValue',
    targetValue: state.weightTarget,
    tooltipEl: weightTooltipEl,
    tooltipUnit: 'lbs'
  });
  if (weightTargetDisplayEl) {
    if (state.weightTarget != null) {
      const dateStr = state.weightTargetData?.targetDate;
      const parsed = dateStr ? new Date(dateStr) : null;
      const datePart = parsed && !isNaN(parsed) ? ` (${parsed.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })})` : '';
      weightTargetDisplayEl.textContent = `${fmtNumber(state.weightTarget)}${datePart}`;
    } else {
      weightTargetDisplayEl.textContent = '—';
    }
  }
}

function renderWorkoutStats(entries) {
  const periodDays = state.workoutSnapshotPeriod === 'annual' ? 365 : state.workoutSnapshotPeriod === 'monthly' ? 30 : 7;
  const daysCounted = Math.min(periodDays, state.workoutDaysCounted);
  const today = getLocalIsoDay();
  const startDay = shiftIsoDay(today, -(periodDays - 1));
  const recent = (entries || []).filter((e) => {
    const day = e.day || getLocalIsoDay(e.loggedAt);
    return day >= startDay && day <= today;
  });
  const activeDays = new Set(recent.map((e) => e.day || getLocalIsoDay(e.loggedAt))).size;
  const weeks = Math.max(daysCounted, 1) / 7;
  const avgWorkouts = activeDays / weeks;
  const avgCal = recent.reduce((sum, e) => sum + Number(e.caloriesBurned ?? e.calories ?? 0), 0) / weeks;
  if (avgWorkoutsPerWeekEl) {
    avgWorkoutsPerWeekEl.textContent = daysCounted ? avgWorkouts.toFixed(1) : '—';
  }
  if (avgCalBurnedPerWeekEl) {
    avgCalBurnedPerWeekEl.textContent = daysCounted ? Math.round(avgCal).toLocaleString() : '—';
  }
  const targets = state.dashboardData?.targets || {};
  const wktTarget = Number(targets.workouts || 0);
  const calTarget = Number(targets.workout_calories || 0);
  if (workoutStatTargetEl) {
    workoutStatTargetEl.textContent = wktTarget > 0 ? `Target: ${wktTarget}/wk` : '—';
  }
  if (workoutCalStatTargetEl) {
    workoutCalStatTargetEl.textContent = calTarget > 0 ? `Target: ${fmtNumber(calTarget)}/wk` : '—';
  }
  if (workoutStatsNoteEl) {
    workoutStatsNoteEl.textContent = recent.length
      ? `Based on ${activeDays} active ${activeDays === 1 ? 'day' : 'days'} across ${daysCounted} days counted.`
      : '';
  }
}

function drawWorkoutOccurrenceChart(entries, period) {
  if (!workoutCanvasEl) {
    return;
  }

  const dpr = window.devicePixelRatio || 1;
  const cssWidth = Math.max(200, Math.floor(workoutCanvasEl.clientWidth || workoutCanvasEl.parentElement?.clientWidth || 0));
  const cssHeight = 64;
  workoutCanvasEl.style.width = '100%';
  workoutCanvasEl.style.height = `${cssHeight}px`;
  workoutCanvasEl.width = cssWidth * dpr;
  workoutCanvasEl.height = cssHeight * dpr;

  const ctx = workoutCanvasEl.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssWidth, cssHeight);

  const today = getLocalIsoDay();

  const workoutDays = new Set();
  for (const entry of entries || []) {
    if (entry.day) {
      workoutDays.add(entry.day);
    } else {
      workoutDays.add(getLocalIsoDay(entry.loggedAt));
    }
  }

  const periodDays = period === 'annual' ? 365 : period === 'monthly' ? 30 : 7;
  const startDay = shiftIsoDay(today, -(periodDays - 1));
  const points = [];
  if (period === 'annual') {
    for (let w = 51; w >= 0; w -= 1) {
      const weekEndDay = shiftIsoDay(today, -w * 7);
      const weekStartDay = w === 51 ? startDay : shiftIsoDay(weekEndDay, -6);
      let count = 0;
      for (let d = 0; d <= (w === 51 ? 7 : 6); d += 1) {
        if (workoutDays.has(shiftIsoDay(weekStartDay, d))) {
          count += 1;
        }
      }
      points.push({ day: weekStartDay, active: count > 0, count });
    }
  } else {
    const numDays = period === 'monthly' ? 30 : 7;
    for (let i = numDays - 1; i >= 0; i -= 1) {
      const day = shiftIsoDay(today, -i);
      points.push({ day, active: workoutDays.has(day), isToday: day === today });
    }
  }

  const activeCount = [...workoutDays].filter((day) => day >= startDay && day <= today).length;
  if (workoutOccurrenceStatEl) {
    workoutOccurrenceStatEl.textContent = `${activeCount} / ${Math.min(periodDays, state.workoutDaysCounted)} days active`;
  }

  const padX = 10;
  const labelH = 14;
  const plotH = cssHeight - labelH;
  const dotY = plotH / 2;
  const plotW = cssWidth - padX * 2;
  const maxDotR = period === 'weekly' ? 10 : period === 'monthly' ? 5 : 4;
  const spacingRaw = points.length > 1 ? plotW / (points.length - 1) : plotW;
  const dotR = Math.min(maxDotR, spacingRaw / 2 - 1);

  const activeColor = 'rgba(5, 255, 161, 0.95)';
  const inactiveStroke = 'rgba(255, 255, 255, 0.13)';
  const todayStroke = 'rgba(0, 207, 255, 0.45)';

  for (let i = 0; i < points.length; i += 1) {
    const p = points[i];
    const x = padX + (points.length > 1 ? (i / (points.length - 1)) * plotW : plotW / 2);

    if (p.active) {
      ctx.save();
      ctx.shadowBlur = 10;
      ctx.shadowColor = 'rgba(5, 255, 161, 0.65)';
      ctx.beginPath();
      ctx.arc(x, dotY, dotR, 0, Math.PI * 2);
      ctx.fillStyle = activeColor;
      ctx.fill();
      ctx.restore();
    } else {
      ctx.beginPath();
      ctx.arc(x, dotY, dotR, 0, Math.PI * 2);
      ctx.strokeStyle = p.isToday ? todayStroke : inactiveStroke;
      ctx.lineWidth = p.isToday ? 1.5 : 1;
      ctx.stroke();
    }
  }

  ctx.fillStyle = 'rgba(160, 180, 204, 0.6)';
  ctx.font = '10px system-ui, -apple-system, sans-serif';
  ctx.textBaseline = 'bottom';
  const labelY = cssHeight - 1;
  const DAY_ABBREVS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

  if (period === 'weekly') {
    for (let i = 0; i < points.length; i += 1) {
      const x = padX + (i / (points.length - 1)) * plotW;
      const d = fromIsoDayLocal(points[i].day);
      ctx.textAlign = 'center';
      ctx.fillText(DAY_ABBREVS[d.getDay()], x, labelY);
    }
  } else if (period === 'monthly') {
    ctx.textAlign = 'left';
    ctx.fillText(fromIsoDayLocal(points[0].day).toLocaleDateString([], { month: 'short', day: 'numeric' }), padX, labelY);
    ctx.textAlign = 'right';
    ctx.fillText(fromIsoDayLocal(points[points.length - 1].day).toLocaleDateString([], { month: 'short', day: 'numeric' }), cssWidth - padX, labelY);
  } else {
    let lastMonth = -1;
    for (let i = 0; i < points.length; i += 1) {
      const d = fromIsoDayLocal(points[i].day);
      const month = d.getMonth();
      if (month !== lastMonth) {
        lastMonth = month;
        const x = padX + (i / (points.length - 1)) * plotW;
        ctx.textAlign = i === 0 ? 'left' : i >= points.length - 2 ? 'right' : 'center';
        ctx.fillText(d.toLocaleDateString([], { month: 'short' }), x, labelY);
      }
    }
  }

  workoutCanvasEl.setAttribute('aria-label', `${period === 'annual' ? '52-week' : period === 'monthly' ? '30-day' : '7-day'} workout occurrence chart`);
}

function renderWorkoutCalChart() {
  const rows = state.workoutCalChartRows || [];
  const calTarget = Number(state.dashboardData?.targets?.workout_calories || 0);
  drawSimpleLineChart(workoutCalCanvasEl, rows, 'label', 'value', {
    baseline: 'zero',
    showYAxis: true,
    showXAxisLabels: false,
    yTickCount: 4,
    showTrendLine: true,
    trendLineMode: 'average',
    averageValueEl: workoutCalAverageValueEl,
    targetKey: 'targetValue',
    tooltipEl: workoutCalTooltipEl,
    tooltipUnit: 'cal'
  });
  if (workoutCalTargetDisplayEl) {
    workoutCalTargetDisplayEl.textContent = calTarget > 0
      ? `${fmtNumber(calTarget)} cal/wk`
      : '—';
  }
}

function renderWorkoutChart() {
  drawWorkoutOccurrenceChart(state.workoutOccurrenceRows || state.workoutEntries, state.workoutSnapshotPeriod || 'weekly');
  renderWorkoutCalChart();
}

function bindPageChartsResize() {
  if (pageChartsResizeBound) {
    return;
  }

  window.addEventListener('resize', () => {
    if (pageChartsResizeTimer) {
      window.clearTimeout(pageChartsResizeTimer);
    }
    pageChartsResizeTimer = window.setTimeout(() => {
      pageChartsResizeTimer = null;
      if (state.selectedPage === 'workout') {
        renderWorkoutChart();
      } else if (state.selectedPage === 'health') {
        if (state.selectedHealthPage === 'weight') {
          renderWeightChart();
        } else if (state.selectedHealthPage === 'sleep') {
          renderSleepChart();
        } else if (state.selectedHealthPage === 'activity') {
          renderActivityCharts();
        } else if (state.selectedHealthPage === 'sexual-activity') {
          drawHealthOccurrenceChart(state.healthOccurrenceRows || state.healthEntries, state.healthSnapshotPeriod || 'weekly');
        }
      }
    }, 80);
  });

  pageChartsResizeBound = true;
}

function renderWeightCard(entry) {
  const loggedAt = new Date(entry.loggedAt);
  const dateText = loggedAt.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  const timeText = loggedAt.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  const entryId = safeId(entry.id);
  return `
    <div class="entry-card" data-weight-action="edit" data-weight-id="${entryId}">
      <div class="entry-card-icon entry-card-icon--weight">⚖</div>
      <div class="entry-card-body">
        <div class="entry-card-title">${escapeHtml(dateText)}</div>
        <div class="entry-card-sub">${escapeHtml(timeText)}</div>
      </div>
      <div class="entry-card-value">${fmtNumber(entry.weight)}<small>lbs</small></div>
    </div>
  `;
}


function renderWorkoutCard(entry) {
  const loggedAt = new Date(entry.loggedAt);
  const dateText = loggedAt.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  const intensity = normalizeWorkoutIntensity(entry.intensity);
  const intensityIcon = intensity === 'high' ? '🔥' : intensity === 'medium' ? '⚡' : '🌿';
  const entryId = safeId(entry.id);
  return `
    <div class="entry-card" data-workout-action="edit" data-workout-id="${entryId}">
      <div class="entry-card-icon entry-card-icon--${escapeAttr(intensity)}">${intensityIcon}</div>
      <div class="entry-card-body">
        <div class="entry-card-title">${escapeHtml(entry.description || 'Workout')}</div>
        <div class="entry-card-chips">
          <span class="entry-card-chip">${escapeHtml(dateText)}</span>
          <span class="entry-card-chip">${fmtNumber(entry.durationHours)} hr</span>
          <span class="entry-card-chip entry-card-chip--accent">${fmtNumber(entry.caloriesBurned)} active cal</span>
        </div>
      </div>
    </div>
  `;
}


async function refreshWeightData(options = {}) {
  if (options.reset !== false) { void refreshWaistData(); void refreshCheckins(); }
  if (!weightLogListEl) {
    return;
  }
  const reset = options.reset !== false;
  const paging = reset ? resetLogPaging('weight') : getLogPaging('weight');
  if (paging.loading) {
    return;
  }
  if (reset) {
    state.weightEntries = [];
  }
  paging.loading = true;
  renderPagedLogList({
    kind: 'weight',
    listEl: weightLogListEl,
    entries: state.weightEntries,
    renderCard: renderWeightCard,
    emptyText: 'No weight entries.'
  });

  try {
    const periodToScope = { weekly: 'week', monthly: 'month', annual: 'year' };
    const weightScope = periodToScope[state.weightSnapshotPeriod] || 'week';
    const tz = getTimezone();
    const [response, target, chartResponse] = await Promise.all([
      api(buildLogPageUrl('/api/weights', { scope: weightScope, tz }, paging)),
      reset ? api(`/api/weight-target?tz=${encodeURIComponent(tz)}`) : Promise.resolve(state.weightTargetData || {}),
      reset ? api(`/api/weights?scope=${encodeURIComponent(weightScope)}&tz=${encodeURIComponent(tz)}`) : Promise.resolve({ entries: state.weightChartEntries || [] })
    ]);
    if (getLogPaging('weight') !== paging) return;
    const entries = Array.isArray(response.entries) ? response.entries : [];
    state.weightEntries = reset ? entries : appendUniqueById(state.weightEntries, entries);
    paging.offset += entries.length;
    paging.hasMore = entries.length === LOG_PAGE_SIZE;

    if (reset) {
      state.weightTargetData = target;
      const tw = Number(target?.targetWeight);
      state.weightTarget = Number.isFinite(tw) && tw > 0 ? tw : null;

      const chartEntries = Array.isArray(chartResponse.entries) ? chartResponse.entries : [];
      state.weightChartEntries = chartEntries;
      state.weightChartRows = chartEntries.slice().reverse().map((entry) => ({
        label: new Date(entry.loggedAt).toLocaleDateString(),
        value: Number(entry.weight || 0),
        targetValue: Number(entry.targetWeight || 0),
        time: new Date(entry.loggedAt).getTime()
      }));
      renderWeightChart();
    }
  } catch (error) {
    if (getLogPaging('weight') !== paging) return;
    setActionBanner(error.message, 'error');
  } finally {
    if (getLogPaging('weight') === paging) {
      paging.loading = false;
      renderPagedLogList({
        kind: 'weight',
        listEl: weightLogListEl,
        entries: state.weightEntries,
        renderCard: renderWeightCard,
        emptyText: 'No weight entries.'
      });
      renderCoachForPage('weight');
    }
  }
}


function showWeightTargetModal() {
  let overlay = document.getElementById('entry-modal-overlay');
  if (overlay) overlay.remove();

  const currentWeight = state.weightTargetData?.targetWeight || '';
  const rawDate = state.weightTargetData?.targetDate;
  const parsedDate = rawDate ? new Date(rawDate) : null;
  const currentDate = parsedDate && !isNaN(parsedDate) ? parsedDate.toISOString().slice(0, 10) : getLocalIsoDay();

  overlay = document.createElement('div');
  overlay.id = 'entry-modal-overlay';
  overlay.className = 'combine-modal-overlay';
  overlay.innerHTML = `
    <div class="combine-modal entry-modal">
      <h3>Edit Weight Target</h3>
      <label for="wt-modal-weight">Target Weight</label>
      <input id="wt-modal-weight" type="number" step="0.1" min="0" value="${escapeAttr(currentWeight)}" placeholder="Target" />
      <label for="wt-modal-date">Target Date</label>
      <input id="wt-modal-date" type="date" value="${escapeAttr(currentDate)}" />
      <div class="combine-modal-actions">
        <button type="button" class="btn-danger table-action-btn" id="wt-modal-clear-btn">Clear Target</button>
        <span style="flex:1"></span>
        <button type="button" class="btn-muted table-action-btn" id="wt-modal-cancel-btn">Cancel</button>
        <button type="button" class="btn-success table-action-btn" id="wt-modal-save-btn">Save</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);
  document.getElementById('wt-modal-weight').focus();

  overlay.addEventListener('click', (e) => { if (e.target === overlay && !overlay.dataset.copying) overlay.remove(); });
  document.getElementById('wt-modal-cancel-btn').addEventListener('click', () => overlay.remove());
  const clearWeightTargetButton = document.getElementById('wt-modal-clear-btn');
  clearWeightTargetButton.disabled = !Number.isFinite(Number(currentWeight)) || Number(currentWeight) <= 0;

  clearWeightTargetButton.addEventListener('click', async () => {
    overlay.remove();
    try {
      const response = await api('/api/weight-target', {
        method: 'DELETE',
        body: JSON.stringify({ effectiveDate: getLocalIsoDay(), tz: getTimezone() })
      });
      state.weightTargetData = response;
      state.weightTarget = null;
      setActionBanner('Weight target cleared.', 'success');
      await refreshWeightData();
    } catch (error) {
      setActionBanner(error.message, 'error');
    }
  });

  document.getElementById('wt-modal-save-btn').addEventListener('click', async () => {
    const targetWeight = parseWeightInputValue(document.getElementById('wt-modal-weight').value);
    const targetDate = String(document.getElementById('wt-modal-date').value || '').trim();
    if (!Number.isFinite(targetWeight) || targetWeight <= 0) {
      setActionBanner('Target weight must be greater than 0.', 'error');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) {
      setActionBanner('Target date must be in YYYY-MM-DD format.', 'error');
      return;
    }
    overlay.remove();
    try {
      const response = await api('/api/weight-target', {
        method: 'PUT',
        body: JSON.stringify({ targetWeight, targetDate, effectiveDate: getLocalIsoDay(), tz: getTimezone() })
      });
      state.weightTargetData = response;
      setActionBanner('Weight target updated.', 'success');
      await refreshWeightData();
    } catch (error) {
      setActionBanner(error.message, 'error');
    }
  });

  overlay.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); document.getElementById('wt-modal-save-btn').click(); }
    if (e.key === 'Escape') overlay.remove();
  });
}

async function deleteWeightEntryApi(entryId) {
  try {
    await api(`/api/weights/${entryId}/delete`, { method: 'POST' });
  } catch (error) {
    const firstNotFound = String(error?.message || '').includes('Request failed (404)');
    if (!firstNotFound) {
      throw error;
    }
    try {
      await api(`/api/weights/${entryId}`, { method: 'DELETE' });
    } catch (deleteError) {
      const secondNotFound = String(deleteError?.message || '').includes('Request failed (404)');
      if (!secondNotFound) {
        throw deleteError;
      }
      await api('/api/weights/delete', {
        method: 'POST',
        body: JSON.stringify({ id: entryId })
      });
    }
  }
}

async function updateWorkoutEntryApi(entryId, payload) {
  try {
    await api(`/api/workouts/${entryId}`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    });
  } catch (error) {
    if (!String(error?.message || '').includes('Request failed (404)')) {
      throw error;
    }
    await api(`/api/workouts/${entryId}`, {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  }
}

function estimateWorkoutCalories(text, hours, intensity = 'medium') {
  const durationHours = Math.max(0, Number(hours) || 0);
  const lower = String(text || '').toLowerCase();
  const normalizedIntensity = normalizeWorkoutIntensity(intensity);
  const strengthPattern = /\b(?:lift|lifting|weightlifting|weight\s*training|strength|resistance|bodybuilding|barbell|dumbbell|kettlebell|bench|squat|deadlift|press|curl|pullup|pushup|chest|back|legs?|arms?|shoulders?|upper\s*body|lower\s*body|push\s*day|pull\s*day)\b/i;
  const cardioPattern = /\b(?:run|running|jog|jogging|cycle|cycling|bike|biking|spin|rowing?|swim|swimming|elliptical|stair|hike|hiking)\b/i;
  const category = strengthPattern.test(lower) ? 'strength' : (cardioPattern.test(lower) ? 'cardio' : 'general');
  const activeCaloriesPerHour = {
    strength: { low: 130, medium: 220, high: 380 },
    cardio: { low: 330, medium: 500, high: 650 },
    general: { low: 220, medium: 350, high: 500 }
  };
  return Math.round(durationHours * activeCaloriesPerHour[category][normalizedIntensity]);
}

function normalizeWorkoutDescription(text) {
  const cleaned = String(text || '')
    .replace(/\bwork\s*out\b/gi, 'workout')
    .replace(/\b(?:high|low|medium|moderate|intense|intensity|vigorous|light|easy|recovery|hiit)\b/gi, ' ')
    .replace(/\b(?:workout|training|session)\b/gi, ' ')
    .replace(/\bof\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned;
}

function normalizeWorkoutIntensity(intensity, fallback = 'medium') {
  const normalized = String(intensity || '').trim().toLowerCase();
  if (normalized === 'low' || normalized === 'medium' || normalized === 'high') {
    return normalized;
  }
  return fallback;
}

function parseWorkoutIntensity(text) {
  const lower = String(text || '').toLowerCase();
  if (/\b(high|vigorous|intense|hiit)\b/.test(lower)) {
    return 'high';
  }
  if (/\b(low|light|easy|recovery)\b/.test(lower)) {
    return 'low';
  }
  if (/\b(medium|moderate)\b/.test(lower)) {
    return 'medium';
  }
  return 'medium';
}

function parseWorkoutInput(text) {
  const raw = String(text || '').trim();
  if (!raw) {
    return { description: '', intensity: 'medium', durationHours: 1 };
  }

  let durationHours = 0;
  let description = raw;

  // Pattern: "1.5 Leg work out"
  const leadingHoursWithUnit = raw.match(/^(\d+(?:\.\d+)?)\s*(?:h|hr|hour)s?\b\s+(.+)$/i);
  if (leadingHoursWithUnit) {
    const parsedHours = Number(leadingHoursWithUnit[1]);
    if (Number.isFinite(parsedHours) && parsedHours > 0) {
      durationHours = parsedHours;
      description = leadingHoursWithUnit[2];
    }
  }

  // Pattern: "45 minute chest workout"
  const leadingMinutesWithUnit = raw.match(/^(\d+(?:\.\d+)?)\s*(?:m|min|mins|minute)s?\b\s+(.+)$/i);
  if (leadingMinutesWithUnit) {
    const parsedMinutes = Number(leadingMinutesWithUnit[1]);
    if (!durationHours && Number.isFinite(parsedMinutes) && parsedMinutes > 0) {
      durationHours = parsedMinutes / 60;
      description = leadingMinutesWithUnit[2];
    }
  }

  const leadingHours = raw.match(/^(\d+(?:\.\d+)?)\s+(.+)$/);
  if (leadingHours) {
    const parsedHours = Number(leadingHours[1]);
    if (!durationHours && Number.isFinite(parsedHours) && parsedHours > 0 && parsedHours <= 12) {
      durationHours = parsedHours;
      description = leadingHours[2];
    }
  }

  // Pattern: "Leg workout 1.5h"
  if (!durationHours) {
    const inlineHours = raw.match(/(\d+(?:\.\d+)?)\s*(?:h|hr|hour)s?\b/i);
    if (inlineHours) {
      const parsedHours = Number(inlineHours[1]);
      if (Number.isFinite(parsedHours) && parsedHours > 0) {
        durationHours = parsedHours;
        description = raw.replace(inlineHours[0], ' ');
      }
    }
  }

  if (!durationHours) {
    const inlineMinutes = raw.match(/(\d+(?:\.\d+)?)\s*(?:m|min|mins|minute)s?\b/i);
    if (inlineMinutes) {
      const parsedMinutes = Number(inlineMinutes[1]);
      if (Number.isFinite(parsedMinutes) && parsedMinutes > 0) {
        durationHours = parsedMinutes / 60;
        description = raw.replace(inlineMinutes[0], ' ');
      }
    }
  }

  if (!durationHours) {
    durationHours = 1;
  }

  const normalizedDescription = normalizeWorkoutDescription(description || raw);
  return {
    description: normalizedDescription || normalizeWorkoutDescription(raw) || 'General',
    intensity: parseWorkoutIntensity(raw),
    durationHours
  };
}

// ── Sleep Tracking ──

const SLEEP_QUALITY_LABELS = {
  1: 'Poor',
  2: 'Fair',
  3: 'Okay',
  4: 'Good',
  5: 'Great'
};

function normalizeSleepQuality(value) {
  if (value == null || value === '') return null;
  const quality = Number(value);
  if (!Number.isInteger(quality) || quality < 1 || quality > 5) return null;
  return quality;
}

function sleepQualityLabel(value) {
  const quality = normalizeSleepQuality(value);
  return quality ? SLEEP_QUALITY_LABELS[quality] : 'Not rated';
}

function sleepQualityOptions(selectedValue) {
  const selectedQuality = normalizeSleepQuality(selectedValue);
  return Object.entries(SLEEP_QUALITY_LABELS)
    .map(([value, label]) => {
      const selected = Number(value) === selectedQuality ? ' selected' : '';
      return `<option value="${escapeAttr(value)}"${selected}>${escapeHtml(label)}</option>`;
    })
    .join('');
}

function normalizeSleepNotes(value) {
  const notes = String(value ?? '').trim();
  return notes ? notes : null;
}

function recoveryTime(value) {
  return value ? new Date(value).toLocaleString(undefined, { timeZone: state.recovery?.timezone || getTimezone(), dateStyle: 'medium', timeStyle: 'short' }) : 'Unavailable';
}

function renderRecovery() {
  const panel = document.getElementById('sleep-recovery');
  if (!panel) return;
  const recovery = state.recovery;
  panel.hidden = !recovery?.latest;
  if (panel.hidden) { panel.replaceChildren(); return; }
  const latest = recovery.latest;
  const dayHours = recovery.dailyTotals.find(row => row.day === latest.day)?.totalHours ?? latest.durationHours;
  const value = number => number == null ? 'Unavailable' : fmtNumber(number);
  panel.innerHTML = `
    <div class="recovery-heading"><div><h3>Recovery</h3><p>${escapeHtml(latest.day)} · Oura Cloud</p></div><span>${escapeHtml(recovery.freshness)}</span></div>
    <div class="recovery-metrics">
      <div><strong>${escapeHtml(value(dayHours))}h</strong><span>of ${escapeHtml(value(recovery.targetHours))}h sleep target</span></div>
      <div><strong>${escapeHtml(value(latest.score))}</strong><span>Sleep score</span></div>
      <div><strong>${escapeHtml(value(latest.readiness))}</strong><span>Readiness</span></div>
    </div>
    <p class="muted">Last sync: ${escapeHtml(recoveryTime(recovery.lastSyncedAt))}</p>
    <details><summary>${recovery.days === 7 ? 'Week' : recovery.days === 30 ? 'Month' : 'Year'} trends</summary>
      <div class="recovery-trends">${recovery.trends.map(metric => `<div><span>${escapeHtml(metric.label)}</span><strong>${escapeHtml(value(metric.value))} ${escapeHtml(metric.unit)}</strong><small>${metric.count} nights · ${escapeHtml(metric.direction)}</small></div>`).join('')}</div>
    </details>
    <details><summary>Synced sleep details (${recovery.sessions.length})</summary><div class="recovery-sessions">
      ${recovery.sessions.map(session => `<button type="button" class="btn-secondary" data-recovery-id="${escapeAttr(session.id)}"><span>${escapeHtml(session.day)} · ${session.type === 'long_sleep' ? 'Primary sleep' : escapeHtml(session.type)}</span><strong>${escapeHtml(value(session.durationHours))}h</strong><span>View details &amp; annotations</span></button>`).join('')}
    </div></details>`;
  panel.querySelectorAll('[data-recovery-id]').forEach(button => button.addEventListener('click', () => {
    showRecoveryDetail(recovery.sessions.find(session => session.id === button.dataset.recoveryId));
  }));
}

function showRecoveryDetail(session) {
  if (!session) return;
  document.getElementById('entry-modal-overlay')?.remove();
  const overlay = document.createElement('div');
  overlay.id = 'entry-modal-overlay'; overlay.className = 'combine-modal-overlay';
  overlay.innerHTML = `<div class="combine-modal entry-modal" role="dialog" aria-modal="true" aria-labelledby="recovery-detail-title">
    <h3 id="recovery-detail-title" tabindex="-1">Sleep details · ${escapeHtml(session.day)}</h3>
    <p>Oura Cloud · ${escapeHtml(session.type === 'long_sleep' ? 'Primary sleep' : session.type)}</p>
    <p class="muted">Objective measurements are read-only. Times shown in ${escapeHtml(state.recovery.timezone)}.</p>
    <dl class="recovery-detail-values"><div><dt>Start</dt><dd>${escapeHtml(recoveryTime(session.startedAt))}</dd></div><div><dt>End</dt><dd>${escapeHtml(recoveryTime(session.endedAt))}</dd></div><div><dt>Last synced</dt><dd>${escapeHtml(recoveryTime(session.syncedAt))}</dd></div>
    ${session.fields.map(metric => `<div><dt>${escapeHtml(metric.label)}</dt><dd>${escapeHtml(fmtNumber(metric.value))} ${escapeHtml(metric.unit)}</dd></div>`).join('')}</dl>
    <fieldset><legend>How you felt</legend>
      <label for="recovery-quality">Quality</label><select id="recovery-quality"><option value="">Not rated</option>${sleepQualityOptions(session.annotations.quality)}</select>
      <label for="recovery-wakes">Perceived wake-ups (optional)</label><input id="recovery-wakes" type="number" min="0" max="99" step="1" value="${escapeAttr(session.annotations.wakeUps ?? '')}">
      <label for="recovery-notes">Notes</label><textarea id="recovery-notes" maxlength="1000" rows="3">${escapeHtml(session.annotations.notes || '')}</textarea>
      <p class="muted">Annotations stay separate from synced measurements.</p>
    </fieldset>
    <p id="recovery-error" role="alert"></p>
    <div class="combine-modal-actions"><button type="button" class="btn-secondary" id="recovery-close">Close</button><button type="button" class="btn-danger" id="recovery-ignore">Ignore sleep</button><button type="button" class="btn-success" id="recovery-save">Save annotations</button></div>
  </div>`;
  document.body.appendChild(overlay);
  const close = () => { overlay.remove(); document.querySelector('[data-recovery-id]')?.focus(); };
  overlay.querySelector('#recovery-close').addEventListener('click', close);
  overlay.addEventListener('click', event => { if (event.target === overlay) close(); });
  overlay.addEventListener('keydown', event => {
    if (event.key === 'Escape') close();
    if (event.key === 'Tab') {
      const controls = [...overlay.querySelectorAll('button, input, select, textarea')].filter(el => !el.disabled);
      if (event.shiftKey && document.activeElement === controls[0]) { event.preventDefault(); controls.at(-1).focus(); }
      else if (!event.shiftKey && document.activeElement === controls.at(-1)) { event.preventDefault(); controls[0].focus(); }
    }
  });
  overlay.querySelector('#recovery-detail-title').focus();
  const save = async ignore => {
    const wakes = overlay.querySelector('#recovery-wakes');
    if (!ignore && !wakes.reportValidity()) return;
    if (ignore && !window.confirm('Ignore this sleep across Oura and Apple Health?')) return;
    const buttons = overlay.querySelectorAll('button'); buttons.forEach(button => button.disabled = true);
    try {
      await api(`/api/oura/sleep/${encodeURIComponent(session.id)}${ignore ? '' : '/annotations'}`, {
        method: ignore ? 'DELETE' : 'PUT',
        ...(ignore ? {} : { body: JSON.stringify({ quality: normalizeSleepQuality(overlay.querySelector('#recovery-quality').value),
          wakeUps: wakes.value === '' ? null : Number(wakes.value), notes: overlay.querySelector('#recovery-notes').value }) })
      });
      close(); await refreshSleepData();
    } catch (error) { overlay.querySelector('#recovery-error').textContent = error.message; }
    finally { buttons.forEach(button => button.disabled = false); }
  };
  overlay.querySelector('#recovery-save').addEventListener('click', () => save(false));
  overlay.querySelector('#recovery-ignore').addEventListener('click', () => save(true));
}

function renderSleepCard(entry) {
  const loggedAt = new Date(entry.loggedAt);
  const dateText = loggedAt.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  const hours = Number(entry.durationHours || 0);
  const wakeUps = Number(entry.wakeUps || 0);
  const quality = normalizeSleepQuality(entry.quality);
  const notes = normalizeSleepNotes(entry.notes);
  const hoursLabel = hours === 1 ? '1 hour' : `${fmtNumber(hours)} hours`;
  const wakeUpsLabel = wakeUps > 0 ? ` · ${wakeUps} perceived wake-up${wakeUps === 1 ? '' : 's'}` : '';
  const qualityLabel = quality ? ` · ${sleepQualityLabel(quality)} sleep` : '';
  const sourceDetail = entry.healthkitMetadata ? `${entry.healthkitMetadata.sourceName} via Apple Health${entry.healthkitMetadata.awakeSeconds != null ? ` · ${fmtNumber(entry.healthkitMetadata.awakeSeconds / 60)} min awake` : ''}` : '';
  const entryId = safeId(entry.id);
  return `
    <div class="entry-card" data-sleep-action="edit" data-sleep-id="${entryId}">
      <div class="entry-card-icon entry-card-icon--health" style="background:#7c4dff22;color:#7c4dff">●</div>
      <div class="entry-card-body">
        <div class="entry-card-title">${escapeHtml(hoursLabel + wakeUpsLabel + qualityLabel)}</div>
        <div class="entry-card-sub">${escapeHtml(dateText)}</div>
        ${sourceDetail ? `<div class="entry-card-sub">${escapeHtml(sourceDetail)}</div>` : ''}
        ${notes ? `<div class="entry-card-sub entry-card-notes">${escapeHtml(notes)}</div>` : ''}
      </div>
    </div>
  `;
}

function showSleepEditModal(entry) {
  let overlay = document.getElementById('entry-modal-overlay');
  if (overlay) overlay.remove();

  const loggedAtValue = isoToLocalInputValue(entry.loggedAt);
  overlay = document.createElement('div');
  overlay.id = 'entry-modal-overlay';
  overlay.className = 'combine-modal-overlay';
  overlay.innerHTML = `
    <div class="combine-modal entry-modal">
      <h3>Edit Sleep Entry</h3>
      <div class="entry-modal-row">
        <div class="entry-modal-field">
          <label for="sleep-modal-date">Date/Time</label>
          <input id="sleep-modal-date" type="datetime-local" value="${escapeAttr(loggedAtValue)}" />
        </div>
      </div>
      <div class="entry-modal-row">
        <div class="entry-modal-field">
          <label for="sleep-modal-hours">Hours</label>
          <input id="sleep-modal-hours" type="number" step="0.25" min="0" max="24" value="${escapeAttr(entry.durationHours)}" />
        </div>
        <div class="entry-modal-field">
          <label for="sleep-modal-wake-ups">Wake-ups</label>
          <input id="sleep-modal-wake-ups" type="number" step="1" min="0" max="99" value="${escapeAttr(entry.wakeUps || 0)}" />
        </div>
        <div class="entry-modal-field">
          <label for="sleep-modal-quality">Quality</label>
          <select id="sleep-modal-quality">
            <option value="">Not rated</option>
            ${sleepQualityOptions(entry.quality)}
          </select>
        </div>
      </div>
      <div class="entry-modal-row">
        <div class="entry-modal-field">
          <label for="sleep-modal-notes">Notes</label>
          <textarea id="sleep-modal-notes" rows="3" maxlength="1000" placeholder="Notes (optional)">${escapeHtml(entry.notes || '')}</textarea>
        </div>
      </div>
      <div class="combine-modal-actions">
        <button id="sleep-modal-cancel-btn" class="btn-secondary">Cancel</button>
        <button id="sleep-modal-delete-btn" class="btn-danger">Delete</button>
        <button id="sleep-modal-save-btn" class="btn-success">Save</button>
      </div>
    </div>
  `;
  if (entry.source && entry.source !== 'manual') {
    overlay.querySelector('#sleep-modal-date').disabled = true;
    overlay.querySelector('#sleep-modal-hours').disabled = true;
  }
  document.body.appendChild(overlay);
  const actions = createLogEditActions(overlay);

  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) actions.close();
  });
  document.getElementById('sleep-modal-cancel-btn').addEventListener('click', actions.close);
  document.getElementById('sleep-modal-save-btn').addEventListener('click', async () => {
    await actions.run(() => {
      const loggedAt = editedLogTimestamp(document.getElementById('sleep-modal-date').value, entry.loggedAt);
      const durationHours = Number(document.getElementById('sleep-modal-hours').value);
      const wakeUps = Number(document.getElementById('sleep-modal-wake-ups').value) || 0;
      const quality = normalizeSleepQuality(document.getElementById('sleep-modal-quality').value);
      const notes = normalizeSleepNotes(document.getElementById('sleep-modal-notes').value);
      return api(`/api/sleep/${entry.id}`, {
        method: 'PUT', body: JSON.stringify({ durationHours, wakeUps, quality, notes, loggedAt })
      });
    }, 'Sleep entry updated.', refreshSleepData);
  });
  document.getElementById('sleep-modal-delete-btn').addEventListener('click', async () => {
    if (!window.confirm('Delete this sleep entry?')) return;
    await actions.run(() => api(`/api/sleep/${entry.id}`, { method: 'DELETE' }), 'Sleep entry deleted.', refreshSleepData);
  });
}

async function refreshSleepData(options = {}) {
  if (!sleepLogListEl) return;
  const reset = options.reset !== false;
  const paging = reset ? resetLogPaging('sleep') : getLogPaging('sleep');
  if (paging.loading) {
    return;
  }
  if (reset) {
    state.sleepEntries = [];
  }
  paging.loading = true;
  renderPagedLogList({
    kind: 'sleep',
    listEl: sleepLogListEl,
    entries: state.sleepEntries,
    renderCard: renderSleepCard,
    emptyText: 'No sleep entries.'
  });

  try {
    const periodToScope = { weekly: 'week', monthly: 'month', annual: 'year' };
    const scope = periodToScope[state.sleepSnapshotPeriod] || 'week';
    const tz = getTimezone();
    const [data, targetData, recovery] = await Promise.all([
      api(buildLogPageUrl('/api/sleep', { scope, tz }, paging)),
      reset ? api(`/api/daily-totals?scope=week&tz=${encodeURIComponent(tz)}`) : Promise.resolve(null),
      reset ? api(`/api/oura/recovery?scope=${scope}&tz=${encodeURIComponent(tz)}`) : Promise.resolve(state.recovery)
    ]);
    if (getLogPaging('sleep') !== paging) return;
    state.recovery = recovery;
    renderRecovery();
    if (reset && targetData?.targets) {
      setSleepTargetFromTargets(targetData.targets);
      if (targetData.targetHistory) {
        setMacroTargetHistory(targetData.targetHistory);
      }
      state.dashboardData = state.dashboardData || {};
      state.dashboardData.targets = {
        ...(state.dashboardData.targets || {}),
        ...targetData.targets
      };
    }
    const entries = Array.isArray(data.entries) ? data.entries : [];
    state.sleepEntries = reset ? entries : appendUniqueById(state.sleepEntries, entries);
    paging.offset += entries.length;
    paging.hasMore = entries.length === LOG_PAGE_SIZE;

    if (reset) {
      state.sleepCoachRows = (data.dailyTotals || []).map(d => ({ label: d.day, value: Number(d.totalHours), time: new Date(d.day + 'T00:00:00').getTime() }));
      const dailyTotals = recovery?.dailyTotals || (Array.isArray(data.dailyTotals) ? data.dailyTotals : []);
      state.sleepChartRows = dailyTotals.map((d) => ({
        label: new Date(d.day + 'T00:00:00').toLocaleDateString(),
        value: Number(d.totalHours || 0),
        targetValue: Number(d.targetHours || 0),
        time: new Date(d.day + 'T00:00:00').getTime()
      }));
      renderSleepChart();
    }
  } catch (error) {
    if (getLogPaging('sleep') !== paging) return;
    setActionBanner(error.message, 'error');
  } finally {
    if (getLogPaging('sleep') === paging) {
      paging.loading = false;
      renderPagedLogList({
        kind: 'sleep',
        listEl: sleepLogListEl,
        entries: state.sleepEntries,
        renderCard: renderSleepCard,
        emptyText: 'No sleep entries.'
      });
      renderCoachForPage('sleep');
    }
  }
}

function renderSleepChart() {
  renderSleepTargetLegend();
  drawSimpleLineChart(sleepCanvasEl, state.sleepChartRows || [], 'label', 'value', {
    baseline: 'zero',
    showYAxis: true,
    showXAxisLabels: true,
    yTickCount: 4,
    showTrendLine: true,
    trendLineMode: 'average',
    averageValueEl: sleepAverageValueEl,
    tooltipEl: sleepTooltipEl,
    tooltipUnit: 'hrs',
    timeKey: 'time',
    targetKey: 'targetValue',
    targetValue: getSleepTargetHours()
  });
}

// ── Health / Activity (Apple Health daily metrics) ──

// The API stores SI units; the pane shows US units (miles, mph, inches).
const METERS_PER_MILE = 1609.344;
const ACTIVITY_UNIT_CONVERSIONS = {
  miles: (meters) => meters / METERS_PER_MILE,
  mph: (metersPerSecond) => (metersPerSecond * 3600) / METERS_PER_MILE,
  inches: (meters) => meters / 0.0254
};

function convertActivityValue(value, convert) {
  if (value == null || !Number.isFinite(Number(value))) return null;
  return convert ? ACTIVITY_UNIT_CONVERSIONS[convert](Number(value)) : Number(value);
}

// Change copy is neutral: no metric direction is labeled good or bad.
const ACTIVITY_STATS = [
  { key: 'steps', summaryKey: 'avgSteps', digits: 0, unit: '' },
  { key: 'distance', summaryKey: 'avgWalkingRunningDistanceM', digits: 1, unit: ' mi', convert: 'miles' },
  { key: 'flights', summaryKey: 'avgFlightsClimbed', digits: 0, unit: '' },
  { key: 'energy', summaryKey: 'avgActiveEnergyKcal', digits: 0, unit: ' cal' },
  { key: 'exercise', summaryKey: 'avgExerciseMinutes', digits: 0, unit: ' min' },
  { key: 'speed', summaryKey: 'avgWalkingSpeedMps', digits: 1, unit: ' mph', convert: 'mph' },
  { key: 'stride', summaryKey: 'avgWalkingStepLengthM', digits: 0, unit: ' in', convert: 'inches' },
  { key: 'hr', summaryKey: 'avgHeartRateAvgBpm', digits: 0, unit: ' bpm' },
  { key: 'hrmin', summaryKey: 'avgHeartRateMinBpm', digits: 0, unit: ' bpm' },
  { key: 'rhr', summaryKey: 'avgRestingHeartRate', digits: 1, unit: ' bpm' },
  { key: 'hrv', summaryKey: 'avgHrvMs', digits: 1, unit: ' ms' },
  { key: 'resp', summaryKey: 'avgRespiratoryRateBrpm', digits: 1, unit: ' br/min' },
  { key: 'spo2', summaryKey: 'avgOxygenSaturationPct', digits: 1, unit: '%' },
  { key: 'vo2', summaryKey: 'latestVo2Max', digits: 1, unit: '', latest: true }
];

const ACTIVITY_CHARTS = [
  { key: 'steps', dayKey: 'steps', unit: 'steps' },
  { key: 'distance', dayKey: 'walkingRunningDistanceM', unit: 'mi', convert: 'miles' },
  { key: 'energy', dayKey: 'activeEnergyKcal', unit: 'cal' },
  { key: 'hr', dayKey: 'heartRateAvgBpm', unit: 'bpm', baseline: 'range' },
  { key: 'rhr', dayKey: 'restingHeartRate', unit: 'bpm', baseline: 'range' },
  { key: 'hrv', dayKey: 'hrvMs', unit: 'ms', baseline: 'range' }
];

const ACTIVITY_PREVIOUS_LABEL = { weekly: 'last week', monthly: 'previous 30 days', annual: 'previous year' };

function formatActivityValue(value, digits) {
  if (value == null || !Number.isFinite(Number(value))) return '—';
  return Number(value).toLocaleString(undefined, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits
  });
}

function formatActivityChange(current, previous, stat) {
  if (current == null || previous == null) return stat.latest ? 'Latest reading' : 'No previous data';
  const factor = 10 ** stat.digits;
  const delta = Math.round((Number(current) - Number(previous)) * factor) / factor;
  const label = ACTIVITY_PREVIOUS_LABEL[state.activitySnapshotPeriod] || 'previous period';
  if (delta === 0) return `Same as ${label}`;
  const sign = delta > 0 ? '+' : '−';
  return `${sign}${formatActivityValue(Math.abs(delta), stat.digits)}${stat.unit} vs ${label}`;
}

// Day and summary fields for each Activity metric. A metric is shown only when
// the response has a value for it (any day, or the current/previous summary);
// metrics with no data are hidden rather than estimated.
const ACTIVITY_METRIC_FIELDS = {
  steps: { day: 'steps', summary: 'avgSteps' },
  distance: { day: 'walkingRunningDistanceM', summary: 'avgWalkingRunningDistanceM' },
  flights: { day: 'flightsClimbed', summary: 'avgFlightsClimbed' },
  energy: { day: 'activeEnergyKcal', summary: 'avgActiveEnergyKcal' },
  exercise: { day: 'exerciseMinutes', summary: 'avgExerciseMinutes' },
  speed: { day: 'walkingSpeedMps', summary: 'avgWalkingSpeedMps' },
  stride: { day: 'walkingStepLengthM', summary: 'avgWalkingStepLengthM' },
  hr: { day: 'heartRateAvgBpm', summary: 'avgHeartRateAvgBpm' },
  hrmin: { day: 'heartRateMinBpm', summary: 'avgHeartRateMinBpm' },
  rhr: { day: 'restingHeartRate', summary: 'avgRestingHeartRate' },
  hrv: { day: 'hrvMs', summary: 'avgHrvMs' },
  resp: { day: 'respiratoryRateBrpm', summary: 'avgRespiratoryRateBrpm' },
  spo2: { day: 'oxygenSaturationPct', summary: 'avgOxygenSaturationPct' },
  vo2: { day: 'vo2max', summary: 'latestVo2Max' }
};

function activityVisibleMetrics(data) {
  const visible = new Set();
  if (!data) return visible;
  const days = Array.isArray(data.days) ? data.days : [];
  const current = data.summary?.current || {};
  const previous = data.summary?.previous || {};
  for (const [key, fields] of Object.entries(ACTIVITY_METRIC_FIELDS)) {
    if (days.some((day) => day?.[fields.day] != null)
      || current[fields.summary] != null
      || previous[fields.summary] != null) {
      visible.add(key);
    }
  }
  return visible;
}

function activityHasData(data) {
  return activityVisibleMetrics(data).size > 0;
}

function renderActivityPage() {
  const data = state.activityMetrics;
  const visible = activityVisibleMetrics(data);
  const hasData = visible.size > 0;
  const hasCharts = ACTIVITY_CHARTS.some((chart) => visible.has(chart.key));
  if (activityEmptyEl) activityEmptyEl.hidden = hasData;
  if (activityStatsEl) activityStatsEl.hidden = !hasData;
  if (activityStatsNoteEl) activityStatsNoteEl.hidden = !hasData;
  if (activityChartsSectionEl) activityChartsSectionEl.hidden = !hasCharts;
  for (const stat of ACTIVITY_STATS) {
    const card = activityStatsEl?.querySelector(`[data-activity-stat="${stat.key}"]`);
    if (card) card.hidden = !visible.has(stat.key);
  }
  for (const chart of ACTIVITY_CHARTS) {
    const canvas = document.getElementById(`activity-${chart.key}-canvas`);
    const wrapper = canvas?.closest('.activity-chart');
    if (wrapper) wrapper.hidden = !visible.has(chart.key);
  }
  const current = data?.summary?.current || {};
  const previous = data?.summary?.previous || {};
  for (const stat of ACTIVITY_STATS) {
    const valueEl = document.getElementById(`activity-stat-${stat.key}`);
    const changeEl = document.getElementById(`activity-stat-${stat.key}-change`);
    const value = convertActivityValue(current[stat.summaryKey], stat.convert);
    if (valueEl) {
      valueEl.textContent = value == null ? '—' : `${formatActivityValue(value, stat.digits)}${stat.unit}`;
    }
    if (changeEl) {
      changeEl.textContent = value == null
        ? 'No data'
        : formatActivityChange(value, convertActivityValue(previous[stat.summaryKey], stat.convert), stat);
    }
  }
  if (hasCharts) renderActivityCharts();
}

function activityChartRows(dayKey, convert) {
  const days = state.activityMetrics?.days || [];
  return days
    .filter((day) => day[dayKey] != null)
    .map((day) => ({
      label: new Date(`${day.day}T00:00:00`).toLocaleDateString(),
      value: convertActivityValue(day[dayKey], convert),
      time: new Date(`${day.day}T00:00:00`).getTime()
    }));
}

function renderActivityCharts() {
  const visible = activityVisibleMetrics(state.activityMetrics);
  for (const chart of ACTIVITY_CHARTS) {
    if (!visible.has(chart.key)) continue;
    drawSimpleLineChart(
      document.getElementById(`activity-${chart.key}-canvas`),
      activityChartRows(chart.dayKey, chart.convert),
      'label',
      'value',
      {
        baseline: chart.baseline || 'zero',
        showYAxis: true,
        showXAxisLabels: true,
        yTickCount: 4,
        showTrendLine: true,
        trendLineMode: 'average',
        averageValueEl: document.getElementById(`activity-${chart.key}-average`),
        tooltipEl: document.getElementById(`activity-${chart.key}-tooltip`),
        tooltipUnit: chart.unit,
        timeKey: 'time'
      }
    );
  }
}

let activityRequestRevision = 0;

async function refreshActivityData() {
  const revision = ++activityRequestRevision;
  const periodToScope = { weekly: 'week', monthly: 'month', annual: 'year' };
  const scope = periodToScope[state.activitySnapshotPeriod] || 'week';
  try {
    const data = await api(`/api/health-metrics?scope=${scope}&tz=${encodeURIComponent(getTimezone())}`);
    if (revision !== activityRequestRevision) return;
    state.activityMetrics = data;
  } catch (error) {
    if (revision !== activityRequestRevision) return;
    state.activityMetrics = null;
    setActionBanner(error.message, 'error');
  }
  renderActivityPage();
}

if (activityPeriodToggleEl) {
  for (const btn of activityPeriodToggleEl.querySelectorAll('.period-btn')) {
    btn.addEventListener('click', async () => {
      const period = btn.dataset.period;
      if (!period || period === state.activitySnapshotPeriod) return;
      state.activitySnapshotPeriod = period;
      syncPeriodToggle(activityPeriodToggleEl, period);
      if (activitySnapshotHeadingEl) {
        activitySnapshotHeadingEl.textContent = PERIOD_HEADING[period] || 'Snapshot';
      }
      await refreshActivityData();
    });
  }
}

// ── Health / Sexual Health ──

const EJACULATION_TYPE_COLORS = {
  'masturbation': '#ff6b9d',
  'oral sex': '#00cfff',
  'vaginal sex': '#05ffa1',
  'other': '#c48aff'
};

function renderHealthCard(entry) {
  const loggedAt = new Date(entry.loggedAt);
  const dateText = loggedAt.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  const type = EJACULATION_TYPE_COLORS[entry.type] ? entry.type : 'other';
  const typeLabel = type === 'other' ? 'Manual Stimulation' : type.charAt(0).toUpperCase() + type.slice(1);
  const color = EJACULATION_TYPE_COLORS[type] || '#c48aff';
  const entryId = safeId(entry.id);
  return `
    <div class="entry-card" data-health-action="edit" data-health-id="${entryId}">
      <div class="entry-card-icon entry-card-icon--health" style="background:${color}22;color:${color}">●</div>
      <div class="entry-card-body">
        <div class="entry-card-title">${escapeHtml(typeLabel)}</div>
        <div class="entry-card-sub">${escapeHtml(dateText)}</div>
      </div>
    </div>
  `;
}

function showHealthEditModal(entry) {
  let overlay = document.getElementById('entry-modal-overlay');
  if (overlay) overlay.remove();

  const loggedAtValue = isoToLocalInputValue(entry.loggedAt);
  overlay = document.createElement('div');
  overlay.id = 'entry-modal-overlay';
  overlay.className = 'combine-modal-overlay';
  overlay.innerHTML = `
    <div class="combine-modal entry-modal">
      <h3>Edit Entry</h3>
      <div class="entry-modal-row">
        <div class="entry-modal-field">
          <label for="health-modal-date">Date/Time</label>
          <input id="health-modal-date" type="datetime-local" value="${escapeAttr(loggedAtValue)}" />
        </div>
        <div class="entry-modal-field">
          <label for="health-modal-type">Type</label>
          <select id="health-modal-type">
            <option value="masturbation" ${entry.type === 'masturbation' ? 'selected' : ''}>Masturbation</option>
            <option value="oral sex" ${entry.type === 'oral sex' ? 'selected' : ''}>Oral Sex</option>
            <option value="vaginal sex" ${entry.type === 'vaginal sex' ? 'selected' : ''}>Vaginal Sex</option>
            <option value="other" ${entry.type === 'other' ? 'selected' : ''}>Manual Stimulation</option>
          </select>
        </div>
      </div>
      <div class="combine-modal-actions">
        <button type="button" class="btn-danger table-action-btn" id="health-modal-delete-btn">Delete</button>
        <span style="flex:1"></span>
        <button type="button" class="btn-muted table-action-btn" id="health-modal-cancel-btn">Cancel</button>
        <button type="button" class="btn-success table-action-btn" id="health-modal-save-btn">Save</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);
  const actions = createLogEditActions(overlay);

  overlay.addEventListener('click', (e) => { if (e.target === overlay) actions.close(); });
  document.getElementById('health-modal-cancel-btn').addEventListener('click', actions.close);

  document.getElementById('health-modal-delete-btn').addEventListener('click', async () => {
    if (!window.confirm('Delete this entry?')) return;
    await actions.run(() => api(`/api/sexual-activity/${entry.id}`, { method: 'DELETE' }), 'Entry deleted.', refreshHealthData);
  });

  document.getElementById('health-modal-save-btn').addEventListener('click', async () => {
    await actions.run(() => {
      const loggedAt = editedLogTimestamp(document.getElementById('health-modal-date').value, entry.loggedAt);
      const type = document.getElementById('health-modal-type').value;
      return api(`/api/sexual-activity/${entry.id}`, { method: 'PUT', body: JSON.stringify({ type, loggedAt }) });
    }, 'Entry updated.', refreshHealthData);
  });

  overlay.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); document.getElementById('health-modal-save-btn').click(); }
    if (e.key === 'Escape') actions.close();
  });
}

function drawHealthOccurrenceChart(entries, period) {
  if (!healthCanvasEl) return;

  const dpr = window.devicePixelRatio || 1;
  const cssWidth = Math.max(200, Math.floor(healthCanvasEl.clientWidth || healthCanvasEl.parentElement?.clientWidth || 0));
  const cssHeight = 64;
  healthCanvasEl.style.width = '100%';
  healthCanvasEl.style.height = `${cssHeight}px`;
  healthCanvasEl.width = cssWidth * dpr;
  healthCanvasEl.height = cssHeight * dpr;

  const ctx = healthCanvasEl.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssWidth, cssHeight);

  const today = getLocalIsoDay();

  // Build a map of day -> set of types
  const dayTypesMap = new Map();
  for (const entry of entries || []) {
    if (entry.day && Array.isArray(entry.types)) {
      dayTypesMap.set(entry.day, new Set(entry.types));
    } else {
      const day = getLocalIsoDay(entry.loggedAt);
      if (!dayTypesMap.has(day)) dayTypesMap.set(day, new Set());
      dayTypesMap.get(day).add(entry.type || 'other');
    }
  }

  const dayCount = period === 'annual' ? 365 : period === 'monthly' ? 30 : 7;
  const startDay = shiftIsoDay(today, -(dayCount - 1));
  document.querySelectorAll('[data-health-summary]').forEach((label) => {
    const type = label.dataset.healthSummary;
    let total = 0;
    const days = Math.min(dayCount, state.healthDaysCounted);
    for (const entry of entries || []) {
      const day = entry.day || getLocalIsoDay(entry.loggedAt);
      if (day < startDay || day > today) continue;
      const count = entry.day ? Number(entry.counts?.[type] || 0) : Number(entry.type === type);
      total += count;
    }
    const name = type === 'other' ? 'Manual Stimulation' : type.replace(/\b\w/g, (letter) => letter.toUpperCase());
    label.textContent = `${name}: ${total} ${total === 1 ? 'entry' : 'entries'} · ${days} ${days === 1 ? 'day' : 'days'} counted`;
  });

  const points = [];
  if (period === 'annual') {
    for (let w = 51; w >= 0; w -= 1) {
      const weekEndDay = shiftIsoDay(today, -w * 7);
      const weekStartDay = w === 51 ? startDay : shiftIsoDay(weekEndDay, -6);
      const typesInWeek = new Set();
      for (let d = 0; d <= (w === 51 ? 7 : 6); d += 1) {
        const day = shiftIsoDay(weekStartDay, d);
        const types = dayTypesMap.get(day);
        if (types) types.forEach((t) => typesInWeek.add(t));
      }
      points.push({ day: weekStartDay, active: typesInWeek.size > 0, types: typesInWeek });
    }
  } else {
    const numDays = period === 'monthly' ? 30 : 7;
    for (let i = numDays - 1; i >= 0; i -= 1) {
      const day = shiftIsoDay(today, -i);
      const types = dayTypesMap.get(day) || new Set();
      points.push({ day, active: types.size > 0, types, isToday: day === today });
    }
  }

  const activeCount = points.filter((p) => p.active).length;
  if (healthOccurrenceStatEl) {
    const total = points.length;
    const unit = period === 'annual' ? 'weeks active' : 'days active';
    healthOccurrenceStatEl.textContent = `${activeCount} / ${total} ${unit}`;
  }

  const padX = 10;
  const labelH = 14;
  const plotH = cssHeight - labelH;
  const dotY = plotH / 2;
  const plotW = cssWidth - padX * 2;
  const maxDotR = period === 'weekly' ? 10 : period === 'monthly' ? 5 : 4;
  const spacingRaw = points.length > 1 ? plotW / (points.length - 1) : plotW;
  const dotR = Math.min(maxDotR, spacingRaw / 2 - 1);

  const inactiveStroke = 'rgba(255, 255, 255, 0.13)';
  const todayStroke = 'rgba(0, 207, 255, 0.45)';

  // Priority order for which color to show when multiple types are in the same dot.
  const typePriority = ['vaginal sex', 'oral sex', 'other', 'masturbation'];

  for (let i = 0; i < points.length; i += 1) {
    const p = points[i];
    const x = padX + (points.length > 1 ? (i / (points.length - 1)) * plotW : plotW / 2);

    if (p.active) {
      // Pick the highest-priority type for the dot color
      let dotColor = EJACULATION_TYPE_COLORS['other'];
      for (const t of typePriority) {
        if (p.types.has(t)) {
          dotColor = EJACULATION_TYPE_COLORS[t];
          break;
        }
      }

      ctx.save();
      ctx.shadowBlur = 10;
      ctx.shadowColor = dotColor.replace(')', ', 0.65)').replace('rgb(', 'rgba(');
      ctx.beginPath();
      ctx.arc(x, dotY, dotR, 0, Math.PI * 2);
      ctx.fillStyle = dotColor;
      ctx.fill();
      ctx.restore();
    } else {
      ctx.beginPath();
      ctx.arc(x, dotY, dotR, 0, Math.PI * 2);
      ctx.strokeStyle = p.isToday ? todayStroke : inactiveStroke;
      ctx.lineWidth = p.isToday ? 1.5 : 1;
      ctx.stroke();
    }
  }

  // Labels
  ctx.fillStyle = 'rgba(160, 180, 204, 0.6)';
  ctx.font = '10px system-ui, -apple-system, sans-serif';
  ctx.textBaseline = 'bottom';
  const labelY = cssHeight - 1;
  const DAY_ABBREVS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

  if (period === 'weekly') {
    for (let i = 0; i < points.length; i += 1) {
      const x = padX + (i / (points.length - 1)) * plotW;
      const d = fromIsoDayLocal(points[i].day);
      ctx.textAlign = 'center';
      ctx.fillText(DAY_ABBREVS[d.getDay()], x, labelY);
    }
  } else if (period === 'monthly') {
    ctx.textAlign = 'left';
    ctx.fillText(fromIsoDayLocal(points[0].day).toLocaleDateString([], { month: 'short', day: 'numeric' }), padX, labelY);
    ctx.textAlign = 'right';
    ctx.fillText(fromIsoDayLocal(points[points.length - 1].day).toLocaleDateString([], { month: 'short', day: 'numeric' }), cssWidth - padX, labelY);
  } else {
    let lastMonth = -1;
    for (let i = 0; i < points.length; i += 1) {
      const d = fromIsoDayLocal(points[i].day);
      const month = d.getMonth();
      if (month !== lastMonth) {
        lastMonth = month;
        const x = padX + (i / (points.length - 1)) * plotW;
        ctx.textAlign = i === 0 ? 'left' : i >= points.length - 2 ? 'right' : 'center';
        ctx.fillText(d.toLocaleDateString([], { month: 'short' }), x, labelY);
      }
    }
  }
}

async function refreshHealthData(options = {}) {
  if (!healthLogListEl) return;
  if (!state.features?.sexualActivity) {
    syncFeatureVisibility();
    return;
  }
  const reset = options.reset !== false;
  const paging = reset ? resetLogPaging('health') : getLogPaging('health');
  if (paging.loading) {
    return;
  }
  if (reset) {
    state.healthEntries = [];
  }
  paging.loading = true;
  renderPagedLogList({
    kind: 'health',
    listEl: healthLogListEl,
    entries: state.healthEntries,
    renderCard: renderHealthCard,
    emptyText: 'No entries.'
  });

  try {
    const periodToScope = { weekly: 'week', monthly: 'month', annual: 'year' };
    const scope = periodToScope[state.healthSnapshotPeriod] || 'week';
    const data = await api(buildLogPageUrl('/api/sexual-activity', { scope, tz: getTimezone() }, paging));
    if (getLogPaging('health') !== paging) return;
    const entries = Array.isArray(data.entries) ? data.entries : [];
    state.healthEntries = reset ? entries : appendUniqueById(state.healthEntries, entries);
    paging.offset += entries.length;
    paging.hasMore = entries.length === LOG_PAGE_SIZE;

    if (reset) {
      state.healthDaysCounted = data.daysCounted ?? 0;
      state.healthOccurrenceRows = Array.isArray(data.dailyTypes) ? data.dailyTypes : [];
      drawHealthOccurrenceChart(state.healthOccurrenceRows, state.healthSnapshotPeriod || 'weekly');
    }
  } catch (error) {
    if (getLogPaging('health') !== paging) return;
    setActionBanner(error.message, 'error');
  } finally {
    if (getLogPaging('health') === paging) {
      paging.loading = false;
      renderPagedLogList({
        kind: 'health',
        listEl: healthLogListEl,
        entries: state.healthEntries,
        renderCard: renderHealthCard,
        emptyText: 'No entries.'
      });
    }
  }
}

function renderWorkoutQuickAdds(entries) {
  if (!workoutQuickListEl) {
    return;
  }
  const map = new Map();
  for (const item of entries) {
    const key = item.description.trim().toLowerCase();
    if (!key || map.has(key)) continue;
    map.set(key, item);
    if (map.size >= 6) break;
  }
  const quickItems = Array.from(map.values());
  workoutQuickListEl.innerHTML = quickItems.map((item) => {
    const payload = {
      description: item.description,
      intensity: normalizeWorkoutIntensity(item.intensity),
      durationHours: item.durationHours,
      caloriesBurned: item.caloriesBurned
    };
    return `<button type="button" class="chip-action" data-workout-quick="${escapeJsonAttr(payload)}">${escapeHtml(item.description)}</button>`;
  }).join('') || '<p class="empty-note">No quick workouts yet.</p>';
}

async function refreshWorkoutData(options = {}) {
  bindSnapshotToggles();
  if (!workoutLogListEl) {
    return;
  }
  const reset = options.reset !== false;
  const paging = reset ? resetLogPaging('workout') : getLogPaging('workout');
  if (paging.loading) {
    return;
  }
  if (reset) {
    state.workoutEntries = [];
  }
  paging.loading = true;
  renderPagedLogList({
    kind: 'workout',
    listEl: workoutLogListEl,
    entries: state.workoutEntries,
    renderCard: renderWorkoutCard,
    emptyText: 'No workouts logged.'
  });

  try {
    const periodToScope = { weekly: 'week', monthly: 'month', annual: 'year' };
    const workoutScope = periodToScope[state.workoutSnapshotPeriod] || 'week';
    const data = await api(buildLogPageUrl('/api/workouts', { scope: workoutScope, tz: getTimezone() }, paging));
    if (getLogPaging('workout') !== paging) return;
    const entries = Array.isArray(data.entries) ? data.entries : [];
    const dailyCalories = Array.isArray(data.dailyCalories) ? data.dailyCalories : [];
    state.workoutEntries = reset ? entries : appendUniqueById(state.workoutEntries, entries);
    paging.offset += entries.length;
    paging.hasMore = entries.length === LOG_PAGE_SIZE;

    renderWorkoutQuickAdds(state.workoutEntries);

    if (reset) {
      state.workoutDaysCounted = data.daysCounted ?? 0;
      state.workoutOccurrenceRows = dailyCalories;
      state.workoutCalChartRows = dailyCalories.map((d) => ({
        label: new Date(d.day + 'T00:00:00').toLocaleDateString(),
        value: Number(d.calories || 0),
        targetValue: Number(d.targetCalories || 0) > 0 ? Number(d.targetCalories || 0) / 7 : 0
      }));
      renderWorkoutStats(dailyCalories);
      renderWorkoutChart();
    }
  } catch (error) {
    if (getLogPaging('workout') !== paging) return;
    setActionBanner(error.message, 'error');
  } finally {
    if (getLogPaging('workout') === paging) {
      paging.loading = false;
      renderPagedLogList({
        kind: 'workout',
        listEl: workoutLogListEl,
        entries: state.workoutEntries,
        renderCard: renderWorkoutCard,
        emptyText: 'No workouts logged.'
      });
      renderCoachForPage('workout');
    }
  }
}

for (const item of pageMenuItems) {
  item.addEventListener('click', async () => {
    const page = item.dataset.page;
    if (!page) {
      return;
    }
    await navigateToPage(page);
  });
}

for (const item of healthPageMenuItems) {
  item.addEventListener('click', async () => {
    const page = item.dataset.healthPage;
    if (!page) return;
    renderHealthPage(page);
    await refreshPageData('health');
  });

  item.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') {
      return;
    }
    event.preventDefault();
    const visibleItems = healthPageMenuItems.filter((candidate) => !candidate.hidden);
    const currentIndex = visibleItems.indexOf(item);
    const delta = event.key === 'ArrowRight' ? 1 : -1;
    const nextItem = visibleItems[(currentIndex + delta + visibleItems.length) % visibleItems.length];
    nextItem?.focus();
    nextItem?.click();
  });
}

todayFitsListEl?.addEventListener('click', (event) => {
  const button = event.target.closest('[data-today-fit-id]');
  if (!button) return;
  logTodayFit(Number(button.dataset.todayFitId));
});

document.querySelectorAll('[data-today-action]').forEach((button) => {
  button.addEventListener('click', async () => {
    const action = button.dataset.todayAction;
    const opensDetailOnly = /^view\b/i.test(button.textContent || '');
    if (action === 'meal') {
      await navigateToPage('macros', { focus: mealTextEl });
    } else if (action === 'workout') {
      await navigateToPage('workout', { focus: opensDetailOnly ? null : workoutTextEl });
    } else if (action === 'weight') {
      await navigateToPage('health', {
        healthPage: 'weight',
        focus: opensDetailOnly ? null : weightValueEl
      });
    } else if (action === 'sleep') {
      await navigateToPage('health', {
        healthPage: 'sleep',
        focus: opensDetailOnly ? null : sleepHoursEl
      });
    }
  });
});

document.querySelectorAll('[data-today-link]').forEach((button) => {
  button.addEventListener('click', async () => {
    const page = button.dataset.todayLink;
    if (page) {
      await navigateToPage(page);
    }
  });
});

if (todayRefreshBtnEl) {
  todayRefreshBtnEl.addEventListener('click', refreshTodayData);
}

if (analysisGenerateBtnEl) {
  analysisGenerateBtnEl.addEventListener('click', async () => {
    await generateAnalysis();
  });
}

function bindExclusiveLogSave(button, inputs, save) {
  let busy = false;
  button.addEventListener('click', async () => {
    if (busy) return;
    busy = true;
    const controls = [button, ...inputs].filter(Boolean);
    const disabled = controls.map(control => control.disabled);
    const label = button.textContent;
    controls.forEach(control => { control.disabled = true; });
    button.textContent = 'Saving…';
    button.setAttribute('aria-busy', 'true');
    try {
      await save();
    } finally {
      controls.forEach((control, index) => { control.disabled = disabled[index]; });
      button.textContent = label;
      button.removeAttribute('aria-busy');
      busy = false;
    }
  });
}

if (saveWeightBtnEl) {
  if (weightLoggedAtEl) {
    weightLoggedAtEl.value = toDateTimeLocalValue();
  }
  bindExclusiveLogSave(saveWeightBtnEl, [weightValueEl, weightLoggedAtEl], async () => {
    try {
      await api('/api/weights', {
        method: 'POST',
        body: JSON.stringify({
          loggedAt: asIso(weightLoggedAtEl?.value || toDateTimeLocalValue()),
          weight: parseWeightInputValue(weightValueEl?.value)
        })
      });
      if (weightValueEl) {
        weightValueEl.value = '';
      }
      setActionBanner('Weight saved.', 'success');
      await refreshWeightData();
    } catch (error) {
      setActionBanner(error.message, 'error');
    }
  });
}

if (editWeightTargetLinkEl) {
  editWeightTargetLinkEl.addEventListener('click', (e) => {
    e.preventDefault();
    showWeightTargetModal();
  });
}

if (weightLogListEl) {
  weightLogListEl.addEventListener('click', async (event) => {
    const target = event.target.closest('[data-weight-action]');
    if (!target) return;

    event.preventDefault();
    const action = target.dataset.weightAction;
    const entryId = Number(target.dataset.weightId);
    if (!action || !entryId) return;

    if (action === 'edit') {
      const entry = (state.weightEntries || []).find(e => e.id === entryId);
      if (!entry) return;
      showWeightEditModal(entry);
    }
  });
}

// ── Sleep event wiring ──

if (saveSleepBtnEl) {
  if (sleepLoggedAtEl) {
    sleepLoggedAtEl.value = toDateTimeLocalValue();
  }
  bindExclusiveLogSave(saveSleepBtnEl, [sleepHoursEl, sleepWakeUpsEl, sleepQualityEl, sleepNotesEl, sleepLoggedAtEl], async () => {
    try {
      const durationHours = Number(sleepHoursEl?.value);
      if (!Number.isFinite(durationHours) || durationHours <= 0) {
        setActionBanner('Enter a valid number of hours.', 'error');
        return;
      }
      const wakeUps = Number(sleepWakeUpsEl?.value) || 0;
      const quality = normalizeSleepQuality(sleepQualityEl?.value);
      const notes = normalizeSleepNotes(sleepNotesEl?.value);
      await api('/api/sleep', {
        method: 'POST',
        body: JSON.stringify({
          loggedAt: asIso(sleepLoggedAtEl?.value || toDateTimeLocalValue()),
          durationHours,
          wakeUps,
          quality,
          notes
        })
      });
      if (sleepHoursEl) sleepHoursEl.value = '';
      if (sleepWakeUpsEl) sleepWakeUpsEl.value = '';
      if (sleepQualityEl) sleepQualityEl.value = '3';
      if (sleepNotesEl) sleepNotesEl.value = '';
      if (sleepLoggedAtEl) sleepLoggedAtEl.value = toDateTimeLocalValue();
      setActionBanner('Sleep logged.', 'success');
      await refreshSleepData();
    } catch (error) {
      setActionBanner(error.message, 'error');
    }
  });
}

if (sleepPeriodToggleEl) {
  for (const btn of sleepPeriodToggleEl.querySelectorAll('.period-btn')) {
    btn.addEventListener('click', async () => {
      const period = btn.dataset.period;
      if (!period || period === state.sleepSnapshotPeriod) return;
      state.sleepSnapshotPeriod = period;
      syncPeriodToggle(sleepPeriodToggleEl, period);
      if (sleepSnapshotHeadingEl) {
        sleepSnapshotHeadingEl.textContent = PERIOD_HEADING[period] || 'Snapshot';
      }
      await refreshSleepData();
    });
  }
}

if (editSleepTargetLinkEl) {
  editSleepTargetLinkEl.addEventListener('click', (event) => {
    event.preventDefault();
    showSleepTargetModal();
  });
}

if (sleepLogListEl) {
  sleepLogListEl.addEventListener('click', async (event) => {
    const target = event.target.closest('[data-sleep-action]');
    if (!target) return;
    event.preventDefault();
    const action = target.dataset.sleepAction;
    const entryId = Number(target.dataset.sleepId);
    if (!action || !entryId) return;
    if (action === 'edit') {
      const entry = (state.sleepEntries || []).find(e => e.id === entryId);
      if (!entry) return;
      showSleepEditModal(entry);
    }
  });
}

// ── Health / Sexual Activity event wiring ──

if (saveHealthBtnEl) {
  if (healthLoggedAtEl) {
    healthLoggedAtEl.value = toDateTimeLocalValue();
  }
  bindExclusiveLogSave(saveHealthBtnEl, [healthActivityTypeEl, healthLoggedAtEl], async () => {
    if (!state.features?.sexualActivity) {
      setActionBanner('Sexual activity tracking is not enabled for this account.', 'error');
      return;
    }
    try {
      await api('/api/sexual-activity', {
        method: 'POST',
        body: JSON.stringify({
          loggedAt: asIso(healthLoggedAtEl?.value || toDateTimeLocalValue()),
          type: healthActivityTypeEl?.value || 'masturbation'
        })
      });
      if (healthLoggedAtEl) healthLoggedAtEl.value = toDateTimeLocalValue();
      setActionBanner('Entry saved.', 'success');
      await refreshHealthData();
    } catch (error) {
      setActionBanner(error.message, 'error');
    }
  });
}

if (healthPeriodToggleEl) {
  for (const btn of healthPeriodToggleEl.querySelectorAll('.period-btn')) {
    btn.addEventListener('click', async () => {
      const period = btn.dataset.period;
      if (!period || period === state.healthSnapshotPeriod) return;
      state.healthSnapshotPeriod = period;
      syncPeriodToggle(healthPeriodToggleEl, period);
      if (healthSnapshotHeadingEl) {
        healthSnapshotHeadingEl.textContent = PERIOD_HEADING[period] || 'Snapshot';
      }
      if (!state.features?.sexualActivity) {
        syncFeatureVisibility();
        return;
      }
      await refreshHealthData();
    });
  }
}

if (healthLogListEl) {
  healthLogListEl.addEventListener('click', async (event) => {
    const target = event.target.closest('[data-health-action]');
    if (!target) return;
    event.preventDefault();
    const action = target.dataset.healthAction;
    const entryId = Number(target.dataset.healthId);
    if (!action || !entryId) return;
    if (action === 'edit') {
      const entry = (state.healthEntries || []).find(e => e.id === entryId);
      if (!entry) return;
      showHealthEditModal(entry);
    }
  });
}

if (editWorkoutTargetLinkEl) {
  editWorkoutTargetLinkEl.addEventListener('click', (e) => {
    e.preventDefault();
    showWorkoutTargetModal();
  });
}

let workoutFormAction = null;
function setWorkoutFormAction(action) {
  workoutFormAction = action;
  const busy = Boolean(action);
  [workoutTextEl, workoutLoggedAtEl, workoutDescriptionEl, workoutIntensityEl, workoutHoursEl, workoutCaloriesEl]
    .filter(Boolean).forEach(control => { control.disabled = busy; });
  workoutQuickListEl?.querySelectorAll('button').forEach(button => { button.disabled = busy; });
  if (parseWorkoutBtnEl) {
    parseWorkoutBtnEl.disabled = busy;
    parseWorkoutBtnEl.textContent = action === 'parse' ? 'Parsing…' : 'Parse Workout';
  }
  if (saveWorkoutBtnEl) {
    saveWorkoutBtnEl.disabled = busy || !state.pendingWorkout;
    saveWorkoutBtnEl.textContent = action === 'save' ? 'Saving…' : 'Save';
  }
}

if (parseWorkoutBtnEl) {
  parseWorkoutBtnEl.addEventListener('click', async () => {
    if (workoutFormAction) return;
    const text = String(workoutTextEl?.value || '').trim();
    if (!text) {
      setActionBanner('Add a workout description first.', 'error');
      return;
    }

    setWorkoutFormAction('parse');
    try {
      let parsed;
      try {
        parsed = await api('/api/parse-workout', {
          method: 'POST',
          body: JSON.stringify({ text })
        });
      } catch (_error) {
        const fallback = parseWorkoutInput(text);
        parsed = {
          description: fallback.description,
          intensity: fallback.intensity,
          durationHours: fallback.durationHours,
          caloriesBurned: estimateWorkoutCalories(`${text} ${fallback.description}`, fallback.durationHours, fallback.intensity)
        };
        setActionBanner('Used fallback workout parsing. You can edit values before saving.', 'info');
      }

      state.pendingWorkout = {
        description: String(parsed.description || '').trim(),
        intensity: normalizeWorkoutIntensity(parsed.intensity),
        durationHours: Number(parsed.durationHours || 1),
        caloriesBurned: Number(parsed.caloriesBurned || 0)
      };

      if (workoutDescriptionEl) workoutDescriptionEl.value = state.pendingWorkout.description;
      if (workoutHoursEl) workoutHoursEl.value = String(state.pendingWorkout.durationHours);
      if (workoutCaloriesEl) workoutCaloriesEl.value = String(state.pendingWorkout.caloriesBurned);
      if (workoutIntensityEl) workoutIntensityEl.value = state.pendingWorkout.intensity;
      if (workoutEditorEl) workoutEditorEl.hidden = false;
    } finally {
      setWorkoutFormAction(null);
    }
  });
}

if (syncWorkoutsBtnEl) {
  syncWorkoutsBtnEl.addEventListener('click', async () => {
    syncWorkoutsBtnEl.disabled = true;
    const originalText = syncWorkoutsBtnEl.textContent;
    syncWorkoutsBtnEl.textContent = 'Syncing...';

    try {
      const response = await fetch('/api/sync-workouts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
      });
      const data = await response.json();

      if (response.ok) {
        setActionBanner(data.message || 'Sync complete!');
        if (data.syncedCount > 0) {
          // Refresh data if something was synced
          await refreshDashboard();
          await refreshWorkoutData();
        }
      } else {
        setActionBanner(data.error || 'Failed to sync workouts.', 'error');
      }
    } catch (error) {
      console.error('Sync error:', error);
      setActionBanner('An error occurred during sync.', 'error');
    } finally {
      syncWorkoutsBtnEl.disabled = false;
      syncWorkoutsBtnEl.textContent = originalText;
    }
  });
}

if (saveWorkoutBtnEl) {
  saveWorkoutBtnEl.disabled = true;
  if (workoutEditorEl) {
    workoutEditorEl.hidden = true;
  }
  if (workoutLoggedAtEl) {
    workoutLoggedAtEl.value = toDateTimeLocalValue();
  }

  saveWorkoutBtnEl.addEventListener('click', async () => {
    if (workoutFormAction || !state.pendingWorkout) return;
    setWorkoutFormAction('save');
    try {
      await api('/api/workouts', {
        method: 'POST',
        body: JSON.stringify({
          description: String(workoutDescriptionEl?.value || '').trim(),
          intensity: normalizeWorkoutIntensity(workoutIntensityEl?.value),
          durationHours: Number(workoutHoursEl?.value || 1),
          caloriesBurned: Number(workoutCaloriesEl?.value || 0),
          loggedAt: asIso(workoutLoggedAtEl?.value || toDateTimeLocalValue())
        })
      });
      if (workoutTextEl) workoutTextEl.value = '';
      if (workoutEditorEl) workoutEditorEl.hidden = true;
      saveWorkoutBtnEl.disabled = true;
      state.pendingWorkout = null;
      setActionBanner('Workout logged.', 'success');
      await refreshWorkoutData();
    } catch (error) {
      setActionBanner(error.message, 'error');
    } finally {
      setWorkoutFormAction(null);
    }
  });
}

if (workoutLogListEl) {
  workoutLogListEl.addEventListener('click', async (event) => {
    const target = event.target.closest('[data-workout-action]');
    if (!target) return;

    event.preventDefault();
    const action = target.dataset.workoutAction;
    const entryId = Number(target.dataset.workoutId);
    if (!action || !entryId) return;

    if (action === 'edit') {
      const entry = (state.workoutEntries || []).find(e => e.id === entryId);
      if (!entry) return;
      showWorkoutEditModal(entry);
    }
  });
}

if (workoutQuickListEl) {
  workoutQuickListEl.addEventListener('click', (event) => {
    if (workoutFormAction) return;
    const target = event.target;
    if (!(target instanceof HTMLElement)) {
      return;
    }
    const payload = target.dataset.workoutQuick;
    if (!payload) {
      return;
    }
    try {
      const parsed = JSON.parse(payload.replace(/&apos;/g, "'"));
      if (workoutDescriptionEl) workoutDescriptionEl.value = parsed.description || '';
      if (workoutIntensityEl) workoutIntensityEl.value = normalizeWorkoutIntensity(parsed.intensity);
      if (workoutHoursEl) workoutHoursEl.value = String(parsed.durationHours || 1);
      if (workoutCaloriesEl) workoutCaloriesEl.value = String(parsed.caloriesBurned || 0);
      if (workoutEditorEl) workoutEditorEl.hidden = false;
    } catch (_error) {
      setActionBanner('Could not load quick workout.', 'error');
    }
  });
}

const initialRoute = routeFromLocation();
renderActivePage(initialRoute.page, {
  healthPage: initialRoute.healthPage,
  updateRoute: false,
  restoreScroll: false
});
updateLocationRoute(
  state.selectedPage,
  state.selectedPage === 'health' ? state.selectedHealthPage : null,
  true
);
bindPageChartsResize();
bindCoachSlots();

refreshAppVersion();

loadQuickEntries({ force: true });

(async function initApp() {
  const callbackParams = new URLSearchParams(window.location.search);
  const ouraConnectedFromCallback = callbackParams.get('oura') === 'connected';
  const accessRequiredFromCallback = callbackParams.get('access') === 'required';
  if (callbackParams.get('oura') === 'connected') {
    setActionBanner(
      accessRequiredFromCallback
        ? 'Oura connected. Choose which data DailyMacros may read before syncing.'
        : 'Oura connected. Your saved data access choices will be used for syncing.',
      'success'
    );
  } else if (callbackParams.get('oura') === 'error') {
    setActionBanner(callbackParams.get('message') || 'Oura connection failed.', 'error');
  }
  if (callbackParams.has('oura')) {
    callbackParams.delete('oura');
    callbackParams.delete('access');
    callbackParams.delete('message');
    const cleanedQuery = callbackParams.toString();
    window.history.replaceState({}, '', `${window.location.pathname}${cleanedQuery ? `?${cleanedQuery}` : ''}${window.location.hash}`);
  }

  try {
    await refreshProfile();
  } catch (error) {
    console.error('Failed to refresh profile:', error);
  }

  // Keep the original destination through profile hydration so an optional
  // Health deep link is not downgraded before its account feature loads.
  const requestedRoute = initialRoute;
  renderActivePage(requestedRoute.page, {
    healthPage: requestedRoute.healthPage,
    updateRoute: false,
    restoreScroll: false
  });
  updateLocationRoute(
    state.selectedPage,
    state.selectedPage === 'health' ? state.selectedHealthPage : null,
    true
  );

  try {
    await refreshPageData(state.selectedPage);
  } catch (error) {
    setActionBanner(error.message, 'error');
  }

  try {
    const sources = await loadIntegrationAccessSources();
    const requiredSource = requiredWebIntegrationAccessSource(
      sources,
      ouraConnectedFromCallback ? 'oura' : null
    );
    if (requiredSource) showIntegrationAccessModal(requiredSource);
  } catch (error) {
    console.warn('Failed to check integration data access:', error);
    if (ouraConnectedFromCallback && accessRequiredFromCallback) {
      setActionBanner('Oura connected, but Data Access settings could not be loaded. Open Account & Privacy to retry.', 'error');
    }
  }
})();

async function applyRouteFromLocation() {
  const route = routeFromLocation();
  const alreadyActive = route.page === state.selectedPage
    && (route.page !== 'health' || route.healthPage === state.selectedHealthPage);
  if (alreadyActive) {
    return;
  }
  renderActivePage(route.page, {
    healthPage: route.healthPage,
    updateRoute: false
  });
  await refreshPageData(state.selectedPage);
}

window.addEventListener('popstate', applyRouteFromLocation);
window.addEventListener('hashchange', applyRouteFromLocation);
window.addEventListener('offline', renderTodaySummary);
window.addEventListener('online', () => {
  renderTodaySummary();
  if (state.selectedPage === 'today') {
    refreshTodayData();
  }
});
window.setInterval(() => {
  if (state.selectedPage === 'today') {
    renderTodaySummary();
  }
}, 60_000);

if (profileChipEl) {
  profileChipEl.addEventListener('click', (event) => {
    event.stopPropagation();
    setProfileMenuOpen(profilePopoverEl.hidden);
  });
}

document.addEventListener('click', (event) => {
  if (profileMenuEl && !profilePopoverEl.hidden && !profileMenuEl.contains(event.target)) {
    setProfileMenuOpen(false);
  }
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    setProfileMenuOpen(false);
  }
});

if (logoutBtnEl) {
  logoutBtnEl.addEventListener('click', async (event) => {
    event.stopPropagation();
    try {
      await api('/auth/logout', { method: 'POST' });
      window.location.href = '/login';
    } catch (error) {
      setActionBanner(error.message, 'error');
    }
  });
}

if (accountInfoBtnEl) {
  accountInfoBtnEl.addEventListener('click', (event) => {
    event.stopPropagation();
    setProfileMenuOpen(false);
    showAccountPrivacyModal();
  });
}

if (adminPageBtnEl) {
  adminPageBtnEl.addEventListener('click', (event) => {
    event.stopPropagation();
    window.location.href = '/admin';
  });
}


async function refreshWaistData(more = false) {
  const list = document.getElementById('waist-list');
  if (!list || waistLoading) return;
  waistLoading = true;
  try {
    const result = await api(`/api/waist?unlinked=true&tz=${encodeURIComponent(getTimezone())}&offset=${more ? waistEntries.length : 0}`);
    waistEntries = more ? appendUniqueById(waistEntries, result.entries) : result.entries;
    list.replaceChildren();
    if (!waistEntries.length) list.textContent = 'No earlier measurements outside your check-ins.';
    for (const entry of waistEntries) {
      const row = document.createElement('button');
      row.type = 'button'; row.className = 'btn-muted';
      const average = entry.valueCm / (entry.unit === 'in' ? 2.54 : 1);
      row.textContent = `${entry.day} · ${average.toFixed(1)} ${entry.unit} · ${entry.method === 'navel_relaxed' ? 'At navel, relaxed' : 'Midpoint, relaxed'} · Edit`;
      row.addEventListener('click', () => showWaistModal(entry));
      list.append(row);
    }
    document.getElementById('waist-more-btn').hidden = !result.hasMore;
    document.getElementById('waist-status').textContent = '';
  } catch (error) { document.getElementById('waist-status').textContent = error.message; }
  finally { waistLoading = false; }
}
function showWaistModal(entry = null) {
  const dialog = document.createElement('dialog');
  dialog.className = 'combine-modal entry-modal';
  dialog.style.maxWidth = 'min(480px, 92vw)';
  dialog.style.maxHeight = '90dvh';
  dialog.style.overflowY = 'auto';
  dialog.setAttribute('aria-labelledby', 'waist-modal-title');
  dialog.innerHTML = `<form>
    <h3 id="waist-modal-title">${entry ? 'Edit' : 'Log'} waist</h3>
    <label for="waist-time">Date and time</label><input id="waist-time" type="datetime-local" required value="${escapeAttr(isoToLocalInputValue(entry?.loggedAt || new Date().toISOString()))}" />
    <label for="waist-unit">Unit</label><select id="waist-unit"><option value="in">Inches</option><option value="cm">Centimeters</option></select>
    <label for="waist-first">First reading</label><input id="waist-first" type="number" step="any" min="0.01" required value="${escapeAttr(entry?.readings[0] ?? '')}" />
    <label for="waist-second">Second reading (optional)</label><input id="waist-second" type="number" step="any" min="0.01" value="${escapeAttr(entry?.readings[1] ?? '')}" />
    <p>Readings use the selected unit. Changing units does not convert entered values.</p>
    <label for="waist-method">Landmark</label><select id="waist-method"><option value="navel_relaxed">At navel, relaxed</option><option value="midpoint_relaxed">Between lowest rib and hip, relaxed</option></select>
    <label for="waist-notes">Notes (optional)</label><input id="waist-notes" maxlength="300" value="${escapeAttr(entry?.notes || '')}" />
    <p id="waist-error" role="alert"></p>
    <div class="combine-modal-actions"><button type="button" id="waist-cancel">Cancel</button>${entry ? '<button type="button" id="waist-delete" class="btn-danger">Delete</button>' : ''}<button type="submit">Save</button></div>
  </form>`;
  document.body.append(dialog);
  dialog.querySelector('#waist-unit').value = entry?.unit || waistEntries[0]?.unit || 'in';
  dialog.querySelector('#waist-method').value = entry?.method || waistEntries[0]?.method || 'navel_relaxed';
  let busy = false;
  const close = () => { if (!busy) dialog.close(); };
  dialog.addEventListener('cancel', e => { if (busy) e.preventDefault(); });
  dialog.addEventListener('close', () => dialog.remove());
  dialog.querySelector('#waist-cancel').addEventListener('click', close);
  // Keep an id across retries of the same body after an uncertain network response.
  let lastBody; let mutationId;
  async function submit(method, payload) {
    if (busy) return;
    const body = payload ? JSON.stringify(payload) : undefined;
    const signature = method + (body || '');
    if (signature !== lastBody) { mutationId = crypto.randomUUID(); lastBody = signature; }
    busy = true;
    dialog.querySelectorAll('button').forEach(b => { b.disabled = true; });
    try {
      await api(`/api/waist${entry ? `/${entry.id}` : ''}`, { method, body, headers: { 'Content-Type': 'application/json', 'X-Client-Mutation-Id': mutationId } });
      busy = false; dialog.close(); await refreshWaistData();
    } catch (error) { dialog.querySelector('#waist-error').textContent = error.message; }
    finally { busy = false; dialog.querySelectorAll('button').forEach(b => { b.disabled = false; }); }
  }
  dialog.querySelector('form').addEventListener('submit', e => {
    e.preventDefault();
    const value = id => dialog.querySelector(id).value;
    const readings = [value('#waist-first'), value('#waist-second')].filter(v => v !== '').map(Number);
    const time = new Date(value('#waist-time'));
    if (!Number.isFinite(time.getTime())) return;
    void submit(entry ? 'PUT' : 'POST', { readings, unit: value('#waist-unit'), method: value('#waist-method'), notes: value('#waist-notes'), loggedAt: time.toISOString() });
  });
  dialog.querySelector('#waist-delete')?.addEventListener('click', () => {
    if (confirm('Delete this waist measurement?')) void submit('DELETE');
  });
  dialog.showModal();
}
document.getElementById('waist-more-btn')?.addEventListener('click', () => { void refreshWaistData(true); });

let checkinEntries = [];
let checkinPhotosConfigured = false;

function appendCheckinPhotoPreview(cell, photo, day) {
  const img = document.createElement('img');
  img.alt = `${day} ${photo.view} progress photo`;
  img.referrerPolicy = 'no-referrer';
  img.hidden = true;
  const status = document.createElement('span');
  status.setAttribute('role', 'status');
  const retry = document.createElement('button');
  retry.type = 'button';
  retry.textContent = 'Retry photo';
  retry.setAttribute('aria-label', `Retry ${photo.view} photo for ${day}`);
  retry.hidden = true;
  cell.append(img, status, retry);

  let loading = false;
  const failed = () => {
    img.hidden = true;
    status.textContent = 'Photo preview unavailable.';
    retry.hidden = false;
  };
  img.onload = () => { img.hidden = false; status.textContent = ''; retry.hidden = true; };
  img.onerror = failed;
  async function load() {
    if (loading) return;
    loading = true;
    retry.disabled = true;
    retry.hidden = true;
    status.textContent = 'Loading photo…';
    try {
      const signed = await api(`/api/checkin-photos/${photo.id}`);
      if (img.isConnected) img.src = signed.url;
    } catch (_error) {
      if (img.isConnected) failed();
    } finally {
      loading = false;
      retry.disabled = false;
    }
  }
  retry.onclick = load;
  void load();
}

async function refreshCheckins(more = false) {
  const list = document.getElementById('checkins-list');
  if (!list) return;
  try {
    const result = await api(`/api/checkins?tz=${encodeURIComponent(getTimezone())}&offset=${more ? checkinEntries.length : 0}`);
    checkinPhotosConfigured = result.photosConfigured;
    checkinEntries = more ? [...checkinEntries, ...result.entries] : result.entries;
    document.getElementById('checkins-more').hidden = !result.hasMore;
    document.getElementById('checkins-status').textContent = result.photosConfigured ? '' : 'Photo storage needs to be configured. You can still save check-in notes.';
    list.replaceChildren();
    if (!checkinEntries.length) list.textContent = 'Create your first check-in to record your waist, photos and notes.';
    for (const entry of checkinEntries) {
      const card = document.createElement('article'); card.className = 'checkin-card';
      const title = document.createElement('h3'); title.textContent = entry.day; card.append(title);
      const stats = document.createElement('p');
      const waist = entry.waistEntry;
      stats.textContent = `${entry.averageWeight == null ? 'No weight readings' : Number(entry.averageWeight).toFixed(1) + ' lb average'} · ${entry.weightDays}/7 days` + (waist ? ` · Waist ${(Number(waist.valueCm)/(waist.unit === 'in' ? 2.54 : 1)).toFixed(1)} ${waist.unit} (${waist.method === 'navel_relaxed' ? 'At navel, relaxed' : 'Midpoint, relaxed'})` : ' · No waist measurement in this check-in');
      card.append(stats);
      if (waist?.notes) { const measurementNotes = document.createElement('p'); measurementNotes.textContent = waist.notes; card.append(measurementNotes); }
      const notes = document.createElement('p'); notes.textContent = entry.notes; card.append(notes);
      const photos = document.createElement('div'); photos.className = 'checkin-photos'; card.append(photos);
      for (const view of ['front','side','back']) {
        const cell = document.createElement('div'); const label = document.createElement('strong'); label.textContent = view; cell.append(label);
        const photo = entry.photos.find(p => p.view === view);
        if (photo) {
          appendCheckinPhotoPreview(cell, photo, entry.day);
          const download = document.createElement('button'); download.textContent = 'Export photo'; download.type = 'button';
          download.onclick = async () => { try { const fresh = await api(`/api/checkin-photos/${photo.id}`); window.open(fresh.url, '_blank', 'noopener,noreferrer'); } catch(e) { alert(e.message); } }; cell.append(download);
          const remove = document.createElement('button'); remove.textContent = 'Delete photo'; remove.type='button';
          remove.onclick = async () => { if (!confirm('Permanently delete this photo?')) return; try { await api(`/api/checkin-photos/${photo.id}`, {method:'DELETE'}); await refreshCheckins(); } catch(e) { alert(e.message); } }; cell.append(remove);
        }
        const upload = document.createElement('input'); upload.type='file'; upload.accept='image/*'; upload.setAttribute('aria-label', `${photo ? 'Replace' : 'Add'} ${view} photo for ${entry.day}`); upload.disabled=!result.photosConfigured;
        upload.onchange = async () => {
          const file=upload.files[0]; if (!file) return;
          upload.disabled=true;
          try {
            if (file.size>9*1024*1024) throw new Error('Choose a photo smaller than 9 MB.');
            const base64=await new Promise((resolve,reject)=>{ const r=new FileReader(); r.onload=()=>resolve(r.result.split(',')[1]); r.onerror=reject; r.readAsDataURL(file); });
            await api(`/api/checkins/${entry.id}/photos/${view}`,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({base64})});
            await refreshCheckins();
          } catch(e) { alert(e.message || 'Upload failed.'); upload.disabled=false; }
        }; cell.append(upload); photos.append(cell);
      }
      const edit=document.createElement('button'); edit.textContent='Edit check-in'; edit.onclick=()=>showCheckinModal(entry); card.append(edit);
      const remove=document.createElement('button'); remove.textContent='Delete check-in'; remove.onclick=async()=>{ if (!confirm('Delete this check-in, waist measurement and photos?')) return; try { await api(`/api/checkins/${entry.id}`,{method:'DELETE'}); await refreshCheckins(); } catch(e) {alert(e.message);} }; card.append(remove);
      list.append(card);
    }
  } catch(e) { document.getElementById('checkins-status').textContent=e.message; }
}
function showCheckinModal(entry) {
  const dialog = document.createElement('dialog');
  dialog.className = 'combine-modal checkin-modal';
  dialog.setAttribute('aria-labelledby', 'checkin-modal-title');
  dialog.innerHTML = `<form><h3 id="checkin-modal-title">Check-in</h3><label>Date<input name="day" type="date" required></label><label>Notes<textarea name="notes" maxlength="2000" placeholder="How training feels, changes in technique, travel or anything to revisit"></textarea></label>
    <fieldset><legend>Waist measurement (optional)</legend><div class="checkin-waist-fields">
      <label>Unit<select name="waist-unit" data-waist><option value="in">Inches</option><option value="cm">Centimeters</option></select></label>
      <label>Measurement time<input name="waist-time" type="time" data-waist></label>
      <label>First waist reading<input name="waist-first" type="number" step="any" min="0.01" data-waist></label>
      <label>Second waist reading (optional)<input name="waist-second" type="number" step="any" min="0.01" data-waist></label>
    </div><label>Landmark<select name="waist-method" data-waist><option value="navel_relaxed">At navel, relaxed</option><option value="midpoint_relaxed">Between lowest rib and hip, relaxed</option></select></label>
    <label>Waist notes (optional)<input name="waist-notes" maxlength="300" data-waist></label>
    <p>Use the same landmark, relaxed after a normal exhale. One or two readings are saved; two are averaged. Changing units does not convert entered values. Leave both readings blank to save without a waist measurement.</p>
    <button type="button" data-remove-waist data-waist hidden>Remove waist measurement</button></fieldset>
    <fieldset><legend>Progress photos (optional)</legend><p class="checkin-photo-help"></p><div class="checkin-photos"></div></fieldset><p>Your waist measurement, notes and photos belong to this check-in. Weight averages use daily averages over the seven days ending on this date.</p><p role="alert"></p><p role="status" aria-live="polite"></p><div class="combine-modal-actions"><button type="button" data-cancel>Cancel</button><button type="submit">Save check-in</button></div></form>`;
  const form = dialog.querySelector('form');
  const date = form.querySelector('[name=day]');
  const notes = form.querySelector('[name=notes]');
  const alert = form.querySelector('[role=alert]');
  const status = form.querySelector('[role=status]');
  const cancel = form.querySelector('[data-cancel]');
  const submit = form.querySelector('[type=submit]');
  const drafts = new Map();
  const slots = new Map();
  let savedID = entry?.id;
  let saved = false;
  let busy = false;
  let preparing = 0;
  let mutationID;
  let lastSaveBody;
  date.value = entry?.day || new Date().toLocaleDateString('en-CA', { timeZone: getTimezone() });
  notes.value = entry?.notes || '';
  const waistField = name => form.querySelector(`[name=waist-${name}]`);
  const waist = entry?.waistEntry;
  waistField('first').value = waist?.readings[0] ?? '';
  waistField('second').value = waist?.readings[1] ?? '';
  waistField('unit').value = waist?.unit || 'in';
  waistField('method').value = waist?.method || 'navel_relaxed';
  waistField('notes').value = waist?.notes || '';
  waistField('time').value = waist?.time || new Intl.DateTimeFormat('en-GB', { timeZone: getTimezone(), hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date());
  const removeWaist = form.querySelector('[data-remove-waist]');
  removeWaist.hidden = !waist;
  removeWaist.onclick = () => { for (const name of ['first', 'second', 'notes']) waistField(name).value = ''; };
  form.querySelector('.checkin-photo-help').textContent = checkinPhotosConfigured
    ? 'Choose front, side or back photos now. They upload when you save. Your photos stay private and are not sent to AI.'
    : 'Photo uploads are currently unavailable. You can still save check-in notes.';

  function updateControls() {
    date.disabled = busy || Boolean(savedID);
    notes.disabled = busy;
    form.querySelectorAll('[data-waist]').forEach(control => { control.disabled = busy; });
    submit.disabled = cancel.disabled = busy || preparing > 0;
    submit.textContent = busy ? 'Saving…' : 'Save check-in';
    for (const [view, slot] of slots) {
      slot.input.disabled = busy || preparing > 0 || !checkinPhotosConfigured;
      slot.remove.disabled = busy || preparing > 0;
      slot.remove.hidden = !drafts.has(view);
    }
  }

  for (const view of ['front', 'side', 'back']) {
    const cell = document.createElement('div');
    const label = document.createElement('label');
    label.textContent = `${view[0].toUpperCase() + view.slice(1)} photo`;
    const input = document.createElement('input');
    input.type = 'file'; input.accept = 'image/*';
    label.append(input);
    const preview = document.createElement('img');
    preview.alt = `Selected ${view} photo`; preview.hidden = true;
    const savedLabel = document.createElement('span');
    savedLabel.textContent = entry?.photos.some(photo => photo.view === view) ? 'Photo saved. Choose a photo to replace it.' : '';
    const remove = document.createElement('button');
    remove.type = 'button'; remove.textContent = `Remove selected ${view} photo`; remove.hidden = true;
    remove.onclick = () => { drafts.delete(view); input.value = ''; preview.hidden = true; preview.removeAttribute('src'); updateControls(); };
    input.onchange = async () => {
      const file = input.files[0];
      if (!file) return;
      preparing++; updateControls(); alert.textContent = '';
      try {
        if (file.size > 9 * 1024 * 1024) throw new Error('Choose a photo smaller than 9 MB.');
        const dataURL = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = () => reject(new Error('Could not read this photo. Please choose it again.'));
          reader.readAsDataURL(file);
        });
        drafts.set(view, dataURL.split(',')[1]);
        preview.src = dataURL; preview.hidden = false;
      } catch (error) { alert.textContent = error.message; input.value = ''; }
      finally { preparing--; updateControls(); }
    };
    cell.append(label, preview, savedLabel, remove);
    form.querySelector('.checkin-photos').append(cell);
    slots.set(view, { input, preview, savedLabel, remove });
  }

  cancel.onclick = () => dialog.close();
  dialog.oncancel = event => { if (busy || preparing > 0) event.preventDefault(); };
  dialog.onclose = () => { dialog.remove(); if (saved) { void refreshCheckins(); void refreshWaistData(); } };
  form.onsubmit = async event => {
    event.preventDefault();
    if (busy || preparing > 0) return;
    const first = waistField('first').value;
    const second = waistField('second').value;
    if (!first && (second || waistField('notes').value.trim())) { alert.textContent = 'Enter the first waist reading, or leave the waist fields blank.'; return; }
    const measurement = first ? { readings: [first, second].filter(value => value !== '').map(Number), unit: waistField('unit').value, method: waistField('method').value, notes: waistField('notes').value, time: waistField('time').value } : null;
    const body = JSON.stringify({ ...(savedID ? { id: savedID } : {}), day: date.value, notes: notes.value, waist: measurement, tz: getTimezone() });
    if (body !== lastSaveBody) { mutationID = crypto.randomUUID(); lastSaveBody = body; }
    busy = true; alert.textContent = ''; status.textContent = 'Saving check-in…'; updateControls();
    try {
      const result = await api(`/api/checkins?tz=${encodeURIComponent(getTimezone())}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Client-Mutation-Id': mutationID }, body
      });
      // Keep the ID after creation so retrying a failed photo cannot create another check-in.
      savedID = result.id; saved = true; cancel.textContent = 'Close';
      for (const [view, base64] of drafts) {
        status.textContent = `Uploading ${view} photo…`;
        try {
          await api(`/api/checkins/${savedID}/photos/${view}`, {
            method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ base64 })
          });
        } catch (error) {
          throw new Error(`Your check-in is saved, but the ${view} photo could not upload. Choose Save check-in to retry. ${error.message}`);
        }
        drafts.delete(view);
        slots.get(view).input.value = '';
        slots.get(view).savedLabel.textContent = 'Photo saved. Choose a photo to replace it.';
      }
      dialog.close();
    } catch (error) { alert.textContent = error.message; }
    finally { busy = false; status.textContent = ''; updateControls(); }
  };
  updateControls();
  document.body.append(dialog);
  dialog.showModal();
}
document.getElementById('new-checkin-btn')?.addEventListener('click',()=>showCheckinModal());
document.getElementById('checkins-more')?.addEventListener('click',()=>refreshCheckins(true));
