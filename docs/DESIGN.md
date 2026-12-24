# Design principles: Macrovana

Draft from `public/styles.css` and `CLAUDE.md`. Correct anything that is wrong.

## Visual system

- Dark only. `--bg #070b12`, `--bg-deep #05080d`, hairlines `--line` and `--line-strong`, accent `--accent #5bb8f7`, primary action `--btn-primary #45d6b5`, danger `--danger #f36a8d`. The iPhone app forces dark mode and takes its colors from `AppVisualSystem`.
- Each macro owns a color everywhere it appears: calories `--macro-calories #e9bc62`, carbs `--macro-carbs #5bb8f7`, fat `--macro-fat #ef7e9c`. Do not reuse these for anything else.
- Content width is capped at `--content-max` (1240px). Focus uses `--focus-ring`.

## Patterns

- **Editing is always a modal.** Entries, meals, quick adds, weight, workouts and targets all open a modal. There are no inline edit rows.
- Targets are edited from the "(edit targets)" link in each tab's Logged Entries heading.
- Multi-select is hidden behind "(edit)"; the action bar shows only the actions valid for the selection, and selection kinds do not mix.
- Charts are drawn on `<canvas>` with device-pixel-ratio scaling and all support hover, click and touch tooltips through `bindSimpleChartTooltip()`.
- Entry text is explicit: `28g protein · 12g carbs · 6g fat`, `220 cal`. The compact `260cal/24P/12C/6F` form is only for the Quick Add dropdown.

## Rules

- No frameworks. Vanilla JS, HTML and CSS; state lives in the global `state` object.
- The Content Security Policy is part of the design: no inline scripts, no external scripts, no `blob:` images. Use `data:` URLs for generated previews.
- Tap targets must be comfortable on a phone, including the edit link and checkboxes.
