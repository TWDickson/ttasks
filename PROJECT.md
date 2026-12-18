# TTasks — Project Status & Backlog

**The single live document for all open work, every horizon.** Consolidated
2026-08-02 from the former `BACKLOG.md`, `ROADMAP.md`, and `AUDIT_2026-07.md`;
re-ordered around one critical path on 2026-10-08.

- **This file** — current state, all open work, and the rationale behind it.
- **`CLAUDE.md`** — conventions, architecture rules, and dev workflow (how to
  work in this repo, not what's left to do).
- **`Scripts/archive/HISTORY.md`** — the dated journal of everything shipped,
  plus the closed sweeps. Read it for *why* a past decision went the way it did.
- **`API_DESIGN.md`** / **`PROTOCOL.md`** — reference specs (public API awaiting
  review; the `obsidian://ttasks` URI handler).

**Housekeeping rule:** when an item lands, mark it `[x]` with a dated one-liner;
once the thread closes, move the narrative to `HISTORY.md` and leave only the
one-liner here. Open items keep their full rationale; closed ones don't.

**Status legend:** `[ ]` open · `[~]` in progress · `[x]` done
**Needs Taylor:** ⚖ a taste/UX call · 🔎 research or scoping first
**Priority:** 🔴 gates a public release · 🟡 should do · 🟢 opportunistic

---

## Current state (2026-12-17)

| | |
| --- | --- |
| Version | `0.2.17` published 2026-12-18 (check-back dates on parked work, `ttasks:apply`, dates explained in `ttasks:why`, completed dates that stay true); on-device checks in section B. Rows below name the first version carrying each change. Not on the community list — deliberate |
| Tests | **2354 passing, 180 files** (`npm run check` = lint → build → test; re-run 2026-12-18) |
| CI | Green on push/PR/dispatch, Node **22 + 24** matrix; rig smoke covers 13 scenes |
| Release | `npm version patch && git push --follow-tags` |
| Deploy | `npm run build` copies into the vault; `npm run dev` does not |
| Licence | GPL-3.0-or-later |

**Phases 1–4, 6, and 7 are complete.** Core CRUD, kanban, mobile layouts,
search/filter, dependency graph, reminders, quick actions, archive/logbook, the
`area`/`labels` data model, the shared query engine, Smart Lists, native
Pomodoro, and Share/Sync all ship.

**Nothing gates a release any more.** The `ttask_*` cutover shipped in 0.2.2
(migration run). Next in the working order (§C, Feedback items) is the **task
model design session** with Taylor, which the detail pane rework waits on.

**No ⚖ call blocks any 🔴 item.** DT-2 and DT-5 are *decided* (2026-07-25) and
only need implementing. The open taste calls are all UI polish (see §C).

---

## Critical path

One ordering for the release-gating and schema work. Each step is independently
shippable; dependencies are the arrows.

```mermaid
flowchart LR
  DT1["DT-1 ✅<br/>today injection"] --> AR3["AR-3 ✅<br/>field descriptor table"]
  AR3 --> DT2["DT-2 ✅<br/>due_time reminders"]
  DT2 --> DT5["DT-5 ✅<br/>calendar weeks"]
  AR3 --> MD12["MD-1/2 🔴<br/>ttask_* prefix + sparse"]
  MD12 --> MD3["MD-3 ✅<br/>derive blocks"]
  MD12 --> RP["RP-2/3 🟡<br/>repeat engine"]
  MD3 --> MD4["MD-4 ✅<br/>migration script"]
  RP --> MD4
  MD4 --> MD5["MD-5 🟢<br/>types.json cleanup"]
  MD4 --> N7["N7 Bases"]
  MD4 --> N3["N3 public API"]
  PB2["PB-2 ✅<br/>localStorage"] -.-> MD4
  PB4["PB-4 ✅<br/>Svelte CSS external"] -.-> N3
```

| # | Step | Why here |
| --- | --- | --- |
| 1 | ~~**DT-1** engine `today` injection~~ ✅ 2026-10-09 | Independent, user-visible bug, and makes every later date test deterministic (closes TD-5). |
| 2 | ~~**AR-3** field descriptor table~~ ✅ 2026-10-22 | Frontmatter, Share/Sync and form-control tables, all keyed by `Task` field. |
| 3 | ~~**DT-2** `due_time` reminders~~ ✅ 2026-10-09 | UI + `due-time-passed` reminder. |
| 4 | ~~**DT-5** calendar weeks + week-start setting~~ ✅ 2026-10-09 | Includes the Logbook "Last 7 Days" rename. |
| 5 | **MD-1 / MD-2** `ttask_*` prefix + sparse writes | The schema change everything downstream depends on. |
| 6 | ~~**MD-3** derive `blocks`~~ ✅ 2026-10-11 | Needed no vault conversion, so it shipped ahead of the break (see `SCHEMA_BREAK_PLAN.md`). |
| 7 | **RP** `src/repeat/` engine ✅ (2026-10-11) → integration (at the cutover) → builder UI | Adds `ttask_repeat_*` keys, so it rides the same break. Folds in DT-4. |
| 8 | **MD-4** one-shot migration script, then **MD-5** | Converts the vault once; **zero legacy code ships**. Handle `localStorage` (PB-2) before this so the script's cutover is the only one. |
| 9 | **N7 Bases**, **N3 public API** | Both expose property names. Do them *after* MD-1 or rewrite them. README's data-model section and the API doc examples also change at step 5. |
| — | ~~**PB-4** Svelte CSS external~~ ✅ 2026-10-22 | Component CSS ships in `styles.css`; theme snippets can override it. |
| — | ~~**AR-2** TaskGraph decomposition~~ ✅ 2026-10-22 | Graph work (GP5, §C #12, #16) now lands in `src/components/graph/`. |
| — | ~~**DT-6 + AR-5** ISO-date / DRY sweep~~ ✅ 2026-10-23 | `isIsoDateString` + clock-read ratchet. |

---

## A. Release-gating work

### Dates (DT)

- `[x]` **DT-1** — engine `today` injection *(2026-10-09; see HISTORY)*. Also
  closes TD-5 for the query engine.
- `[x]` **DT-2 🔴 `due_time` is stored but semantically dead** — *(2026-10-09, 0.2.2: `time` field type + `TimeField`, detail-pane and create-modal control (shown only with a due date; clearing the date clears the time), `due-time-passed` reminder, `localTimeString`; gated by the existing "due today" toggle. Awaiting on-device check.)* Original scope: **decided
  2026-07-25 (Taylor): make it real, reminders only.**
  - **Scope is bigger than the audit stated.** `due_time` is persisted, written,
    sortable, and offered in the query editor but consumed by nothing. It's also
    **not settable** — no entry in `TASK_FIELD_DEFINITIONS`, so no create-modal or
    detail-pane control exists. Today it only arrives via the emoji-capture parser
    or JSON import. So this needs **UI + consumption**, not just consumption.
  - **Reminders only, not overdue.** A new `due-time-passed` rule (due today +
    `due_time` < now + not complete) on the existing 5-minute poll. Overdue
    styling stays **date-based** — a 09:00 task is not overdue-red at 09:01,
    because overdue drives colour across list, kanban, and graph, so a
    time-sensitive overdue would have rows flipping state through the day and a
    morning-heavy schedule going red by lunchtime. **Document the asymmetry
    explicitly** — the reminder fires, the styling doesn't change.
  - `dateUtils` gains the one missing primitive `localTimeString(now): 'HH:MM'`
    so `new Date()` stays out of the pure rules.
  - **Not** a move to datetime-everywhere. `dateUtils.ts` documents the opposite
    as a deliberate choice, and Obsidian's native "Date & time" type on `due_date`
    is deliberately reduced to its calendar-date portion by `toCalendarDate`.
    `due_date` + `due_time` already *are* a local datetime split across two
    fields — this just makes the second one count.
- `[x]` **DT-5 🟡 "This week" is a rolling 7 days, not a calendar week** — *(2026-10-09, 0.2.2: agenda This/Next Week are calendar weeks; new "Week starts on" setting (System default → Sunday/Monday override) under Working calendar; Logbook bucket key renamed `last-7-days`; `within_days` confirmed in the query editor's date operators. See HISTORY.)* Original scope:
  **decided 2026-07-25 (Taylor): real calendar weeks, keeping rolling windows
  where they suit.**
  - **Current** (`engine.ts`, `agendaBuckets.ts`): `today+1` → Tomorrow,
    `≤ today+7` → This Week, `≤ today+14` → Next Week. The distortion grows
    through the week — near-correct on the first day, almost entirely *next* week
    by Friday. The practical cost is that "what's left this week?" can't be
    answered, because the bucket refills from the future as the week drains.
  - **Target:** calendar-week bucketing plus a new **week-starts-on** setting
    (Sun/Mon). Matches TickTick/Things. *(No such setting exists yet.)*
  - **Rolling stays first-class** (Taylor: *"I do like the idea of having a
    rolling window for some things as well"*). It already exists as the
    `within_days` filter operator (present in the query editor's date operators);
    confirm it's discoverable rather than building a second mechanism.
  - **Second bucket to align:** the Logbook has its own unrelated `this-week`
    (`LogbookBucketKey` in `engine.ts` — completed within the last 7 days, rolling
    *backwards*) — same label, opposite direction. A look-back window arguably
    *should* stay rolling, so the likely resolution is to keep the behaviour and
    **rename it "Last 7 Days"**. Decide alongside the agenda change so they don't
    drift again.
- `[~]` **DT-4 🟡 `recurrence.ts` vs. the dateUtils contract** — the wrong doc
  comment and the duplicated days-in-month clamp are fixed (2026-07-25).
  **Still open:** folding `advanceDate` onto `dateUtils` primitives so the module
  stops carrying its own parse/format. Done as part of the RP redesign.
- `[x]` **DT-6 🟢 consolidation + enforcement** — *(2026-10-23; see HISTORY)*
  `isIsoDateString` replaces 11 copies of the regex; `formatHumanDate` lives in
  `dateUtils`; boundary tests forbid the pattern outside `dateUtils` and ratchet
  bare `new Date()` to 14 reviewed sites.
- `[x]` **DT-7** — agenda/kanban honour the dependency-chain-inferred date
  *(2026-09-09, 0.1.13; see HISTORY)*.

### Frontmatter / schema hygiene (MD)

> **Vault converted; migration code deleted 2026-10-22** (MD-4). The script lives
> on in the `0.2.2` tag.
>
> **Plan approved 2026-10-10:** see `SCHEMA_BREAK_PLAN.md`. MD-2/MD-3 ship ahead of
> the rename; only the rename + migration is the cutover. **MD-0** (route every
> frontmatter key through `fmKey()`) is done — see HISTORY.

- `[x]` **MD-1 🔴 prefix the schema `ttask_*`** — *(2026-10-13, 0.2.2; see
  HISTORY)* every stored key is `ttask_*`; `cssclasses` stays. Includes the
  unmigrated-vault guard (`schemaGuard.ts`: notice + writes paused).
- `[x]` **MD-2 🔴 sparse writes** — *(2026-10-11, 0.2.2; see HISTORY)* only
  `type`/`name`/`status`/`created`/`status_changed` are always written; other keys
  are omitted on creation and deleted when cleared. Existing notes keep their full
  key sets until the MD-4 script strips them.
- `[x]` **MD-3 🟡 stop persisting `blocks`** *(2026-10-11, 0.2.2; see HISTORY)* — it was a pure reverse index of
  `depends_on` and can be derived at load, which deletes the whole sync machinery
  and the `sync-blocks` command. CLAUDE.md and README updated.
- `[x]` **MD-4 🟡 one-shot vault migration + dev-command pruning** — *(2026-10-22)*
  vault converted (Taylor); script, `Scripts/lib/`, `src/repeat/legacy.ts`, the
  migration tests, `migrateLegacyDeviceStorage` and the `yaml` dev dependency are
  deleted. The script survives in the `0.2.2` tag (README points there).
  `schemaGuard.ts` stays as the safety net for a device that missed it.
- `[~]` **MD-5 🟢 property registry cleanup** — *documented 2026-11-06:* README
  § "Recommended property types" (a type per `ttask_*` key, Date not Date & time).
  **Still open (Taylor, on the desktop, Obsidian closed):** run
  `node Scripts/set-property-types.mjs "<vault>"` (dry run), then `--apply`
  (`--prune` to drop the old unprefixed keys if nothing else uses them). The
  script's key list is test-pinned to `TASK_PERSISTENCE`.

### Repeat mechanism (RP) — redesign

RP-1 (month-end drift) was **fixed 2026-07-25** via a persisted anchor day. The
remaining two items are resolved by the redesign below, which is specified in
full because it's the largest single piece of open work. **RP-core landed 2026-10-11** (0.2.2,
unwired): `src/repeat/` holds the rule model, `normalize`, `describe` and
`nextOccurrence`, proven equivalent to `store/recurrence.ts` by a differential
test. **Wired 2026-10-13:** `Task.repeat` replaced the recurrence trio,
completion/duplicate/capture/Share-Sync use the engine, `recurrence.ts` is gone.

- `[x]` **RP-2 🟡 expressiveness** — *(2026-10-13, 0.2.2; see HISTORY)*
  engine, wiring and a builder: the pane's Repeats menu offers "Custom…" (every
  N unit, weekday chips, day N / last day / Nth weekday·working day, year
  month+day, counts-from, weekend/holiday roll, ends never/date/count) with a live
  summary and next-dates preview.
- `[x]` **RP-3 🟡 fragile recurrence identity** — *(2026-10-13, 0.2.2)*
  spawned instances carry `ttask_repeat_of` (a link to their source, kept current
  by the rename rewriter); the duplicate guard matches it, so renaming no longer
  double-spawns. Older instances fall back to name + series.

**Storage — flat, prefixed frontmatter keys** (settled with Taylor 2026-07-12;
supersedes an earlier human-DSL proposal). Rationale: a builder must be the
primary entry path anyway, which makes a DSL a lossy round-trip layer with its own
parser to maintain; and nested YAML objects are second-class in Obsidian — the
Properties panel renders them as an uneditable blob and Bases can't reach into
them. Flat scalar/list keys are native everywhere. No legacy compatibility: the
vault is converted by the MD-4 script.

```yaml
# every 2 weeks on Mon/Wed
ttask_repeat_every: 2
ttask_repeat_unit: week
ttask_repeat_weekdays: [mon, wed]

# first working day of the month, 12 times
ttask_repeat_every: 1
ttask_repeat_unit: month
ttask_repeat_nth: 1
ttask_repeat_nth_target: working-day
ttask_repeat_count: 12
```

| Key | Type | Applies to |
| --- | --- | --- |
| `ttask_repeat_every` | number ≥ 1 | all — presence means "repeats" |
| `ttask_repeat_unit` | `day\|week\|month\|year` | all |
| `ttask_repeat_weekdays` | list of `mon…sun` | week |
| `ttask_repeat_monthday` | number or `last` | month; year (with `_month`) |
| `ttask_repeat_month` | 1–12 | year |
| `ttask_repeat_nth` | 1–5 or -1 (last) | month |
| `ttask_repeat_nth_target` | `mon…sun`, `day`, `weekday`, `weekend-day`, `working-day` | month |
| `ttask_repeat_basis` | `completion` (omit = schedule) | all |
| `ttask_repeat_roll` | `next\|previous` (omit = keep) | all |
| `ttask_repeat_until` | YYYY-MM-DD | end condition |
| `ttask_repeat_count` | number (remaining spawns) | end condition |
| `ttask_repeat_of` | wiki-link to the previous instance | spawned instances (RP-3) |

Yearly reuses `_monthday` + `_month` rather than inventing a third date shape.
Typical rules touch 2–4 keys; non-repeating tasks have zero (sparse-write
discipline, MD-2).

**Modules — `src/repeat/`, pure:**

```ts
export interface RepeatRule {
  every: number;                          // ≥ 1
  unit: 'day' | 'week' | 'month' | 'year';
  weekdays?: Weekday[];                   // unit=week
  monthday?: number | 'last';             // unit=month|year; exclusive with nth
  month?: number;                         // unit=year
  nth?: { n: 1 | 2 | 3 | 4 | 5 | -1; target: NthTarget }; // unit=month
  basis?: 'schedule' | 'completion';      // default 'schedule'
  roll?: 'next' | 'previous';             // working-day roll; default keep
  until?: string;                         // YYYY-MM-DD
  count?: number;                         // remaining occurrences
}
export type NthTarget = Weekday | 'day' | 'weekday' | 'weekend-day' | 'working-day';
```

- **`repeat/normalize.ts`** — the read boundary. Gathers `ttask_repeat_*` keys,
  coerces types, enforces invariants. An inconsistent hand-edited combo
  normalizes to `null` **with a warning badge on the task** — never a silent
  guess. There is deliberately no natural-language parser.
- **`repeat/describe.ts`** — `describeRepeat(rule): string` for UI labels.
  Display-only; nothing parses it back.
- **`repeat/next.ts`** — `nextOccurrence(rule, anchor, after, calendar?)`.
  **Anchor-based, never last-occurrence-based**, so monthly `day 31` re-derives
  each month (Jan 31 → Feb 28 → **Mar 31**), fixing RP-1 by construction.
  `working-day`/`weekend-day` targets consult the existing `WorkingCalendar`.
  Holiday-aware recurrence — "first working day of the month" skipping Jan 1 — is
  a genuine differentiator no mainstream task app offers. Returns `null` when
  `until`/`count` is exhausted, so the completion path simply doesn't spawn.

**Settled edge semantics** (encode as a test table): "last weekend" means the
last weekend *day* (Things/Apple semantics); an **nth that doesn't exist** ("5th
Tuesday" in a 4-Tuesday month) **skips the month** rather than clamping, because
clamping reintroduces drift-shaped surprises; leap-day yearly clamps to Feb 28 in
non-leap years; v1 excludes multiple month-days.

**UX — three layers over one model**, all reading/writing the same `RepeatRule`:
contextual presets derived from the due date (Google Calendar style), a custom
builder, and raw YAML editing. The **next-3-occurrences preview** is the
highest-value element — it's how a user verifies "first working day of the month"
does what they meant, and it's nearly free.

**Integration:** `decideCompletion`/`completeAndRecur` call `nextOccurrence`;
spawned instances carry `ttask_repeat_of` and the dedupe guard matches on that
link, not `name`; `count` decrements on spawn; `recurrence.ts` is deleted after
its tests are ported.

### Publication leftovers (PB)

Review-bot sweep, README, release scaffolding, and manifest polish are **done**
(PB-1/PB-3 2026-08-02/08-31, PB-2 2026-08-31 — see HISTORY). What remains:

- `[x]` **PB-2 🔴 `localStorage` namespacing** — *(2026-10-13, 0.2.2)*
  `DeviceStore` over `app.loadLocalStorage`/`saveLocalStorage` for fired
  reminders, snoozes and the quick-create prefs; a one-time hand-off moves the old
  raw keys; `minAppVersion` → 1.8.7; a boundary test forbids raw `localStorage`.
- `[x]` **PB-4 🟡 Svelte CSS is JS-injected** — *(2026-10-22; see HISTORY)*
  `css: "external"`; the build writes `styles.css` = `src/styles.css` +
  compiled component CSS. Root `styles.css` is now a gitignored build output.
- `[ ]` **`fundingUrl`** — not set; optional, Taylor's call.

*Already publication-clean (PB-5):* no network calls, no telemetry, no
Node/Electron imports in `src`, `isDesktopOnly: false` matches mobile support,
`processFrontMatter` for all frontmatter mutation, no leaf detaching in
`onunload`, intervals/events registered for cleanup, `normalizePath` at vault
boundaries, `seed-graph-test-data` dev-gated out of production. Submitting to
`obsidianmd/obsidian-releases` stays **deliberately out of scope**.

---

## B. Verification tracker — by device

Everything here is *built and shipped* (or queued for the next release) but cannot
be observed headless: the rig has no Obsidian mobile shell, `Modal` chrome,
settings tab, leaves, or status bar. Taylor can only test a **cut release**, so
each row names the version it first ships in. One on-device pass per device,
ticking rows off; when a row passes, mark it `[x]` with the date and version.
The pass also closes the "Visual regression pass" (dark/light × desktop/phone).

**Maintenance rule:** when work lands that touches UI or device behaviour, add a
row here *in the same commit* (device · what to do · what "pass" looks like ·
version). Move closed rows to `HISTORY.md` once a release has been ticked.

```mermaid
flowchart LR
  L["Work lands"] --> R["Add row under its device"]
  R --> C["Release cut"]
  C --> T["Taylor ticks on device"]
  T -->|pass| H["→ HISTORY.md"]
  T -->|fail| F["Back to open work"]
```

### 📱 iOS (iPhone/iPad)

| | Check | Pass looks like | Ships |
| --- | --- | --- | --- |
| `[ ]` | **Dates from today** — a project chain with no dates, in the timeline, graph and list | Nothing unfinished is planned before today; the first open task starts today and the rest follow; parked work (Hold, Blocked, Future) has faint dates and no day in Forecast | 0.2.16 |
| `[ ]` | **Filtering keeps dates** — Dependencies or Timeline, Show / hide completed, filter by status | Cards come and go; no date changes | 0.2.16 |
| `[ ]` | **Starting stamps the start date** — tap Start on a task with no start date | Start date is today; pausing and resuming keeps the first date | 0.2.16 |
| `[ ]` | **Cancelled is closed** — cancel a task that others depend on; Settings → Cancelled status | It leaves the open lists and shows in Logbook; what waited on it is ready | 0.2.16 |
| `[ ]` | **Catch-up on undated work** — a task with no due date whose plan ran out, pick a date | The date is saved as its start date, and the dialog says so; tasks with a due date get a new due date | 0.2.16 |
| `[ ]` | **Check-back date** — a Blocked, Hold or Future task, set Check back to today in the detail pane | It shows in Today under "Check back", in Forecast, and as a badge on its row and kanban card; nothing behind it changes date; picking the task up clears it | 0.2.17 |
| `[ ]` | **Check-back reminder** — same task, with "Due today" reminders on | One reminder that day | 0.2.17 |
| `[ ]` | **Reopening clears the completed date** — complete a task, then set it back to Active | No completed date left on the note | 0.2.17 |
| `[ ]` | **`ttasks:apply` from disk** — on the work machine, `file=` with a full Windows path, `dry-run` first | The file is read and every edit previewed; without `dry-run`, a task the file creates is linked by its name | 0.2.17 |
| `[ ]` | **Start on Next up** — Today, tap Start on a Next up row (also the last one, beside the `+` button) | The task moves to In progress with a "Started" notice and today's start date; nothing else starts; the button is easy to hit and doesn't crowd the row | 0.2.15 |
| `[ ]` | **"Hold upstream" goes to the cause** — Dependencies view, tap the badge, then tap the card's title | Badge: the graph moves to the task holding it up, which pulses, and a bar names both with Back (and Next for several causes). Title: opens the card as before | 0.2.15 |
| `[ ]` | **Go to project / Recenter** — the pill at the top left, the crosshair in the zoom control | The menu lists every lane and scrolls to the one picked, hiding nothing; Recenter returns to the top left at fit width. On a phone the zoom percentage is hidden | 0.2.15 |
| `[ ]` | **Tall lanes keep their title** — scroll and pan through a long project, at 100% and zoomed | Title, count and `+` stay on screen while any of the lane is, then leave with it; no jitter while panning | 0.2.15 |
| `[ ]` | **Future row** — a project with several undated Future tasks | They sit side by side on one row; dated or linked ones keep their place | 0.2.15 |
| `[ ]` | **Bring TTasks to the front** — the panes button in the board's header, and the command from a note | From a note (command): the board. From the board (button): the task rail opens from the left | 0.2.15 |
| `[ ]` | **Catch-up, several at once** — "Decide several at once", tick a project, pick a date | Every ticked task takes the date; Undo takes them all back; a chain that can't hold the date gets an orange warning; the list scrolls on its own and boxes are easy to tap | 0.2.15 |
| `[ ]` | **Logbook with the archive** — open Logbook, search an archived task, Restore one | Archived rows are marked and sit under their month; Restore moves the note back and reopens it; tapping one opens its note; the Archive view is gone from the rail; scrolling stays smooth | 0.2.15 |
| `[ ]` | **Today** — open projects, In progress, Due, Next up | Project counts open a panel of those tasks; overdue shows 3 with "Show all" | 0.2.14 |
| `[ ]` | **Forecast** (was Agenda) | Starts at tomorrow; Overdue / Later / No date are strips that open with Show | 0.2.14 |
| `[ ]` | **Guided catch-up** — from Today's "Catch up" button | Choices are staged; nothing is written until Apply; Undo steps back | 0.2.14 |
| `[ ]` | **Due Time input** (DT-2) — create modal and detail pane | Native time picker opens; field appears only once a due date is set; clearing the date hides it | 0.2.2 |
| `[ ]` | **Version under Settings** in the rail drawer | `v0.2.4 BETA` in faint text below Settings, not clipped | 0.2.4 |
| `[ ]` | **Selected chips stand out** — detail pane Status and Priority, dark and light | Only the picked chip is coloured; the others are plain grey | 0.2.4 |
| `[ ]` | **Filter menus** — board Status/Priority/Area/Due dropdowns and the graph's Projects pill | Opens under its button, fully on screen (Projects expands leftward); tap outside or the button again closes it; ticking a box keeps it open; the Due date pickers work inside it | 0.2.4 |
| `[ ]` | **Graph drag editing** (#12) — desktop: drag a card's `+` onto another card; drag a card onto a card, and onto another lane; hover where an edge meets a card and click the break icon. Phone: tap a card, then drag its `+` / grip, and tap a break icon | Live label says what the drop does; the link/move lands and the notice matches; a loop is refused with a notice; a plain click on `+` still opens the create modal and a plain tap still opens the card | 0.2.10 |
| `[ ]` | **Detail "Add a dependency" picker** — a task in a project | Grouped: This project, other projects by name, No project, Done; tasks downstream of this one aren't offered | 0.2.10 |
| `[ ]` | **Right-click "New task before this"** | Opens create; the saved task blocks the clicked one ("after this" still makes a dependent) | 0.2.10 |
| `[ ]` | **Graph shows inherited Hold/Blocked/Future** — an Active task waiting on a Hold or Blocked one, Dependencies view | Card's top row reads e.g. `ACTIVE  Hold upstream`, tinted the status colour; hover names the task holding it up; clearing the blocker removes it | 0.2.11 |
| `[ ]` | **Reason on Hold** — set a task to Hold in the detail pane; a Hold task with a reason on the kanban; hover "Hold upstream" on a graph card | The Reason field appears for Hold (not Active); kanban card shows the reason under the title; the graph tooltip reads "waiting on: Name (reason)" | 0.2.11 |
| `[ ]` | **Right-click "Copy task ID"** — list, kanban, graph card | Copies the 6-hex id (e.g. `fb7ee6`); a notice confirms; pastes into the CLI / a URI | 0.2.11 |
| `[ ]` | **Mobile golden path** floor check | Create → edit → complete a task at phone width, no clipped controls | — |
| `[~]` | **Graph: detail drawer** after tapping a node in fullscreen graph | Modal closes, drawer is visible and on top (fix: rAF hand-off + `active: Platform.isMobile`) | 0.1.x |
| `[~]` | **Graph: double-tap-to-open** | One tap opens (fix: `pointerup` on touch, 8 px drag threshold) | 0.1.x |
| `[~]` | **Detail pane fits the drawer** | Single column below 768 px, no horizontal scroll | 0.1.x |
| `[~]` | **Ghost sidebar tabs** — disable → relaunch → re-enable | Exactly one live tab, no ghost/duplicate (`views/leafHygiene.ts`) | 0.1.3 |
| `[ ]` | **Agenda calendar weeks** (DT-5) — Agenda view, then flip Settings → Working calendar → Week starts on | Tomorrow / This Week / Next Week follow real weeks; This Week hides when tomorrow is already next week; setting change re-buckets live | 0.2.2 |
| `[ ]` | **Repeats on phone** — Repeats menu, Repeat Type, the "Next: …" line and the Custom… builder fit the drawer | No clipping; weekday chips fit one row (rig-checked at 390 px) | 0.2.2 |
| `[ ]` | **Quick-create preference kept** (PB-2) — the mobile quick-create toggle and dismissed hint after updating | Same as before the update | 0.2.2 |
| `[ ]` | **Sparse notes** (MD-2) — create a task, set then clear a due date and a label | New note has only the five core keys; clearing removes the key (Properties panel); detail pane and lists unaffected | 0.2.2 |
| `[ ]` | **Derived `blocks`** (MD-3) — add/remove a dependency; rename and delete a task that others depend on | Detail pane "unblocks" and the kanban/graph counts update immediately and match after a restart; no `blocks:` is written to notes; the "Sync blocks" command is gone | 0.2.2 |
| `[ ]` | **Midnight rollover** (DT-1) — leave a view open across midnight | Today/Overdue buckets refresh without reopening | 0.1.16 |
| `[ ]` | **New-task frontmatter** (AR-3) — create a task, inspect YAML | Same keys/order as before the codec change | 0.1.16 |

### 🤖 Android

| | Check | Pass looks like | Ships |
| --- | --- | --- | --- |
| `[ ]` | **Pomodoro vibration** on phase end | Device vibrates; sticky Notice shows | 0.1.x |
| `[ ]` | **Due Time input** (DT-2) | As iOS row | 0.2.2 |
| `[ ]` | **Graph double-tap** — 700 ms ghost-click guard | One tap opens, no double-open | 0.1.x |

### 🖥 Desktop (Windows, Obsidian)

| | Check | Pass looks like | Ships |
| --- | --- | --- | --- |
| `[ ]` | **Pomodoro ribbon icon** (#15) | A timer icon in the left ribbon opens the Pomodoro pane; can be hidden via the ribbon's right-click menu | 0.2.4 |
| `[ ]` | **Finished chains sink** (#16) — Dependencies view, a project with a fully completed dependency chain | The done chain sits at the bottom of its lane, below open work; a done task that unblocks open work stays inline with it | 0.2.4 |
| `[ ]` | **Filter menus** — as iOS, plus: type a search, open a filter, press Escape | Menu closes and the search text stays; a second Escape then does the board's usual thing | 0.2.4 |
| `[ ]` | **Week starts on** (DT-5) — Settings → Working calendar | Dropdown at top of the section, default "System default (Mon/Sun)" matching your device locale; Monday vs Sunday moves Sunday between This/Next Week | 0.2.2 |
| `[x]` | **⚠ Migration first** (MD-4) *(done — vault converted 2026-10-22)* — before installing the new release: Obsidian closed everywhere, run the script's dry run on `Planner/Tasks` + `Planner/Archive`, then `--apply` | Summary shows ~170 notes migrated, 0 skipped; backups folder exists | 0.2.2 |
| `[ ]` | **Unmigrated-vault guard** — (optional) open an *unconverted copy* of the vault with the new release | Persistent notice explaining the empty board; creating/editing a task is refused | 0.2.2 |
| `[ ]` | **Migrated vault opens normally** | Board shows every task; no notice; a note's Properties show `ttask_*` keys | 0.2.2 |
| `[ ]` | **Repeat builder** — Repeats → Custom…; build "every 2 weeks on Mon/Wed" and "first working day of the month, 3 times"; save; complete one | Summary + Next dates update live; saving shows "Custom — …"; Edit reopens it; completing spawns on the right date | 0.2.2 |
| `[ ]` | **Rename doesn't double-spawn** (RP-3) — complete a repeating task, rename the new instance, then re-complete the *old* one from the Logbook/checklist | No second spawn | 0.2.2 |
| `[ ]` | **Reminders survive the upgrade** (PB-2) — a reminder that fired today, or a snooze, before updating | Not re-fired / still snoozed after the update | 0.2.2 |
| `[ ]` | **Repeats** — set Weekly on a task with a due date, then Monthly on one due the 31st; complete each | Pane shows "Next: …" dates; completing spawns the next instance on the right date (31st → Feb 28 → Mar 31) | 0.2.2 |
| `[ ]` | **Rename refreshes link aliases** — rename a task that others depend on / that has children; open a dependent note's Properties panel | `ttask_depends_on` / `ttask_parent_task` show the new name within a second | 0.2.3 |
| `[ ]` | **Create modal labels** — click a field's label (e.g. "Due Date", "Area") | Focuses / opens that field's control; nothing else changes visually | 0.2.3 |
| `[ ]` | **Settings rename** — rename a label in Settings | Notes carrying it are rewritten (this was silently broken before) | 0.2.2 |
| `[ ]` | **Update your own files** — `Planner/_Templates/task.md` and `Planner/Tasks.base` | They refer to `ttask_*` names (old ones no longer match anything) | 0.2.2 |
| `[ ]` | **Sparse notes** (MD-2) — open a few existing notes and a freshly created one in the Properties panel | Old notes unchanged; new note has the five core keys; `Planner/Tasks.base` views still list new tasks | 0.2.2 |
| `[ ]` | **"Due now" reminder** (DT-2) — task due today with `due_time` a few minutes ahead; wait for the 5-min poll | Notice reads "N due now"; fires once; task is *not* styled overdue; follows the "Due today" toggle | 0.2.2 |
| `[ ]` | **Pomodoro → "Send test"** notification | Reports shown/denied/unsupported; "shown" with nothing visible = Focus Assist / per-app setting | 0.1.16 |
| `[ ]` | **Pomodoro sounds** — preview buttons, separate focus-end / break-end picks, volume slider (0 = off; saved "off" migrates to 0) | Audio plays at the set volume | 0.1.16 |
| `[ ]` | **Pomodoro chime while backgrounded** (Windows) — set a short focus length, start it, minimise Obsidian / switch apps | Chime sounds on time at 00:00, once (not doubled when you return); break countdown already running from that moment | 0.2.2 |
| `[ ]` | **Pomodoro close prompt** (desktop) — start a session, close Obsidian | "Pomodoro still running" modal: Keep running cancels the close; Stop, log and close writes a partial CSV row then closes; Discard closes with no row. Also try Ctrl+R (prompts too, and closes rather than reloads) | 0.2.2 |
| `[ ]` | **Pomodoro in background, long run** (desktop) — 25-min focus, Obsidian minimised the whole time | Notice + OS notification arrive within a few seconds of 00:00 (worker tick), not up to a minute late. Dev console: no worker/CSP error | 0.2.2 |
| `[ ]` | **Pomodoro rest** — CSV log (tasks folder, optional year/month split), two modals, sidebar pane, status-bar item (idle hides), OS notification click → pane | Each behaves as described | 0.1.x |
| `[ ]` | **`tt-btn-primary`** (Mark complete, empty-list "+ New task") | Filled plugin-wide | 0.1.x |
| `[ ]` | **Share/Sync** modal, both tabs | Renders and round-trips in the real shell | 0.1.x |
| `[ ]` | **Settings tab** — AI export prompt library (textarea width, disabled "Restore default", read-only interop list); P7 overhaul | Layout intact; not a rig scene | 0.1.x |
| `[ ]` | **`QueryEditorModal`** — three `✕` → icon buttons | Icons render; no rig scene | 0.1.x |
| `[ ]` | **`GraphExpandModal`** — double-close fix | Single close button | 0.1.x |
| `[~]` | **Obsidian API-guidance sweep** (2026-08-07) | Only the QueryEditor icon swap is UI-facing | — |

**Cloud-session note:** the SessionStart hook runs `rig:sync-css`, so a cloud
session has real Obsidian + Underwater CSS and `rig:shots` works there. That still
isn't Obsidian itself.

---

## C. Open feature & UX threads

### Status semantics — Blocked vs Hold

- `[~]` **(6) Blocked vs Hold verbiage** — **defined by Taylor 2026-07-25:**
  - **Blocked** — *"I need to escalate something, or something is just impossible
    at the current moment."* An **external impediment**: the work cannot move
    until someone or something outside the task clears it.
  - **Hold** — *"awaiting a confirmation of delegated work, paused due to some
    other priority."* A **deliberate pause**: the work *could* proceed but has
    been consciously set down.

  The distinguishing axis is **can't vs. won't-right-now**, not severity.
  **Remaining:** reflect this in UI wording/tooltips and in the `blocked_reason`
  field copy, which still reads "Why is this task blocked?" and only fits the
  Blocked case (`src/schema/taskFields.ts`).
  **2026-11-23:** the reason now applies to Hold as well (`takesReason`,
  `src/schema/fieldVisibility.ts`): detail pane, kanban card, the graph's
  "upstream" tooltip (names each cause's reason), and the CLI (`blocked-reason=`
  accepted on Hold, `stalled-without-reason` lint, `why`). The field reads
  "Reason — What is it waiting on?". The stored key stays `ttask_blocked_reason`
  (Taylor's call) so notes and Share/Sync are unchanged — 20+ vault notes already
  carried it, some on Hold tasks where the UI hid it.
- `[x]` **(8) Cascade to dependents** — engine 2026-07-25
  (`src/query/taskImpediment.ts`, Blocked > Hold > Future, derived never written);
  UI surfacing shipped as `.tt-badge-impediment` on rows and kanban cards
  (by 2026-07-31), and on dependency-graph cards (2026-11-23 — the graph had
  never rendered it, so a downstream Active card looked unimpeded). **Residual** `[ ]`: the detail pane doesn't show the badge —
  decide whether it should (the Relationships section already marks blocked
  upstream nodes).

### Graph polish

*AR-2 landed 2026-10-22: graph work goes in `src/components/graph/` (`DependencyGraph` for the canvas, `GraphNodeCard` for a card).*

- `[~]` **GP5 — lane-header focus interaction** — the `+` add-subshape shipped
  (tap → add a task parented to the project). A first rev made the header body a
  pin toggle that grew the pinned lane to reveal its full vertical title; Taylor
  felt it was *"not that nice… come back and tune later,"* so both were **backed
  out**. Remaining: a header-focus affordance that feels good, plus the
  full-title grow reveal.
- `[x]` **(12) Drag to edit the graph** — *(2026-11-23, 0.2.10)* drag a
  `+` handle onto a card to link (left = this waits on it, right = it waits on
  this; a click still creates a new task); drag a card onto another to insert it
  before that card (spliced out of its old chain, takes over the target's
  blockers); drag it onto a lane's empty space to move project; a break-link
  control where each edge meets each of its cards removes the link from either
  end. Planned in pure `store/graph/graphEdits.ts`, loop-checked against the
  whole store. Touch: tap a card for its `+`, a move grip and break controls.
  The `+` handles moved to the card's bottom corners to free the sides.
  Taylor's call on "reordering": lane move + chain insert, not a stored row
  order.
- `[x]` **(16) Vertical sort: rank completed items lower** — *(2026-10-24, 0.2.4)*
  finished branches (completed, nothing open downstream) sink to the bottom of
  their lane; a completed step feeding open work stays on its chain.
- `[x]` **Resizing the sidebar changes the graph's zoom** — *(done 2026-12-08)* the fit is taken once on first open and again only on the reset button. — *(feedback
  2026-12-08)* dragging a sidebar moves the zoom percentage (and the diagram's
  size) with no zoom input. Cause, from reading the code: in `DependencyGraph`,
  `scale = fitScale * userZoom` and `fitScale` follows the viewport width via a
  `ResizeObserver`. Likely fix: hold the effective scale across resizes, and
  re-fit only on first open and on the reset button.
- `[x]` **Graph content shows through on the far side of the lane headers** — *(done 2026-12-08)* once scrolled, the headers stick flush to the viewport edge (past the scroll padding and their 8px inset). —
  *(feedback 2026-12-08)* cards and edges panned behind the sticky project
  headers reappear to their left. Likely cause, from the code and not
  reproduced: `.tt-graph-scroll` has 20px side padding and the headers stick
  inside it, leaving an uncovered strip at the left edge. Fix: make the headers
  (or a backing) reach the container's edge.
- `[x]` **Pin a tall lane's title and controls in view** — *(2026-12-16,
  0.2.15)* the header's content is pushed into the visible part of its lane
  (`laneContentInsets`). Not CSS `sticky`: it ignores the stage's zoom transform.
- `[x]` **Recenter button + project jumper** — *(2026-12-16, 0.2.15)*
  "Go to project" pill first in the graph toolbar (every lane stays visible);
  Recenter in the zoom control returns to the top left at fit width. The
  percentage button is hidden at phone width, where Recenter covers it.
- `[x]` **Pack undated Future cards onto one row per lane** — *(2026-12-16,
  0.2.15)* only tasks in the configured Future status with no dates, no
  projection and no links. Other undated independent cards still step down by
  created date; extend it if that reads better. A lane with many Future tasks
  makes one long row (no wider than the diagonal was); wrapping is the next step
  if that's awkward.
- `[x]` **Click "Hold upstream" to focus the cause** — *(2026-12-16, 0.2.15)*
  same for Blocked / Future upstream. Pans to the cause, pins its chain, and
  shows a bar with Back, plus Next when there are several; a cause the filters
  hide opens its details. Mouse and touch only: the badge sits inside the card's
  button, so it has no keyboard stop of its own.
- `[ ]` **GP2 residue** ⚖ (minor) — Blocked/Cycle count pills hide at zero; if
  Taylor prefers them always visible it's a two-line revert.
- `[x]` Timeline blank with a single lane; Gantt pinned name column; graph
  fullscreen double-close button *(2026-08-07 / 08-31; see HISTORY)*.

### Search & filters

- `[ ]` **Filter-bar search box on phone width** ⚖ — desktop is fixed (148 px
  `min-width`, due-date range moved into a dropdown, 2026-08-31). At phone width
  it still collapses to the magnifier icon alone, so the placeholder and typed
  query are invisible and there's nowhere to hint at `#hash`. Needs a taste call:
  its own row, an expanding icon-button, or shrink the selects.
- `[x]` Search by hash prefix (2026-08-05); Excel-style filter dropdowns
  (2026-08-31).

### Feedback items

**Suggested working order for the 2026-12-08 feedback** (proposed, not
committed to; graph items are listed under Graph polish above, the server idea
under section F):

1. `[x]` *(done 2026-12-08, 0.2.12)* **Quick fixes, one patch release:** "Blocked by" on completed dependencies,
   Low priority colour, sidebar-resize zoom, lane-header show-through, stray
   "Status" tooltip, list status indicator, docked New Task buttons.
2. `[x]` *(done 2026-12-08, 0.2.13)* **Engine dates everywhere**, with the "At risk" flag. The next step builds on
   it.
3. `[x]` *(done 2026-12-09, 0.2.14)* **Today / Agenda redesign + guided catch-up** (mock up first). The biggest
   daily pain. *(Mockup drafted 2026-12-08: Today / Agenda / Catch-up
   canvas, https://claude.ai/artifact/8Bdk4GUSPtXAfetMZxaXiq.)*
   **Decided (Taylor, 2026-12-09):**
   - **Today** = Open projects (only when any are open; drawn as area-tinted
     cards in a grid, not rows, so they never read as tasks: progress, counts
     such as overdue / at risk / on hold, next ready task). Each count is a
     toggle: tap it to list those tasks in a panel under the grid, with "Open
     in board" and, for overdue, "Catch up on these" → In progress → Due (overdue capped at 3 with
     "Review all", then due today) → Next up (about 5 ready tasks).
   - **Next up ranking:** dated tasks (explicit or projected) above undated;
     within each, priority, then how many tasks it unblocks.
   - **Agenda is renamed Forecast** and starts at tomorrow, so it no longer
     overlaps Today. Overdue and No date become collapsed strips (Overdue gets
     a Triage action into catch-up).
   - **Catch-up stages every choice and writes once on Apply** (whole pass
     undoable). It covers slipped dates, stale In progress, and
     finished-but-never-ticked (everything downstream done); tasks with no
     project are **out** of scope.
4. **Design session: task model** (Status / Area / Labels), including `Future`
   write-forward.
5. **Detail pane rework + Exact / Relative date tabs + structured updates**,
   after 4.
6. `[x]` **Navigation batch** *(2026-12-16, 0.2.15: recenter + project jumper,
   pinned lane titles, click "Hold upstream", packed Future rows, bring TTasks
   to the front, Logbook + Archive)*.
7. **Investigations:** native markdown editor (fix the clipping alone sooner if
   it keeps biting), portable engine + server.

- `[ ]` **Structured task updates, separate from the description** ⚖ —
  *(feedback 2026-12-08)* Taylor hand-writes dated updates (date headings,
  newest first) into the detail-pane notes, and wants structure for that while
  the original details stay open to edit. No settled solution yet. Suggested:
  one note body with a description on top and an `## Updates` section below; an
  "Add update" box that stamps date and time and inserts newest first; the pane
  shows the two separately. Stays plain markdown, readable without the plugin.
  Decide how existing hand-written date headings are picked up. This pulls
  forward "Activity log on tasks" (section F); design them as one. Do it with
  the detail pane rework.
  - **Format, from Taylor's live notes (2026-12-18; proposed, replaces the
    `## Updates` section above):** they already use one `##` heading per update,
    starting with a date, with no wrapper section. Keep that, so nothing needs
    converting.
    - Description = everything before the first dated `##` heading, other `##`
      sections included.
    - Written as `## 2026-12-18T14:30-05:00`: local time with UTC offset
      (Taylor: ISO 8601). An optional title follows the stamp.
    - Read leniently: date only, `T13:45`, `T16-13`, with or without offset,
      then a title after a space, `:` or `->`. A mangled stamp keeps its text and
      takes its place in the file. No offset means local time.
    - Existing notes run oldest first, so "Add update" appends; the pane shows
      newest first. Order in the file is never changed.
    - Status changes get their own `## Status history` section at the end
      (Taylor), one list line each. Updates go in above it. Only changes made
      through the plugin or CLI can be logged, not hand-edited properties.
  - **Requirement (Taylor):** a fallback for hand-altered notes. Proposed: the
    note is the source of truth and parsing is lenient; no recognised section
    means the whole body is description; unrecognised text under Updates is
    shown as written; "Add update" only inserts and never reorders, reformats
    or deletes (creating the section if missing); raw editing of the whole body
    stays available. Test against mangled notes: renamed or duplicated heading,
    bad dates, headings inside code blocks, text after the section.
- `[x]` **New Task modal: dock Cancel / Create at the bottom** — *(done 2026-12-08)* sticky at every width (was mobile-only); mobile Quick Create keeps its static row. Keyboard-open case unobserved. — *(feedback
  2026-12-08)* the footer scrolls with the form; it should stay visible while
  the fields scroll above it. Disabling Create until there's a title already
  works (`CreateTaskModal.ts`, `!this.formValues.name.trim()`); keep it. Check
  with the mobile keyboard open. A quick fix (step 1 of the working order).
- `[x]` **Today list needs a status indicator** — *(done 2026-12-08)* every list row shows a status pill (`.tt-badge-status`, tinted by the status colour). Also appears in status-grouped lists, where it repeats the group heading; trim if it reads as noise. — *(feedback 2026-12-08)* rows
  don't show status; the dot is priority (`TaskRow`, `.tt-priority-dot`).
  Suggested: a status badge or icon that can't be mistaken for the priority
  dot, and that respects the colour-spine model. Likely wanted in other list
  views too. Fits the Today redesign.
- `[x]` **Low priority has two colours** — *(done 2026-12-08)* blue everywhere; the priority field's `optionColors` is `PRIORITY_COLORS` itself. — rows use blue (`PRIORITY_COLORS`,
  `src/constants.ts`), the detail-pane chip uses yellow (`optionColors`,
  `src/schema/taskFields.ts`). Pick one and have a single source.
- `[x]` **`Future` down the dependency chain: derived, not written** —
  *(Taylor, 2026-12-18, replacing the 2026-12-08 idea of writing it)* it works
  like Hold and Blocked: tasks behind a Future one show "Future upstream" and
  keep their own status, so clearing it leaves nothing to undo. That is how the
  engine already behaves (`src/query/taskImpediment.ts`).
- `[x]` **Every surface follows the engine's dates** — *(done 2026-12-08)*
  one helper, `effectiveDueDate` (`src/store/taskSchedule.ts`), now feeds the
  query engine, status-bar counts, reminders (a projected date carries no due
  time) and CLI lint's `overdue`. Only a task the chain dates is affected (an
  undated task downstream of dated work); a standalone task with no dates of
  its own and no dated dependencies still has no date and is never overdue. A projected `~date` that has passed is styled
  overdue in rows and kanban. **At risk:** the resolver records `atRiskFinish`
  when an inferred start plus the estimate overruns an explicit due date; the
  task stays listed under its due date, dependents plan from the realistic
  finish, and an orange "At risk" badge shows in rows, kanban, graph cards
  ("Due X · At risk") and the detail pane's projected schedule; the status-bar
  tooltip counts them. Not done: an explicit `at_risk` field in Share/Sync
  exports and lint (`scheduled_end` past `due_date` already shows it).
  **Superseded in part 2026-12-17 (0.2.16):** projections now start from today,
  so they can't pass; status-bar counts, reminders, Today's Due and lint count
  explicit due dates only (`dueState`), and every view reads the plugin's one
  cached schedule (see HISTORY). — *(feedback 2026-12-08:
  "Everything should follow the engine practice")*. From reading the code:
  - **Follows it:** view queries (`applyQuery`: filters, sort, group, so Today
    and Agenda) and the CLI `due=` use the explicit due date, else the
    projected finish. Rows, kanban, graph and detail show the projection.
  - **Stored `due_date` only:** the status-bar overdue / due-today counts
    (`statusSummary.ts`), reminders (`reminderRules.ts`), overdue highlighting
    (`taskDateMeta.ts`) and CLI lint's overdue check. So a projected date can
    pass without being counted, flagged or reminded.
  - **Today omits overdue:** its query is due *is* today or In Progress, so a
    slipped task that wasn't started drops out. Fix with the Today redesign.
  - **Decided (Taylor, 2026-12-08):** when the dependency chain finishes after
    an explicit due date, keep the explicit date (views still list the task
    under it) and flag it, e.g. "At risk: earliest finish Dec 15".
  - Likely fix: one shared "effective due / overdue" helper that all of these
    call.
- `[x]` **Guided catch-up for slipped tasks** — *(done 2026-12-09, 0.2.14)*
  `CatchUpModal` + `query/catchUpPlan.ts`: slipped, stale In progress (the
  stale-reminder threshold) and finished-but-never-ticked; project by project,
  upstream first; Mark done (`completeAndRecur`), Tomorrow / Next Monday / In 2
  weeks / pick a date, Clear date, Future / Hold, any other status; Skip, Undo;
  staged until Apply. Opened from Today (summary button, an overdue project
  count), Forecast's Overdue strip, and the "Catch up on slipped tasks"
  command. Not done: batch selection (see "Catch-up: decide several tasks at once"). — *(feedback 2026-12-08)* a
  walk-through for bulk catch-ups and fixes. Suggested: start from the Agenda /
  Today triage action; go project by project in small batches; per task or
  selection offer Done, new date, clear date, Future / Hold, Cancel, Skip; show
  progress, allow stopping part-way, and allow undo. Order by dependency so
  upstream tasks are settled first. Candidate fixes beyond dates: finished but
  never ticked, no project, stale In progress. Related to the parked Evening
  review modal (section F), which assumes the Capacity planner; this doesn't.
- `[x]` **Agenda overlaps Today, and Overdue / No date cause overwhelm** —
  *(done 2026-12-09, 0.2.14)* the built-in view is **Forecast** (id still
  `agenda`): Today's bucket becomes an "Open Today" strip, Overdue / Later / No
  date fold into strips with Show, Overdue adds Triage. Custom agenda-rendered
  views keep every bucket open. —
  *(feedback 2026-12-08)* many tasks have slipped, and No date alone was 59 in
  the screenshot. Design with the Today item below. Suggested: Today = what to
  work on now; Agenda = what's scheduled ahead. In Agenda, drop No date (or
  collapse it by default) and collapse Overdue to a count with a triage action
  (reschedule, clear date, or park as Future, in batches). Merging the two
  views is the alternative if that split doesn't feel distinct.
- `[x]` **Catch-up: decide several tasks at once** — *(2026-12-16, 0.2.15)*
  "Decide several at once" lists what's left by project; tick tasks, or a
  project for all of its tasks, and one decision covers them. Staged until
  Apply, and Undo takes the batch back in one step. A task the decision wouldn't change stays in the list.
  Both modes warn when the staged dates leave a task at risk. Not done: spacing
  a shared date along the chain, and starting from the board's multi-select
  (catch-up only takes tasks that need it, so a plain selection would mostly
  come up empty).
- `[x]` **Start button on Today's Next up rows** — *(2026-12-16, 0.2.15)* runs
  the same Start as the context menu, so it also sets today's start date.
  `TaskRow` takes an optional `onStart`.
- `[x]` **Combine Logbook and Archive** — *(2026-12-16, 0.2.15)* the Logbook
  lists archived tasks too, marked **Archived** with Restore; work older than a
  week is grouped by month. Search, filters, Group and Sort cover both (archived
  notes' bodies aren't read, so search matches their name and hash only). Tapping
  an archived row opens its note. Board mode leaves archived tasks out. The old
  `archive` view id opens the Logbook. Known gap: someone who had hidden Logbook
  but not Archive has to turn Logbook back on in settings.
- `[x]` **Today view needs a fuller breakdown** — *(done 2026-12-09,
  0.2.14)* new `today` renderer (`TaskToday.svelte`, sections from
  `query/todayPlan.ts`; built-in only, custom views can't pick it). Overdue
  capped at 3 with Show all; summary and Catch up count in-progress work that
  slipped too. Not done: a Start button on Next up rows (added in 0.2.15).
  Cancelled tasks no longer reach Next up (0.2.16). — *(feedback 2026-12-08)*
  Taylor finds it "somewhat useless": a short flat list plus projects. Wanted:
  open projects, open tasks, and ones "we can grab off the top". Read as, to
  confirm: a ready-to-pick-up section (not blocked or held, directly or
  upstream; not started; no date forcing it into today), ranked by priority and
  how much it unblocks. Possible sections: Overdue / Due today → In progress →
  Ready to pick up → Open projects. This is the "realistic daily planning"
  differentiator, so sketch it before building. **Order and contents are open**
  (Taylor isn't sure, and thinks Today may be a mashup of views). Recommended
  starting point: In progress → Due (overdue + today) → Next up (ready, capped
  at about 5) → Projects as compact rows (progress + next ready task).
- `[x]` **"Bring TTasks to the front" button** — *(2026-12-16, 0.2.15)* a header
  button and a command. Desktop: the task rail, then Pomodoro while a session is
  on (otherwise detail), ending on the board; closed panes open. Phone and
  tablet: the board, or the task rail if the board is already showing, since
  the sidebars there cover it.
- `[ ]` **Redesign the task model: Status / Area / Labels (incl. `action`)** ⚖ 🔎
  — *(feedback 2026-12-08)* Taylor thinks the setup can likely be simplified.
  This is a design question about the task system itself, **not** part of the
  detail pane rework: which classifying fields and values a task needs. Design
  with Taylor before any code; settle it before the pane rework fixes a layout
  around today's fields. A change reaches the schema (`TASK_PERSISTENCE`),
  Share/Sync, settings and existing notes, so weigh it against `API_DESIGN.md`.
  - **Inbox / Active / In Progress overlap** *(Taylor, 2026-12-17: they "kind of
    overlap and clumsily solve different problems from different sides")*. They
    answer two questions. Inbox isn't a status: it means "no area yet", so "has
    this been sorted?". Active and In Progress are statuses: "has it started?".
    "Active" is the confusing one, since it means *not* started. Starting point
    for the session: rename Active to something like "To do", and let Inbox
    mean "not sorted yet", independent of status.
  - **Active is now Planned** *(Taylor, 2026-12-18; on `main`, unreleased)*:
    calmer than "To do". Planned = I intend to do this; Future = someday,
    nothing expected. The default for new vaults; Taylor renames their own in
    Settings (after 0.2.18, see HISTORY). Still open: Inbox as "not sorted yet".
  - Cancelled got a policy pointer ahead of this session (0.2.16): closed, not
    complete. See `isClosed`.
- `[x]` **Stray "Status" tooltip** — *(done 2026-12-08)* cause: Obsidian shows any `aria-label` as a hover tooltip, and the chip group had `aria-label="Status"`. Groups are now named by their visible heading (`aria-labelledby`). — *(feedback screenshot 2026-12-08)* it pops
  up over the status chips and hides the Project heading.
- `[ ]` **Notes editor: preview + raw box cuts off typing; use one native
  editor** 🔎 — *(feedback 2026-12-08)* in the New Item modal the rendered
  preview sits above a short textarea, and text being typed gets clipped.
  Taylor wants Obsidian's native rendering in the markdown sections instead of
  raw + preview. The preview already uses `MarkdownRenderer`, so the ask is
  Live Preview-style in-place editing. Scope first: as far as known there is no
  public API for embedding Obsidian's editor, so check the options and their
  breakage risk (desktop and mobile). Covers every markdown section, not only
  the create modal. If not viable, fix the clipping on its own.
- `[x]` **Detail pane says "Blocked by" for completed dependencies** — *(done 2026-12-08)* heading and chain tree say "Depends on"; finished entries get a check and muted text; "Blocked by N open" stays on the pill. The duplicated "Unblocks" is left for the layout rework. —
  *(feedback 2026-12-08)* in `TaskDetailRelationships` the list under the
  heading is every `depends_on` entry; only the styling of open ones differs.
  Likely fix: head the list neutrally (e.g. "Depends on"), mark completed
  entries as done, and say "Blocked by" only while something is open. Check the
  chain tree's "↑ Blocked by" label too. Same screenshot shows "Unblocks" in
  both the chain tree and the list below it; fold that into the layout rework.
- `[ ]` **Date controls: tabbed Exact / Relative pane** ⚖ — *(feedback
  2026-12-08)* Due date, Start date and the "Projected … inferred from
  dependencies" line don't make clear which dates are set and which are
  computed. Taylor suggests tabs for exact vs. relative dates. Assumed, to
  confirm: Exact = the date pickers; Relative = duration (estimated days,
  workweek / holiday options) projected from dependencies. Fits with the detail
  pane rework below.
- `[ ]` **Detail pane in a sidebar is cramped and needs a layout rework** —
  *(feedback 2026-12-08, desktop screenshot)* the task title is cut off with an
  ellipsis; the Project field and its open button spill past both edges of the
  pane. Taylor asks for an overall rework, not just those two fixes. Acceptance:
  the full title is readable and nothing clips at narrow sidebar widths.
- `[x]` **Status / Priority badges: selected vs. regular hard to distinguish,
  worse in dark mode** — *(2026-10-24, 0.2.4)* detail-pane chips now match the
  create modal: only the selected chip carries colour; the rest are neutral.
- `[x]` **(14b) Detail-pane dependency picker, take two** — *(2026-11-23,
  0.2.10)* it had regressed to plain A–Z: `TaskDetailRelationships` sorted
  same-project first, then `WikiLinkField` re-sorted by
  `context.values.parent_task`, which the detail pane never passed. Now its own
  grouped `<select>` (`groupDependencyCandidates`): this project → other
  projects → no project → Done (recent first), and downstream tasks (which
  would be a loop) aren't offered. The create modal's multi picker is unchanged.
- `[x]` **(14) Dependency-picker sorting** — *(2026-10-08)* real bug: the
  comparator did `a.parent_task === currentParentTask`, but stored tasks carry
  `.md` while the create modal's form value is extensionless, so "same project
  first" never matched there (the detail pane happened to work). Both sides now
  go through `normalizeRefPath`. Not addressed: completed/cancelled tasks still
  appear in the pickers — say if that is the other half of the complaint.
- `[ ]` **Share/Sync import: from regular notes** 🔎 — the Import tab only
  accepts a pasted JSON export. Needs scoping: "point at a note and parse tasks
  out of it" (adjacent to the checkbox-scan/promote flow) or something else.
- `[ ]` **Share/Sync import command surface** *(deferred)* — a direct
  import-from-clipboard command.
- `[x]` **A renamed task leaves stale link aliases** — *(2026-10-23)* a `name`
  change through `TaskStore.update` (detail pane, Share/Sync import) now
  re-aliases inbound `parent_task` / `depends_on` / `repeat_of` links.
  `blocked_reason` is free text and keeps its own wording.
- `[x]` Subprojects UI; Future cascades down; right-click Open; Share/Sync graph
  answers + weak-model wording; hover-transform scrollbar flicker; field CSS
  dedupe *(2026-08-24 → 2026-09-06; see HISTORY)*.

### Pomodoro

Core and all optional slices are done (state machine, service, detail-pane
control, settings, untethered sessions, CSV log, "focus until", sidebar pane,
status-bar countdown, log-partial-on-stop). Live sign-off is in §B.

- `[x]` **(15) Pomodoro discoverability** — *(2026-10-23)* a `timer` ribbon icon
  opens the pane, alongside the rail button, palette commands and the one-shot
  pane on first enable. Awaiting on-device check.

---

## D. Architecture, CSS & test debt

Phase 4 — ongoing, PR-sized. None of it is user-visible, so none of it blocks the
critical path except where noted above (AR-3, PB-4).

- `[x]` **AR-3 🟡 the Task field schema is defined in four places** — *(2026-10-22; see
  HISTORY)* three keyed tables, each `Record<keyof Task, …>`: `TASK_PERSISTENCE`
  (frontmatter), `TASK_JSON_CONTRACT` (Share/Sync; the import whitelist and AI
  meta list derive from it) and `TASK_FIELD_UI` (form controls;
  `TASK_FIELD_DEFINITIONS` derives from it). A new `Task` field doesn't compile
  until all three decide it.
- `[x]` **AR-1 🟡 component→plugin coupling** — *(2026-10-24; see HISTORY)* seven
  components migrated to callbacks (`TaskRow`, `TaskList`, `TaskAgenda`,
  `TaskDetailNotes`, `TaskArchiveView`, `TaskDetailRelationships`, `TaskKanban`),
  each with a render test. Three **shells** keep the plugin by design —
  `TaskBoard`, `TaskDetail`, `TaskGraph` — and `architectureBoundaries.test.ts`
  fails on any other component that imports it.
- `[x]` **AR-8 🟡 components take a host interface, not the plugin** —
  *(2026-10-24; see HISTORY)* `GraphHost` → `BoardHost` → `DetailHost` in
  `src/components/hosts.ts`; the plugin `implements` all three and the rig mock
  is asserted against each at compile time. No component imports the plugin or
  the store now (the boundary test is a flat rule). Settings writes go through
  `updateSettings(patch)`; anything needing `app` is a host method. Typing the
  mock fixed six drifts. `TaskDetail`'s Pomodoro logic moved to
  `taskDetailPomodoro.ts`; the detail helpers take the schema's `TaskSettings`.
- `[x]` **AR-9 🟢 modals take the whole plugin** — *(2026-10-24; see HISTORY)*
  `CreateTaskModal` / `FocusUntilModal` / `ShareSyncModal` take narrow hosts;
  the rig opens them with no plugin cast, and no modal may import the plugin.
- `[x]` **AR-2 🟡 `TaskGraph.svelte` is a ~2,750-line god component** — *(2026-10-22;
  see HISTORY)* now a 185-line plugin-facing shell over six plugin-free
  components in `src/components/graph/`, plus tested pure helpers (chain trace,
  edge attachment, pan/pinch gestures). Pixel-identical in the rig.
- `[x]` **AR-6 🟢 the codec's `kind` is type-checked against the field** —
  *(2026-10-23; see HISTORY)* `KindValue` + a mapped `PersistenceTable`; the
  decoders are a typed per-kind table. `@ts-expect-error` tests pin it.
- `[x]` **AR-7 🟢 settings normalization imports the audio module** — *(2026-10-22)*
  catalogue split into `integration/pomodoroSounds.ts`; `pomodoroAlert.ts` keeps playback.
- `[x]` **🟢 Pomodoro volume slider saves on every step** — *(2026-10-22)* debounced
  (400 ms) via Obsidian's `debounce`.
- `[x]` **AR-4 🟡 `TaskWriter` mixes four concerns** — *(2026-10-23)* checklist
  sync extracted: pure `store/checklistSync.ts` (boundary-listed, now tested)
  + I/O-only `ChecklistSyncService`, reached as `writer.checklistSync`.
- `[x]` **AR-5 🟢 smaller DRY / correctness items** — *(2026-10-22 / 10-23)* audit
  nits, then the duplicate ISO-date regexes via DT-6.
- `[x]` **TD-6 🟡 nothing type-checks `.svelte` files** — *(2026-10-22; see HISTORY)*
  the 13 errors are fixed and `svelte-check --threshold error` runs in `lint`, so
  `check`, CI and the release build all type-check components.
- `[x]` **TD-3 🟡 coverage visibility** — *(2026-10-23)* `npm run test:coverage`
  (v8, HTML in `coverage/`); CI's Node 24 leg posts the summary. Baseline: 70%
  lines, 84% branches. No thresholds.
- `[x]` **TD-4 🟢 component-test debt** — closed with AR-1 (2026-10-24): every
  migrated component has a render test. *2026-10-23:* vitest now resolves Svelte's
  `browser` build — before, `onMount` was a silent no-op in every component test,
  so mount-time logic (loading, renderer setup) was untestable.
- `[x]` **TD-5 🟢 date/time determinism** — closed for the query engine by DT-1's
  `today` injection (2026-10-09).
- `[x]` **Form controls without accessible names** — *(2026-10-23; see HISTORY)*
  the audit overstated it (the detail grid's `<label for>` already worked), but
  the project/dependency pickers were unnamed, "Repeat Type" labelled the Repeats
  menu (duplicate `id`), and most Create-modal labels pointed at nothing. Fixed
  via `FieldDefinition.ariaLabel`/`id`; `rig:smoke` now fails on an unnamed
  control or duplicate id in the detail pane or Create modal.
- `[x]` **A plugin root misses the design tokens** — *(2026-10-22)*
  `.tt-graph-fullscreen-modal` joined the token-root list.
- `[x]` **Hand-rolled popovers → native Popover API** — *(2026-11-06, 0.2.4)*
  `src/utils/popover.ts` (`menuPopover` action + pure `placeMenu` geometry):
  native `popover="auto"` + `popovertarget` where supported, today's
  CSS-positioned menu as the fallback for iOS 15–16 (Obsidian mobile's floor;
  `popover` needs iOS 17). `FilterDropdown` and `GraphProjectFilter` use it; the
  graph filter's full-screen backdrop button is gone (the top layer is above
  every stacking context). The capture-phase Escape stays in both paths, because
  native light-dismiss doesn't stop the keypress reaching the board's `document`
  handler. jsdom has no popover, so component tests cover the fallback and
  `rig:smoke` probes the native path (opens, sits under its trigger and on top,
  Escape doesn't leak, light-dismiss works).
- `[~]` **UI strings in one place (i18n)** — *(plumbing 2026-11-06, 0.2.4)*
  `src/i18n/en.ts` + typed `t()` (keys and `{params}` checked by `tsc`),
  `setLocale(getLanguage())` on load, English only. The two popover components
  are converted. **Remaining: the full sweep (Taylor, follow-up session)** —
  `hardcodedWording.test.ts` lists every file still to convert with its count
  (~570 strings in 54 files at the start). Note `sharePreamble.ts` (5): that's
  the Copilot export text, not UI chrome. Decide whether it belongs in the
  catalogue before moving it.
- `[x]` **`ImportConfirmModal` duplicates `confirmModal.ts`** — *(2026-10-22)* deleted;
  `confirmModal` gained `list` + `ctaClass`, and `modals/importConfirm.ts` supplies the copy.

---

## CLI (Obsidian ≥ 1.12.2 `registerCliHandler`)

Decided 2026-11-06 (Taylor):
- **CLI commands write directly**, with no confirmation modal. This differs from
  the URI handler on purpose: a command typed in your own terminal is deliberate,
  and agents can't click a dialog. Writes still go through `TaskStore`, so the
  unconverted-vault guard applies.
- **Output defaults to JSON**; `format=text` (and `tsv` where it fits) on request.
  Agents are the expected main consumer.
- **`ttasks:export` offers both the Share/Sync JSON and TOON, JSON by default.**

Command names are `ttasks:<action>` (the built-in `obsidian tasks` is unrelated).
`registerCliHandler` doesn't exist below 1.12.2 or on mobile, and our
`minAppVersion` is 1.8.7, so registration has to check it exists first. Tasks are
addressed by hash (`id=a1b2c3`). The read core is built as an internal service
that N3's façade will later wrap.

- `[x]` **CLI-1 read-only** — *(2026-11-06, 0.2.5)* `ttasks:list`,
  `ttasks:show`, `ttasks:export`, documented in `CLI.md`. `src/cli/cliCommands.ts`
  is pure (boundary-listed, 25 tests): `list` builds an ordinary `QuerySpec` (a
  Smart List's via `view=`, narrowed by the flags) and runs `applyQuery` with the
  board's schedule, so dates, search and hash lookup match the board. Tasks are
  the 'ai' export shape. `registerCli.ts` checks that `registerCliHandler` exists
  and answers with an error while the vault is unconverted.
- `[x]` **CLI-2 navigation** — *(2026-11-06, 0.2.5)* `ttasks:open` (task,
  or the board with no `id=`) and `ttasks:new` (the create dialog, prefilled;
  an unconfigured value is an error, not silently dropped as in the URI handler).
- `[x]` **CLI-3 writes** — *(2026-11-06, 0.2.5)* `ttasks:create`,
  `ttasks:complete`, `ttasks:status` (`reason=` with the blocked status),
  `ttasks:depend` (`remove`; refuses a loop). In `src/cli/cliActions.ts`, pure;
  side effects go through a `CliActions` host the plugin implements on
  `TaskStore`, so writes take the UI's path (stamping, recurrence, aliased
  links). The shared parsing moved to `cliCore.ts`. Every flag is validated
  before the first write; a write that's already true is `"changed": false`;
  a status/complete write that doesn't show up in the store is reported as an
  error (TaskStore signals failure with a Notice, not a throw).
  `registerCli.ts` now catches anything thrown and prints it as `{"error": …}`.
- `[x]` **CLI-4 schedule-aware CLI** — *(2026-11-06, 0.2.5)* Taylor: a
  caller won't understand that TTasks computes most dates, and "everything will
  get messed up". So the Share/Sync date rule ("most tasks have no dates on
  purpose; due only for a real deadline; size work with estimates") is now the
  CLI's too, and enforced by showing rather than telling: every write is a plan
  that can be previewed (`dry-run`) and reports `impact` (other tasks whose
  computed dates or impediment move) plus `warnings` (deadline rule, past date,
  a deadline the chain can't meet). New: `ttasks:context` (start here: today,
  status roles, the rules in words), `ttasks:update` (fields, `none` clears,
  label add/remove, project, notes/append), `ttasks:next`, `ttasks:why`. Dates
  stay `YYYY-MM-DD`/`today`/`tomorrow`/`none`: no natural-language grammar, the
  error names today and its weekday. `cliGuide.ts` is new (pure);
  `nextStartFor` moved to `completeTask.ts` for dry-run.
- `[x]` **CLI batch writes** — *(2026-11-06, 0.2.8; part of CLI-7)*
- `[ ]` **On-device check (CLI)** — against the next release: run
  `obsidian help` (twelve commands listed), `ttasks:context`, then
  `ttasks:create name=Test`, `ttasks:update … dry-run`, `ttasks:update
  add-depends-on=…`, `ttasks:update status=…`, `ttasks:complete` on it,
  `ttasks:next` / `ttasks:why`, and `ttasks:new` / `ttasks:open`. Check `impact`
  against what the board shows. Watch for: the created task appearing on the
  board; the dependency named in the reply (it reports before the store
  re-reads the file); the dialog from `new` taking focus from a terminal;
  **the strict flag check rejecting something Obsidian itself passes** (every
  command rejects a flag it doesn't declare; if Obsidian adds one, every call
  would fail). Headless sessions can't observe any of it.
- `[x]` **CLI-5 lint, note text, write echo** — *(2026-11-06, 0.2.6)*
  closes the gaps found after CLI-4. `ttasks:lint` (`src/cli/cliLint.ts`, pure,
  boundary-listed) runs `dangling-link`, `stalled-without-reason`, `thin-body`
  (< `min-body=`, default 40 chars), `open-under-finished-parent` and
  `prefixed-link`, on open work by default. Each issue has a `fix` command.
  `notes=` / `append=` now turn `\n` / `\t` / `\\` into what they stand for,
  and write task links bare (`[[id-slug|Name]]`, alias filled from the task
  name; other links and embeds are left alone), reported as `links_made_bare`.
  Write replies always carry `labels` (the text line included) and, when the
  body was set, the full `notes`, so a dry run shows what would land.
  `depend … remove` takes the hash of a dependency whose task is gone, so a
  dangling link can be cleared. Choices: `stalled-without-reason` covers the
  blocked status (and, since 2026-11-23, Hold — see Status semantics). "Finished
  parent" means the completion status (and the cancelled one, since 0.2.16).
  Whether Obsidian unescapes `\n` before the handler sees it is still unknown.
  Either way the result is the same, since an already-unescaped value has no
  `\n` left to convert.
- `[ ]` **CLI real-write check** — so far only `create … dry-run` has been run
  against a real vault. Unit tests cover the plan/host contract, not the file.
  Part of the on-device check above: run real `create` (with `labels=`,
  `source=`, `recurrence=`, `notes=` containing `\n` and a `[[Tasks/…]]`
  link), `update append-notes=`, `update status=`, `complete id=a,b`,
  `update add-depends-on=` / `remove-depends-on=`, and `lint fix`. Open each
  note and check the frontmatter (`ttask_labels`, `ttask_source`,
  `ttask_repeat_*`, `ttask_depends_on` as aliased links) and the body.
- `[x]` **CLI-6 lint parity with `planner.py`** — *(2026-11-06, 0.2.7)*
  Taylor ran 0.2.6's lint beside `planner.py lint`. 14 of its 23 issues were
  false `dangling-link`s (archived targets), the two disagreed on
  `prefixed-link`, and `overdue` / `format-drift` / `legacy-keys` were missing.
  Fixed:
  - **Archive.** `CliContext` gains `archived` (task notes under the archive
    folder) and `folderNotes` (every note directly in the tasks folder, with
    raw frontmatter, refused ones included). Links resolve against open and
    archived tasks. CLI writes make links to archived tasks bare, and
    `depend … remove` takes an archived dependency's hash.
  - **`prefixed-link`** now means a folder prefix only, and it reads the raw
    frontmatter links as well as the body. In the vault, 403b64 and a798b2
    carry `ttask_parent_task: [[Planner/Tasks/…|…]]`. The CLI had flagged
    b7c914 and d48e21 for a bare `[[a1f302-…]]` with no alias, which isn't a
    prefix.
  - **Scope per check.** The format checks (`dangling-link`, `prefixed-link`,
    `format-drift`, `legacy-keys`) read every folder note, completed included.
    The work checks read open tasks. `thin-body` reads Active
    (`statusPolicy.initial`) tasks only, as `planner.py` does. The
    `completed=` flag is gone.
  - **New checks:** `overdue` (due before today), `format-drift` (my reading
    of the term, since `planner.py` isn't on this machine: filename shape,
    `cssclasses`, required keys, unconfigured values, date/time/number shape,
    unaliased or non-wiki frontmatter links, a note with no `ttask_name`),
    `legacy-keys` (pre-`ttask_` names, from `TASK_PERSISTENCE` plus the
    cutover's converted keys).
  - **Not verified against the vault.** The vault isn't on this machine.
    Compare `ttasks:lint` with `planner.py lint` again, especially
    `format-drift`, where the two definitions may still differ.
  - **Open question:** the plugin writes frontmatter links through
    `generateMarkdownLink`, which follows Obsidian's *New link format*
    setting. If that's set to absolute paths, the plugin's own writes would be
    `prefixed-link`s. 403b64/a798b2 may come from that or from an older writer.
- `[x]` **CLI-6a `thin-body` regression** — *(2026-11-06, 0.2.8)* 0.2.7
  reported no thin bodies. Active tasks 4cf3a1 and 54999a are empty and
  ac0956 is 49 characters, and `planner.py` flags all three. The cause: "Active
  only" was written as `statusPolicy.initial`, which is the *first* configured
  status, and Taylor's list doesn't start with Active. Also, `planner.py` counts
  non-whitespace characters (ac0956 is 58 with spaces, 49 without), while the
  CLI counted spaces against a threshold of 40. Now `thin-body` counts
  non-whitespace characters, the default `min-body` is 50, and the scope is
  every open status except blocked/hold/future, with no dependence on list
  order. `thin-status=<a,b>` narrows it (`thin-status=Active` for exact
  parity). The default may flag In Progress stubs that
  `planner.py` skips. Cancelled ones are skipped since 0.2.16.

- `[x]` **New notes get folder-prefixed task links** — *(reported on 0.2.15;
  fixed 2026-12-17, 0.2.16)* the creation encoder (`encode()` in
  `src/schema/taskCodec.ts`) wrote the full path. New notes now carry
  `[[id-slug|Name]]` for the project, dependencies and the repeat link, from
  every way of creating a task. Later edits still go through
  `generateMarkdownLink`, so they follow Obsidian's link format setting.
  - The "missing task" claim came from an August note about an older version, so
    there is nothing more to chase (work agent, 2026-12-17).

- `[x]` **Scheduling, second release** — *(from the work agent's handoff and its
  0.2.16 report, 2026-12-17; released in 0.2.17)* check-back dates,
  `ttasks:apply`, dates explained in `ttasks:why`, `completed-date=`, the
  unticked-checklist warning, and completed dates that can't outlive the
  completion. Reasons in HISTORY. Unobserved in Obsidian: Today's "Check back"
  section, the detail field, the kanban badge, the reminder, and `apply`
  reading a file from disk.

- `[x]` **`ttasks:why` states the start once** — *(work agent, 2026-12-18; on
  `main`, unreleased)* the date and its cause are in the Starts line and
  `dates.start`; `reasons` keeps only the work further back that it rests on.

- `[ ]` **CLI, next** — *(work agent, 2026-12-17)* `ttasks:report`, and format
  repairs in `ttasks:lint fix`. `ttasks:changes` waits for the activity-log
  design (Structured task updates).

- `[x]` **"none" sticks for the Future and Hold status settings** — *(2026-12-18;
  on `main`, unreleased)* a chosen blank is kept instead of falling back to the
  default name.

- `[x]` **CLI-8 two write bugs from the field** — *(2026-11-06, 0.2.9 — released
  2026-11-10; the bug was re-reported on 0.2.8 because the fix sat unreleased)*
  - **An apostrophe in a linked name broke the note.** At creation,
    `parent_task` / `depends_on` links are written as single-quoted YAML,
    and `Check Kostya's 2021…` ended the scalar early, so the store stopped
    seeing the task. The encoder (`taskCodec.ts`) now doubles `'`. Notes
    already written this way need a hand fix (switch to double quotes).
  - **`ttasks:update` turned checklist lines into subtasks.** `updateNotes`
    always ran the notes editor's "plain `- [ ]` line → child task" step,
    so a CLI body write created one child per line (23 for four tasks, since
    cleaned up). The feature is **removed everywhere**, detail pane included
    (`checklistMaterializer.ts` deleted): every body write is verbatim. A line
    that already links a task still syncs status both ways.

- `[x]` **CLI-7 one vocabulary** — *(2026-11-06, 0.2.8; breaking)* from
  the API audit (planner.py is retired, so `ttasks:lint` is the only linter).
  - **Flags are named after the output field** they set or filter, `-` for
    `_`: `due-date`, `start-date`, `estimated-days`, `labels`, `parent`,
    `depends-on`, `blocked-reason`, `assigned-to`, `recurrence`,
    `recurrence-type`, `notes`. List fields take `add-` / `remove-`;
    `append-notes=`. Reads use `show-notes=` for how much body to show, which
    ends the `notes=` collision (`update notes=full` used to write "full").
    `completed=exclude|include|only` everywhere, default exclude (`export`
    used to include). `create` and `update` share one flag table and one parser
    (`readFields`).
  - **Fewer commands.** `ttasks:status` and `ttasks:depend` are gone: status
    and dependencies are `update` fields. `update status=<completion>` takes
    the completion path (recurs), after the other fields are written.
  - **New fields:** `source`, `assigned-to`, `workweek-only`, `recurrence` /
    `recurrence-type` (the Share/Sync presets, through `repeatFromContract`;
    custom rules stay in the repeat builder), and `blocked-reason` without a
    status change. CLI output adds `source` / `workweek_only` when set;
    `ttasks:export` is unchanged (it's the Copilot contract).
  - **Batch:** `update` / `complete` take `id=a,b,c`, planned in order
    against each other, validated before any write, with one combined impact.
  - **Reply shape:** `{verb, changed, tasks: [...], spawned?, warnings:
    [{ref, message}], impact}` for every write. Errors carry a `code`
    (`bad-argument`, `unknown-value`, `not-found`, `ambiguous`, `not-a-date`,
    `dependency-loop`, `nothing-to-change`, `unavailable`, `write-failed`).
  - **Strict flags:** every command rejects a flag it doesn't declare
    (`strictFlags` in `cliCore.ts`), so an old name errors rather than being
    ignored.
  - **Task references** resolve by hash, path, or unique exact name on every
    flag (`resolveOne`); an ambiguous name lists the candidates.
  - **Warnings are problems only.** The deadline and start-date reminders
    are gone (the rules live in `ttasks:context`). The downstream warning
    fires only when there is open work downstream.
  - **`ttasks:lint fix`** (+ `dry-run`) repairs link form (prefixed links in
    frontmatter or body, unaliased frontmatter links) through a new
    `CliActions.replaceFrontmatterLinks` (processFrontMatter) and
    `updateNotes`. Everything else is reported with a `fix` command.

---

## E. Gated on Taylor (not headless-workable)

- `[ ]` **N3 public API — review, then implement** — `API_DESIGN.md` is written and
  Taylor's decisions on the five open questions are recorded (2026-07-09);
  implementation ships only after Taylor's review of the final doc. **Wait for
  AR-3 and MD-1**: the descriptor table changes how API fields are exposed, and
  the prefix rename changes every property name the doc's examples use.
- `[ ]` **N7 Bases compatibility** — needs the live vault with Bases enabled. Ship
  `Scripts/TTasks.base` (views: Active, Due this week, By area, project rollup),
  verify aliased wiki-links / `labels` list / quoted date fields resolve, document
  in the README. **Do it after MD-1**, so the `.base` file isn't written against
  property names that are about to change. **No schema changes** without a
  written proposal first.
- `[ ]` **C2-F2 mid-column whitespace** ⚖ — a semantic tradeoff: pulling
  source-only nodes rightward changes what a column *means* and can perturb the
  0-crossing layout. Full analysis in `HISTORY.md` (C2 workshop).

---

## F. Later — roadmap features

Roughly priority-ordered within each group; not committed. *(Re-checked
2026-10-08: none of these have started — no code-block processor, no native
`Notification` use, no milestone or Eisenhower code, no density toggle.)*

**Portable engine + server** *(idea, feedback 2026-12-08; exploratory)*

- `[ ]` **Run the engine outside Obsidian** 🔎 ⚖ — Taylor finds being locked to
  Obsidian somewhat limiting. UI stays an Obsidian plugin; a server component
  would tie in for agents, notifications and better Pomodoro support.
  - **Starting point:** `src/query/`, `src/repeat/` and `src/schema/` are
    already free of Obsidian imports. The read/write layer is not
    (`TaskStore`, `TaskWriter`, `TaskRelationships`, `ArchiveService`), so it
    needs a storage interface with an Obsidian and a filesystem implementation.
  - **Open questions:** how the server gets the vault (which sync, how
    conflicts are handled with two writers); how notifications reach devices;
    where a running Pomodoro's state lives.
  - **First slice, suggested:** read-only server (query tasks, send due
    reminders), which avoids the two-writer problem.
  - Design alongside `API_DESIGN.md` and the notification-service item below;
    the task model redesign should come first.

**Power features**

- `[ ]` **Centralized notification + error-handling system, + desktop native
  notifications** 🔎 — *scoped 2026-07-21.* Notification firing is **fractured**:
  50+ ad-hoc `new Notice(...)` call sites, each building its message inline. The
  only shared helper is reminder-specific. **No code anywhere uses the
  native/Electron `Notification` API**, so nothing surfaces at OS level when
  Obsidian is backgrounded — presumably the itch behind the ask.
  - **Folded in:** the error/failure path is fractured the same way and worse —
    no single try/catch → log → notify helper exists. At least four inconsistent
    patterns coexist (`plugin.log()` + `Notice`; silent `console.warn` with no
    user feedback; `console.error` + `Notice`; and three separate mini-helpers
    each covering only their own call sites). *(Partly improved 2026-08-31:
    `plugin.log` is dev-gated and `plugin.logError` always reports.)*
  - **Direction:** one `NotificationService` owning success/info/error variants
    that every call site routes through. On desktop additionally fire the
    Web/Electron `Notification` API with a click handler that focuses the window
    and navigates to the task. On mobile the API isn't available — gate behind
    `Platform.isDesktop`, mobile stays `Notice`-only. New setting defaulting
    **off** (it triggers a permission prompt).
  - **Still needs scoping:** which notification *types* get the native upgrade
    (Pomodoro phase-complete and due-date reminders are the obvious candidates;
    error/CRUD notices stay in-app). DT-2's `due-time-passed` reminder is a
    natural first consumer.
- `[ ]` **Natural language quick capture** — parse `Fix bug #high due:tomorrow
  @Project blocking:abc123` from palette / status bar / mobile FAB. Unblocked
  (was gated on a stable filter engine). *(The emoji-field capture parser exists;
  this is a different, free-text grammar.)*
- `[ ]` **Capacity-aware Today planner** — a "for today" flag independent of due
  date; suggest top tasks by `estimated_days` vs. available hours; overload
  warning. May overlap Cycles — design together.
- `[ ]` **Cycles / Sprints (investigate)** — time-boxed windows; pull tasks in,
  track velocity.
- `[ ]` **Obsidian ecosystem compatibility** — daily-note integration,
  Tasks-plugin `- [ ]` render, Dataview/Datacore schema compat, Templater hooks.
  **The Templater-hooks / "expose API" piece is the same work as N3** — dedupe
  when N3 lands.
- `[ ]` **Markdown code-block processor** — ```` ```ttasks filter:… ```` embeds a
  live task list in any note. High value if the plugin is ever published.

**Data-model expansion** *(each adds frontmatter or body structure — land after
MD-1/MD-4 so they're born prefixed)*

- `[ ]` **Activity log on tasks** — timestamped append-only log in the note body;
  auto-entries for status/creation/completion/recurrence; manual comments;
  renders as a detail-panel timeline. Pomodoro session logging is a first
  consumer — consider building the shared log here.
- `[ ]` **Milestones within projects** — zero-effort dated task that gates
  downstream deps; diamond node in the graph; markers on the timeline.
- `[ ]` **Icon/emoji field** for statuses/areas/labels — separate `icon` from
  `label` so compact views can be icon-only.
- `[ ]` **Eisenhower Matrix view** — 2×2 Important × Urgent; urgent from
  due-proximity, important from priority.
- `[ ]` **Sections within projects** — sub-grouping (`Design`/`Dev`/`QA`);
  investigate a `section` field vs. lightweight `parent_task` grouping.

**Small, still-open**

- `[ ]` **Kanban drag-to-reorder within a column** (priority ordering).
- `[ ]` **Card density toggle** (compact vs. detailed) — the per-card *field* set
  shipped; a density toggle did not.

**Deferred / investigate later** (parked, needs a design or a precondition)

- `[ ]` **Evening review modal** (GTD clarify) — needs the Capacity planner first.
- `[ ]` **Workload view** — needs a real multi-user `assigned_to` story.
- `[ ]` **Habit tracking** — arguably its own plugin; revisit post-core.
- `[ ]` **CodeMirror embed / true Live Preview in detail** — deferred (mobile
  keyboard risk).
- `[ ]` **Mobile authoring toolbar** — floating row above the keyboard; deferred
  (WKWebView complexity).
