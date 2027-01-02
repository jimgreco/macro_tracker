// Bounds for values a client may store. They are far wider than anything real:
// the point is that one stored value can never stop the account's pages from
// loading.

// `new Date` parses years from 271821 BC to 275760 AD, but every day in the app
// is a YYYY-MM-DD string. One entry dated outside that shape made the
// dashboard, Today and daily totals fail for the whole account.
const EARLIEST_INSTANT_MS = Date.UTC(1900, 0, 1);
const LATEST_INSTANT_MS = Date.UTC(2200, 0, 1);

function isStorableInstant(date) {
  const time = date instanceof Date ? date.getTime() : NaN;
  return Number.isFinite(time) && time >= EARLIEST_INSTANT_MS && time < LATEST_INSTANT_MS;
}

// Low enough that a period's sum or average cannot overflow a double, which
// made the Workouts page, Today and the weekly recap fail.
const MAX_WEIGHT = 10000;
const MAX_WORKOUT_HOURS = 1000;
const MAX_WORKOUT_CALORIES = 1000000;

module.exports = { isStorableInstant, MAX_WEIGHT, MAX_WORKOUT_HOURS, MAX_WORKOUT_CALORIES };
