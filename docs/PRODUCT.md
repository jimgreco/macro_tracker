# Product principles: Macrovana

Draft written from `CLAUDE.md` and `docs/`. Jim owns this file; correct anything that is not how he thinks about the product. The app is named DailyMacros in the code and on the App Store listing files.

## What it is

A macro and nutrition tracker for web and iPhone. Say or type what you ate and Claude turns it into calories, protein, carbs and fat. It also tracks workouts, weight, sleep and other health entries, and writes an analysis.

## Principles

1. **Logging takes seconds.** Natural language, barcode, photo or Quick Add. Anything that adds a step to logging needs a strong reason.
2. **The numbers are the user's.** Every parsed entry can be edited, combined into a meal, split or scaled.
3. **Never lose a log.** Deletes are soft. The iPhone app queues writes offline and retries them.
4. **A day is the user's day.** Date grouping uses Eastern time so totals match the day as lived.
5. **Web and iPhone agree.** Same data, same targets, same totals.
6. **Your data leaves with you.** Full export and full account deletion exist and must keep working.
7. **Sensitive entries stay optional and private.** The sexual activity section is optional on iPhone and is never surfaced anywhere it was not asked for.

## Not goals

- TDEE and energy balance (removed on purpose).
- Plan gating: billing exists, but no feature is restricted today.
- A fallback parser. Parsing requires the Anthropic API.
