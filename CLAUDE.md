# TTasks — Obsidian Plugin

A custom Obsidian plugin for task management with kanban, dependency tracking,
and mobile-friendly UI. Designed to replace a patchwork of community plugins
(QuickAdd, Meta Bind, Dataview) with a single, cohesive experience.

**This file is conventions and workflow — how to work in this repo.** It is not a
status document.

## Where things live

- **`PROJECT.md`** — the single live doc: current state, every open item across
  all horizons, and the rationale behind them. **Read this before starting work.**
- **`Scripts/archive/HISTORY.md`** — the dated journal of everything shipped and
  why past decisions went the way they did. Read it when you need the reasoning
  behind existing code.
- **`API_DESIGN.md`** — the proposed public API (awaiting Taylor's review).
- **`SCHEMA_BREAK_PLAN.md`** — the approved MD-0…MD-4 sequencing for the `ttask_*` schema break.
- **`PROTOCOL.md`** — the `obsidian://ttasks` URI handler.
- **`CLI.md`** — the `obsidian ttasks:*` command-line commands (`src/cli/`).
- **`test-rig/README.md`** — the visual rig.

Update `PROJECT.md` when work lands; add a dated entry to `HISTORY.md` when a
thread closes or a decision is worth preserving.

## Tech stack

- **TypeScript** — plugin logic
- **Svelte 4** — UI components
- **esbuild** — bundler (`esbuild.config.mjs`)
- **Node ≥ 22** (`.nvmrc` pins 24, the active LTS; CI runs a 22 + 24 matrix)

| Command | Does |
| --- | --- |
| `npm run dev` | Watch mode. **Does not touch the vault.** |
| `npm run build` | Production build **and the deploy step** — copies `main.js` / `manifest.json` / `styles.css` into the vault. |
| `npm run check` | `lint && build && test` — the fast gate. Browser-free. `lint` = ESLint + `svelte-check` (`tsc` alone never sees `.svelte` files). |
| `npm run test:coverage` | Tests with v8 coverage → `coverage/` (HTML). Visibility only; CI posts the summary. |
| `npm run check:all` | `check` + `rig:smoke` — **the full CI equivalent**. |
| `npm run rig` | Visual rig at localhost:5199. |
| `npm run rig:smoke` | Boots the rig headless, asserts all 13 scenes mount. |
| `npm run rig:shots` | Desktop/mobile × dark/light screenshot matrix. |
| `npm run rig:sync-css` | Refresh vendored CSS after an Obsidian or theme update. |

A fresh **clone** on a machine with no vault needs `npm ci && npm run rig:sync-css`.
A linked **worktree** needs neither — `vendor/` and `.browser/` are gitignored
machine-local caches, borrowed from the main worktree automatically. `rig:shots`
refuses to write PNGs against stubbed CSS, so an unstyled screenshot can't be
mistaken for a real one.

**Running the rig from a worktree:** the rig serves on port 5199, and a rig left
running in *another* worktree will answer there — so you can verify a change
against a different branch's code without any error surfacing. Set
`TTASKS_RIG_PORT` to get your own (the skill driver passes `--strictPort`, so a
collision fails loudly rather than drifting to the next free port).

## Architecture

- **Plugin owns a configurable folder** — all task/project `.md` files live in one
  place
- **Data layer is plain frontmatter** — portable, git-friendly, readable without
  the plugin
- **Plugin renders all UI** — no Meta Bind, no Dataview dependency
- **Graceful degradation** — if the plugin is disabled, notes remain readable
  markdown
- **`cssclasses: [ttask]`** on every task note — `styles.css` scopes appearance

## File format

Tasks stored as `{6hex}-{slug}.md`. The `ttask_name` property is the
human-readable title. Every plugin property is prefixed `ttask_` (MD-1);
`TASK_PERSISTENCE` in `src/schema/taskPersistence.ts` is the single source of
key names.

```yaml
---
ttask_type: task | project
ttask_name: "Human readable name"
cssclasses: [ttask]
ttask_area: string
ttask_status: Planned | Future | In Progress | Hold | Blocked | Cancelled | Done
ttask_priority: High | Medium | Low      # absent = None
ttask_labels:
  - feature | bug | research | docs | action | <custom>
ttask_parent_task: '[[path/without/ext|Name]]'
ttask_depends_on:
  - '[[path/without/ext|Name]]'
ttask_blocked_reason: ""
ttask_check_back: 'YYYY-MM-DD'      # Blocked, Hold and Future only
ttask_assigned_to: ""
ttask_source: ""
ttask_start_date: 'YYYY-MM-DD'
ttask_due_date: 'YYYY-MM-DD'
ttask_due_time: 'HH:MM'
ttask_estimated_days: number
ttask_workweek_only: true
ttask_holiday_dates: ['YYYY-MM-DD']
ttask_created: 'YYYY-MM-DD'
ttask_completed: 'YYYY-MM-DD'
ttask_status_changed: 'YYYY-MM-DD'
ttask_status_history: ['<ISO minute+offset> From → To']   # text lines, oldest first; TaskWriter only
ttask_pomodoro_count: number
ttask_focused_minutes: number
ttask_reminder_override: urgent | mute
ttask_archive_history: ['<ISO minute+offset> archived (reason)']
ttask_repeat_of: '[[path/without/ext|Name]]'   # spawned instances only
ttask_repeat_every: number          # presence = repeats; see src/repeat/normalize.ts
ttask_repeat_unit: day | week | month | year
# optional: _weekdays, _monthday, _month, _nth, _nth_target, _basis, _roll, _until, _count
---
```

**Sparse by design:** only `ttask_type`, `ttask_name`, `ttask_status`,
`ttask_created` and `ttask_status_changed` (plus `cssclasses`) are always written; every other key is
written when it has a value and **deleted** when it becomes blank (null, `""`,
`[]`, `false`, priority `None`). The reader treats an absent key as that blank
value. Write through `writeStoredField()` (`src/schema/taskCodec.ts`), never
`fm[key] = null`. The YAML above is the full set of possible keys, not what a
note carries.

Body = free-form markdown notes, plus an optional `## Updates` section: dated
`### <stamp>` entries, newest first (`src/utils/taskUpdates.ts`). Parsing is
lenient; adding one only ever inserts lines. The plugin renders all structured UI on top.

**Relationship fields**

- `depends_on` — tasks that must finish before this one (forward index)
- `blocks` — reverse index of `depends_on`. **Derived in memory, never stored**:
  `TaskStore.tasks` runs every write through `deriveBlocks` (MD-3), so `task.blocks`
  is always right
- `parent_task` — the project this task belongs to
- `repeat` — a `RepeatRule` (`src/repeat/`), stored as the `ttask_repeat_*` key
  group. `nextOccurrence` is anchor-based; a fixed monthly/yearly rule pins
  `monthday`, and rescheduling the due date moves the pin (RP-1). Spawned
  instances carry `repeat_of` (`ttask_repeat_of`), the series link the
  duplicate guard matches (RP-3) — note it shares the `ttask_repeat_` prefix
  but is not part of the rule's key group
- Wiki-links stored with aliases (`[[path|Name]]`) so they display human names in
  native Obsidian views

## Key conventions

- All vault reads/writes go through `this.app.vault` and `this.app.fileManager`
- Frontmatter mutations always use `app.fileManager.processFrontMatter()` — never
  write raw YAML to an existing file
- Frontmatter is built as a raw string **only** at file-creation time
- **A new `Task` field won't compile until three tables describe it:**
  `TASK_PERSISTENCE` (frontmatter), `TASK_JSON_CONTRACT` (Share/Sync) and
  `TASK_FIELD_UI` (form controls; `null` = no control). Decide all three —
  don't widen a type to make the error go away.
- **Never name a frontmatter key as a literal outside the codec.** Reach a task
  note's properties through `fmKey('due_date')` / `EXTRA_FM_KEYS`
  (`src/schema/taskPersistence.ts`), so the `ttask_*` rename is one table edit.
  `frontmatterKeyAccess.test.ts` fails on a literal in `src/store/`.
- Settings accessed via `this.plugin.settings.tasksFolder`
- **UI wording goes through `t()`** (`src/i18n`): add the string to
  `src/i18n/en.ts` and render `t('area.key', { param })`. Keys and `{params}`
  are type-checked against `en.ts`. User data (status/area/label/priority
  names) never goes through `t()`, because translating it would change what's
  written to notes. `hardcodedWording.test.ts` counts the literal wording each
  file still has, and those counts can only go down: a file can't gain any, and
  when you convert one, lower or delete its entry.
- **Per-device state goes through `plugin.deviceStore`** (`src/utils/deviceStore.ts`,
  Obsidian's vault-scoped `loadLocalStorage`), never raw `localStorage` — a
  boundary test enforces it. Needs Obsidian ≥ 1.8.7 (`minAppVersion`).
- Dates are **local calendar dates**; `dateUtils.ts` documents the hybrid
  local-date/UTC-arithmetic policy. No bare `new Date()` outside the boundary.
- **No legacy keys.** The plugin reads only `ttask_*`. An unconverted vault is
  *recognised* (`src/store/schemaGuard.ts`) so the user is told and writes are
  paused, but never read. Conversion was the one-shot
  `Scripts/migrate-prefixed-schema.mjs`, deleted after the vault ran it (MD-4);
  it lives on in the `0.2.2` tag.
- **Never derive a display name from a file path.** A task's title comes from
  its `ttask_name` frontmatter and nowhere else — `TaskStore.fileToTask` refuses to
  build a `Task` with a blank `name`, so **any `Task` you hold has a real
  title** and `task.name` needs no fallback.
- **Resolve links to `TaskRef`s, don't carry paths into the UI.**
  `parent_task` / `depends_on` / `blocks` are stored as path strings, so use
  `buildTaskRefIndex` + `resolveTaskRef` (`src/utils/taskRef.ts`), or
  `TaskStore.resolveRef` for a one-off. A `kind: 'task'` ref reads
  `ref.task.name` directly; a `kind: 'missing'` ref is a variant the compiler
  makes you handle, rendered as `Missing task (id)` with `.tt-chip-warning`.
  Resolution is O(1) through the index — don't reintroduce an `Array.find` scan
  per chip. The same applies when *writing*: pass `alias: null` to
  `buildAliasedLink` rather than inventing one, so a fake title never lands in
  frontmatter.
- **Resolve colours to a `BadgePalette`, don't pass colour maps into the UI.**
  `areaColors` / `labelColors` / `statusColors` are settings maps; build one
  palette per settings change (`buildBadgePalette`, `src/utils/badgePalette.ts`)
  and pass *that*. A `ResolvedColor` carries `color` (`null` when unset) and
  `style`, so a render site never re-derives "is a colour configured?". Use
  `areaSpine()` for the colour spine and `statusAccent()` where `color-mix()`
  needs a guaranteed value. Priority is a closed union with a total colour map:
  call `priorityColor()`, and don't add a `?? None` fallback — it's unreachable.
  **Area and label badges take no colour at all** — they're neutral pills
  (`.tt-badge-cat` / `.tt-badge-type`), because area identity lives on the spine
  and labels carry none. A badge that reads no colour must not *look* different
  for having one configured; that asymmetry was a real bug, not a style choice.
- **The schedule has one source: `plugin.taskSchedule()`** (`host.taskSchedule()`
  in components). It is worked out from the whole store and cached, so call it
  freely, filter its result, and never compute dates from a filtered list: a
  hidden dependency would move every date behind it. Scheduling rules live only
  in `src/store/graph/taskGraphDates.ts`, with the questions views ask in
  `src/store/taskSchedule.ts`. Use `effectiveDueDate` for "when is it planned"
  (filters, sort, Forecast) and `dueState` for "is it due or overdue" (explicit
  due dates only, since projections move with today). Rules as tests:
  `src/store/scheduleRules.test.ts`.
- **`check_back` is a nudge, never a date the schedule reads.** It belongs to
  parked work (`isParkedStatus`, `src/schema/fieldVisibility.ts`); `TaskWriter`
  clears it when the status leaves those. Views ask `checkBackState` and
  `forecastDate`.
- **`isClosed(task)` for "no longer open", `is_complete` for "finished"**
  (`src/utils/taskClosed.ts`). A cancelled task is closed but not complete, so
  hiding, dependencies, due checks and archiving ask `isClosed`; completion
  labels, progress counts and repeats ask `is_complete`. Derive both flags with
  `statusFlags()`.
- **Read status pointers off `plugin.statusPolicy`, don't re-resolve them.**
  `completionStatus` and the quick-action start/block/hold names are pointers
  into the user's `statuses` list, and `normalizeSettingsFromSources` already
  re-resolves every one of them on load, on **every** `saveSettings()`, and on
  external change. So `plugin.statusPolicy.completion` / `.start` / `.block` /
  `.initial` / `.cancelled` are the answer — never call `resolveCompletionStatus(settings.
  statuses, …)` at the point of use, and never hand-inline `statuses[0] ??
  'Active'`. The resolvers are not exported from `src/settings.ts` on purpose;
  they belong to normalization. `.hold` (like `.cancelled`) is `string | null` because a vault with
  no Hold status must not fall back — doing so cascades a bogus Hold across the
  whole dependency graph. Any new plugin *mock* (tests, `test-rig/fixtures.ts`)
  needs a `statusPolicy` alongside its `settings`.

### Keeping the rig honest

`test-rig/` is in the type-check (`tsconfig.json` includes it), and since AR-8 /
AR-9 the components **and modals** open with **no plugin cast**: `RigPlugin` is
asserted against every host interface (`CreateTaskHost`, `FocusUntilHost`,
`ShareSyncHost` included), so a component or modal reading a member the mock
lacks fails `tsc`. No modal may import `TTasksPlugin` (boundary-tested). The
only cast left is `plugin.app as never` — the rig has no `App`.

`npm run rig:smoke` backs that up — it boots all 13 scenes (seven views, the detail pane, and five overlays) headless and fails
on an uncaught exception or a view that never signals `data-rig-ready`. It runs
in CI, and it tolerates stubbed CSS (mounting is a JS property, not a visual
one). **When you change what components read off the plugin, update
`test-rig/fixtures.ts` in the same commit.**

## Architecture rules

**Plugin coupling** — no component imports `TTasksPlugin` or `TaskStore`
(`architectureBoundaries.test.ts` enforces it). Pass specific callbacks or
service references as props, which keeps components testable with
`@testing-library/svelte`.

**Host interfaces** (AR-8) — a component that needs plugin services takes a
narrow interface from `src/components/hosts.ts` (`GraphHost`, `BoardHost`,
`DetailHost`), not `TTasksPlugin`. A new member a component needs goes on its
host interface first. Anything needing `app` (a modal, a confirm) is a host
method, not an `app` the component reaches through. The plugin `implements` it, and
`test-rig/fixtures.ts` asserts the rig mock satisfies it, so mock drift is a
type error rather than a blank rig scene. Settings writes go through
`host.updateSettings(patch)`, never `settings.x = …; saveSettings()`.

**No Obsidian imports in pure modules** — `src/query/`, `src/utils/`, `src/store/`
helpers, and all `src/integration/` pure modules must stay free of Obsidian
dependencies. Enforced by `src/integration/architectureBoundaries.test.ts`. **When
you create a new pure module, add it to that file's boundary list in the same
commit.**

**Performance** — wrap the `applyQuery()` call in `src/query/useTaskQuery.ts` with
`console.time`/`console.timeEnd` in dev mode. Keeps regressions visible before
they accumulate.

**Mobile testing** — before closing any feature that touches the UI, test the
golden path on iOS or a narrow-viewport browser.

## CSS notes

- The plugin ships `styles.css`, loaded automatically when enabled. **It is a
  build output** (gitignored, PB-4): `npm run build` writes hand-written
  `src/styles.css` followed by every component's compiled scoped `<style>`.
  Edit `src/styles.css` or the component, never the root file. `npm run dev`
  doesn't watch `src/styles.css` — use the rig (HMR) for CSS work.
- Selector pattern:
  `.markdown-source-view.ttask .metadata-container { display: none !important; }`
  — `!important` is required; Obsidian's built-in styles have higher specificity.

### Design system

- **Tokens are defined once** at the top of `src/styles.css` on the plugin roots
  (`.tt-board`, `.tt-create-modal`, …) and inherit. Never redefine
  `--tt-space-*` / `--tt-control-*` inside a component's `<style>` block.
- **Shared primitives live in `src/styles.css`** as plugin-global classes: `.tt-label`,
  `.tt-divider`, `.tt-field-group`, `.tt-badge` (+variants), `.tt-count`,
  `.tt-group-heading`, `.tt-empty`, `.tt-chip-warning`, the title system
  `.tt-title` / `.tt-title-sm` / `.tt-title-strong` / `.tt-truncate`, and the
  button system `.tt-btn` / `.tt-btn-primary` / `.tt-btn-danger` / `.tt-btn-sm`.
  Svelte scoped styles carry layout only — don't copy these rules into
  components. A shared-looking class defined *inside* one component's `<style>`
  block is the bug, not the fix: it silently no-ops everywhere else.
- **Every task/project name renders through `.tt-title`.** Don't give a name its
  own font-size/weight in scoped CSS — pick a variant. `.tt-title` sets no
  `line-height` on purpose (single-line rows are the common case and it costs
  density); wrapping contexts set their own.
- **Inputs**: background `--background-modifier-form-field`; focus
  `--background-modifier-border-focus`; radius `--tt-control-radius`.
- **Never hardcode white/hex text on user-configured colours** — tint the surface
  (`color-mix(in srgb, <color> 18%, var(--background-primary))`), border at ~60%
  mix, and use the colour itself as text.
- **Never use `var(--interactive-accent-rgb)` bare in a shadow** — it's an
  `r, g, b` triplet; wrap it: `rgba(var(--interactive-accent-rgb), 0.2)`.
- **Icons**: Lucide via `setIcon` (TS) or the `icon` action from `src/utils/icon.ts`
  (Svelte) — no unicode glyph buttons.
- **Dropdown menus use `menuPopover`** (`src/utils/popover.ts`): a native
  `popover="auto"` menu (top layer, browser light-dismiss) where the WebView has
  it, and a CSS-positioned fallback where it doesn't (iOS 15–16, jsdom). Copy
  `FilterDropdown.svelte`: `popovertarget` on the trigger, `{#if native || open}`
  around the menu, and fallback positioning under `.menu:not([popover])`. Don't
  hand-roll click-outside or Escape handling. Component tests only exercise the
  fallback; `rig:smoke` drives the native path.
- **No JS-injected `<style>` elements** — all CSS ends up in the shipped
  `styles.css`. Svelte compiles with `css: "external"`, so a component's scoped
  `<style>` is fine; creating `<style>` elements from code is not.
- **The colour spine** — identity colour lives on the card/row **left edge**, keyed
  to the task's project `area`; badges stay monochrome. A new coloured badge will
  fight this model, so check before adding one.
- **Theme specificity trap** (found via the rig): themes style bare
  `input[type=text]` / `button` (app.css gives buttons a fixed height). Any plugin
  control that deviates — borderless title inputs, multi-line row buttons — needs
  a compound selector (`.tt-modal input.tt-modal-name`) or an explicit
  `height: auto` to survive.

## Product direction

- TickTick parity where expected: reminders, recurrence, quick capture
- TTasks differentiation where it matters: dependency intelligence, blocker
  visibility, realistic daily planning
- Prefer narrow vertical slices with clear acceptance criteria over large
  speculative features

## Dev workflow (git)

Solo dev — no review gate. When a slice is complete **and verified** (build
passing, tests green, visually checked where UI-facing):

1. Commit it on whatever branch you're on.
2. **Merge it into local `main`** — fast-forward when possible. `main` is the
   running integration point; keep it current.
3. **Push to `origin`** — expected, not opt-in (since 2026-07-31): the histories
   are identical, so it's a plain fast-forward, and CI only earns its keep if
   `main` actually reaches the remote.

Leave feature branches in place unless asked to prune. Confirm before genuinely
destructive git ops (hard reset, force-delete, history rewrite), and before
**cutting a release**, which is outward-facing and permanent.

### Working notes (carried over from local-session memory)

These live here so a fresh clone — e.g. a cloud session — starts with them.

- **Taylor can only test a cut release, never a branch.** The plugin reaches
  their devices only via a tagged GitHub release. So don't park finished UI work
  on a branch awaiting an on-device pass: gate (`npm run check:all`), merge,
  push, and propose the patch release, then hand over the on-device check
  against that version number. Still confirm before cutting. Say plainly what
  shipped unverified and what to look at.
- **Sessions are headless — no Obsidian, no vault.** `VAULT` / `OBSIDIAN_ASAR`
  resolve to `null`, so the build's vault copy is a silent no-op and anything
  that only shows in the real Obsidian shell (mobile drawers, `Modal` chrome,
  deferred views) can be reasoned about but not observed. In reports, separate
  "test-green" from "reasoned, unobserved". A cloud session's SessionStart hook runs
  `rig:sync-css` (it downloads Obsidian's `app.css` + the theme), so rig
  screenshots there are styled — but still not Obsidian itself. If that sync
  fails, shots are stubbed and `rig:shots` refuses them; `check:all` still passes. The rig has no scene for `QueryEditorModal` or
  `GraphExpandModal`.
- **Run checks from the worktree whose code you're verifying.** From the primary
  checkout, vitest's glob walks into `.claude/worktrees/*` and runs other
  sessions' tests, faking failures. A stack trace naming
  `.claude/worktrees/<other-id>/…` is the tell — discard and re-run from the
  right directory.
- **Share/Sync exports are consumed by Copilot, not Claude.** Taylor pastes them
  into the work AI, which skims the ~1,500 tokens of instructions (it missed
  that Blocked/Hold propagate downstream). When editing `meta` or
  `sharePreamble.ts`, give a load-bearing rule its own top-level key/paragraph
  rather than appending, and don't trim the deliberate `GRAPH_RULE` ↔
  `meta.graph` / `NO_NEW_VALUES_RULE` ↔ `meta.instructions` duplication without
  Taylor's steer.

### Cutting a release

```sh
npm version patch      # or minor/major — bumps package.json, runs
                       # version-bump.mjs (manifest.json + versions.json),
                       # commits, and tags BARE semver (no `v` — .npmrc)
git push --follow-tags # pushes the commit and the tag
```

The tag push triggers `.github/workflows/release.yml`, which re-runs `check` and
publishes `main.js` / `manifest.json` / `styles.css` to a GitHub release. It
refuses to build if the tag ≠ `manifest.json` version or `versions.json[tag]` ≠
`minAppVersion`. **Don't hand-edit the version** in `manifest.json` /
`versions.json` — `npm version` is the single entry point.

Releases go to GitHub only. Submitting to `obsidianmd/obsidian-releases` is
deliberately out of scope.
