# TTasks — Development History

The dated journal of what shipped and **why decisions went the way they did**.
Consolidated 2026-08-02 from the former `ROADMAP.md`, `CLAUDE.md`'s "Recent
Updates" sections (which had drifted into two parallel journals of the same
events), and the eight closed-sweep files that lived in this directory.

This is history, not a work registry. **Open work lives in `PROJECT.md`.** An
unchecked box quoted here is historical — do not treat it as live.

Full detail for anything summarized here is recoverable from git.

---

## 2026-12-18 — Dated updates and status history

- **A section, not loose dated headings.** Taylor's notes already used
  `## <date>` headings, and fitting the format to that habit was the first
  proposal. Taylor asked what is right for Markdown and Obsidian instead: a log
  nests under its own heading, folds and links as one, has a clear end, and can't
  be confused with a description heading that happens to start with a date.
- **Lenient reading, insert-only writing.** The note is the source of truth.
  Unreadable stamps keep their text and their place; adding never moves or
  rewrites a line. It edits the file on disk, not the store's copy.
- **Local time with its offset.** JavaScript knows the offset, so Obsidian's lack
  of a timezone type doesn't matter. The pane names it only when it differs from
  the device's.
- **Status history is frontmatter, as text lines.** It is written in the same step
  as the status, where a body edit could clash with typing. Objects were the
  problem before: the Properties panel shows them as a blob. `archive_history`
  moved to text for the same reason, converting as each note is next written.
- **A repeat's next instance starts without the old updates.** They describe the
  finished one.

## 2026-12-18 — Active becomes Planned

- **Why.** "Active" meant *not* started, and "To do" in a long list reads like a
  debt. "Planned" pairs with Future, which is someday with nothing expected.
- **Only the default changed.** A vault keeps its own list, so an existing one is
  renamed in Settings, not by an update.
- **A rename now reaches all of settings** (`settings/applyRenames.ts`). It used to
  change the notes and three status pointers, and leave saved view filters, quick
  actions, collapsed columns, capture defaults and the Share/Sync filter on the
  old name, where they quietly matched nothing. A renamed area also lost "skip
  weekends".
- **Future stays derived.** Writing it down the chain was considered and dropped:
  clearing the badge has to show each task's own status again.

## 2026-12-17 — Check-back dates, true completion dates, `ttasks:apply`

From the work agent's report on 0.2.16.

- **A completed date belongs to a completed task.** Every route to another
  status now clears it, whatever the previous status was, and ticking a child
  that is already done no longer restamps it. Hand edits can't be stopped, so
  `lint` flags them and `lint fix` clears them.
- **`completed-date=` moves completion-based repeats too.** "Two weeks after I
  last did it" means after it was done, not after it was logged. Work logged
  late can spawn an instance that is already due, which is true. Correcting the
  date later leaves an existing next instance alone.
- **Check-back is a nudge, not a date.** Parked work only, cleared by picking the
  work up, never read by the schedule. A due date used this way told everything
  downstream the work would finish then.
- **`ttasks:why` names the task to chase.** The resolver now records what set
  each start (`startSetBy`), so the explanation can't disagree with the date.
- **`ttasks:apply` adds no rules.** Each edit becomes the single command's params
  and goes through its planner. Edits are planned twice: all up front, so a
  mistake writes nothing, and again as each is written, since a task the file
  creates has no real ref or path until then.

## 2026-12-17 — The schedule plans from today

From a handoff by Taylor's work agent, reviewed and agreed the same day. The
old resolver chained dates from whatever was last dated, so work behind a
dependency finished in September was "planned" for September, and a chain with no
dates had no plan. The 13 acceptance cases are `store/scheduleRules.test.ts`.

- **Rules.** Unfinished work never sits before today. Not started: the latest of
  its chain, its start date ("not before") and today, on a working day. Started:
  its real start, finishing today at the earliest. An estimate, an open
  dependency or an open dependent is enough to get a date; no estimate is one
  day. A lone due date counts back by the estimate. A project with only a start
  date gets no finish. Dates are earliest finishes, not a workload plan.
- **Two questions, one answer each.** "When is it planned?" is
  `effectiveDueDate` (filters, sort, Forecast). "Is it due?" is `dueState`,
  explicit due dates only: a projection moves with today, so "projected for
  today" is true of most ready work every day and would flood Today's Due, the
  status bar and reminders. Ready work shows in Next up instead.
- **Parked work is projected but `tentative`** (Blocked, Hold, Future, or behind
  one), and stays off day lists unless it has a date of its own.
- **One schedule for everything.** The graph and timeline used to recompute dates
  from the tasks on screen, so hiding a finished dependency moved the rest.
  Taylor spotted it as wasteful; it was also wrong. Views now read
  `host.taskSchedule()`, cached on the task array, the date and the settings it
  depends on, and filter the *result*.
- **Slipping needed its own trace.** Once projections restart from today, nothing
  undated can look late. The resolver records `slippedFrom`, the finish the
  original plan gave, on the first open task of a chain only, so one late task
  doesn't bring everything behind it into catch-up.
- **Catch-up writes "not before" for undated, unstarted work**, so a guess
  doesn't become a deadline. Starting a task stamps `start_date` when it has
  none or a later one; resuming paused work keeps the first.
- **Cancelled is closed, not complete.** `StatusPolicy.cancelled` (nullable, like
  Hold) and the derived `is_cancelled`; `isClosed()` replaced most uses of
  `is_complete`. The query field `is_closed` backs the built-in views. Brought
  ahead of the task-model session because Next up and lint offered cancelled work.
- **`ttasks:next` uses Today's readiness test** instead of "scheduled for today",
  which listed work still waiting on something.
- **New notes' links are bare** (`[[id-slug|Name]]`).

Checked in the rig (desktop and phone); none of it has been seen in Obsidian.

## 2026-12-16 — Bring to front, catch-up in batches, Logbook takes in the Archive

The rest of 0.2.15; closes step 6 (navigation batch).

- **Bring to front ends on the board.** Panes open rail → right side → board, so
  the keyboard lands on the board. Right side: Pomodoro while any session is on
  (a break or a pause counts), otherwise detail. On mobile the sidebars are
  drawers, so it shows one thing at a time: the board, or the rail when the
  board is already in front. Order and rule are pure (`views/bringToFront.ts`).
- **Catch-up steps are batches.** `steps: StagedDecision[][]`, one per press, so
  Undo needs no special case, and one-at-a-time is a batch of one. A ticked task
  the decision wouldn't change (Clear date on a projected date) stays in the
  list rather than being counted as handled.
- **The chain warning re-runs the real schedule** over a preview of the staged
  decisions (`previewDecisions` → `taskSchedule(tasks)` → at-risk), not a date
  comparison, so it says what the At risk badge will say after Apply. It also
  catches tasks outside the queue that a new date pushes out. Queued tasks with
  no decision yet aren't named.
- **Archived tasks became whole `Task`s** (`store/archivedTask.ts`), read from the
  metadata cache through the same codec, replacing the summary type. Filters,
  grouping and sort then needed no special cases. They stay out of `TaskStore`,
  so the Logbook reads them on open and again after the store changes, and rows
  offer only what works on an archived note: open it, or Restore.
- **An archived task is finished work whatever its status**, so a Cancelled one is
  listed; its status is shown as written even if settings no longer have it.
- **"Earlier" became months** for the whole Logbook, since the archive can be
  years long, and the list draws 200 rows at a time.
- The `archive` view id maps to `logbook`, so a saved layout still opens.

Verified in the rig (desktop and phone) except bring to front, which only exists
in Obsidian's own shell; none of it has been seen in Obsidian.

## 2026-12-16 — Graph navigation batch, Start on Next up

Step 6's graph half plus the Start button Taylor asked for on 2026-12-09.

- **Pinned lane titles are computed, not `position: sticky`.** The lane headers
  live in a `transform: scale()` stage and sticky offsets ignore transforms, so
  sticky would drift at any zoom but 100%. `store/graph/graphViewport.ts` works
  out how far to push a header's content in from each end; the chip itself still
  spans the lane. Below 180px of visible lane the content leaves with the lane.
- **The badge isn't a button.** A graph card already is one, so the graph reads
  the click target. On touch it also checks the real point: Chromium retargets a
  near miss to the nearest tappable-looking element, and the badge's hover and
  cursor styles were enough to turn taps on the *title* into "go to cause". Found
  in the rig with touch emulation; those styles are now mouse-only.
- **Following a cause pins it**, so its chain (which includes the card you came
  from) lights up, and the "X is waiting on Y" bar lives exactly as long as that
  pin. Several causes are stepped through with Next, ones on the graph first.
- **The Future row** takes consecutive columns from 0 in its lane, between the
  open work and finished branches. Without a configured Future status nothing is
  packed.
- **Start reuses the quick action**, so status, start date and notice match the
  context menu. A second press within 700ms is ignored: the list reflows under
  the pointer, so a double-click would have started the next task as well.
- Today's list gained bottom space, since the `+` button sat on the last row's
  Start.

Verified in the rig (desktop, phone with touch, light theme); not in Obsidian.

## 2026-12-09 — Today rebuilt, Agenda becomes Forecast, guided catch-up

- **Mocked up first, then decided with Taylor** (design canvas, 2026-12-08/09):
  Today = Open projects → In progress → Due → Next up; projects are
  area-tinted **cards** (the one sanctioned exception to "colour lives on the
  spine") so they never read as tasks, and each attention count (overdue,
  blocked, at risk, on hold, in progress) toggles a panel of those tasks.
- **Next up ranks dated before undated** (Taylor: a date, set or projected,
  means more urgency), then priority, then how many open tasks it releases.
  Ready = not started, dependencies done, no Blocked/Hold/Future reaching it,
  start date not in the future.
- **Today is its own renderer, not a query.** The old Today was a filter (due
  *is* today or In Progress), which is why slipped, unstarted work vanished.
  The new one narrows to open tasks and `buildTodayPlan` partitions them, so
  toolbar filters still apply. `'today'` joins `TaskViewRenderer` but not the
  set a stored custom view may hold.
- **Agenda → Forecast**, id kept as `agenda` so hidden-view and status-bar
  settings still resolve. Forecast-only behaviour sits behind a prop, so
  custom agenda views are unchanged.
- **Catch-up writes nothing until Apply** (Taylor's call), so closing the modal
  abandons a pass. The queue is a snapshot taken on open. Having no project
  was dropped as a catch-up reason (Taylor); stale In progress reuses the
  stale-reminder threshold rather than adding a setting. New `CatchUpHost`;
  `BoardHost.openCatchUp`.

---

## 2026-11-23 — Graph drag editing, "task before" in the menu, grouped dependency picker

- **Graph #12 shipped as four gestures**, with Taylor deciding the open
  question: "reordering" means *lane move + chain insert*, not a persisted row
  order (that would have needed a new `ttask_` field and an opt-out from
  auto-layout). Taylor also asked for break-link at **both** ends of an edge,
  "rather than trying to find the middle", so each dependency edge gets a
  control at each attachment point. Those sit on the card sides, so the `+`
  handles moved to the bottom corners.
- **Insert-before splices.** Dropping X on Y first closes X's old gap (its
  dependents take its blockers), then X takes Y's blockers and Y waits on X
  alone. Without the splice, dragging a later step ahead of an earlier one
  (`a→b→c→d`, d onto b) closes a loop every time.
- **Planning is pure and whole-store.** `store/graph/graphEdits.ts` returns ops
  or a refusal (`cycle`/`exists`/`noop`/…), and the graph plans against
  `GraphHost.taskStore.tasks`, not the filtered board, so a filter can't hide
  the task that closes a loop. `GraphHost` gained `taskStore` writes and
  `notify`.
- **Touch** never drags a card body (a press there is the tap that opens it);
  a tapped card shows a move grip next to its `+` handles and break controls.
- **Context menu:** "New task before this" joins "New task after this"
  (renamed from "Create dependent task"), matching the graph's left/right `+`.
- **Dependency picker (14b):** the detail pane had silently gone A–Z again,
  because `WikiLinkField` re-sorted using a context the pane never passed. It
  now has its own grouped select and drops downstream (loop) candidates.

## 2026-11-06 — CLI-8: apostrophes in links; CLI bodies stay verbatim

Both bugs were reported while working on the vault through the CLI.

**Apostrophes.** The creation-time encoder wrapped links in single quotes
without escaping, so any linked task name with `'` produced unparseable
frontmatter. In YAML single-quoted scalars the only escape is `''`, so we
double the quote (`singleQuoted()` in `taskCodec.ts`). Edits made later go
through `processFrontMatter`, which was already safe.

**Checklist materialization — removed.** Turning a typed `- [ ]` line into a
child task lived inside `TaskWriter.updateNotes`, so every caller inherited it:
the CLI, lint's body repairs, Share/Sync import. A first pass made it opt-out
for those callers. Taylor's call was to drop it from the detail pane too. A
checklist in the notes is content, and children named after whole sentences
(parented to a task, empty bodies) were never what anyone wanted. The
materializer and `buildChecklistChildInput` are deleted. Linked-line status
sync (`checklistSync.ts`) stays, both ways.

## 2026-11-06 — CLI-7: one vocabulary for the CLI

An audit of the CLI as an API found one footgun (`notes=` meant "how much body
to show" on reads and "the body" on writes, so `update notes=full` wrote the
word "full"), uneven naming (`due=` / `estimate=` / `project=` / `depends=` /
`on=` / `reason=` against output fields `due_date`, `estimated_days`,
`parent`, `depends_on`, `blocked_reason`), and warnings that restated the
deadline rule on every `due=`. Taylor asked for uniform wording across calls.

- **The rule: a flag is named after the output field.** It's the only naming
  scheme a caller can derive without reading docs, because the output teaches
  it. Short names (`due=`) read better to a person; agents are the main
  consumer, and they learn from the JSON.
- **Two commands removed rather than aliased.** Once status and dependencies
  are `update` fields, `ttasks:status` and `ttasks:depend` were a second way to
  do the same thing. Aliases would keep two vocabularies alive. The CLI was a
  day old, so it broke once, in one release.
- **Strict flags.** Renaming without it would have made old calls fail
  silently: `create due=…` would drop the date. The risk is an extra parameter
  Obsidian passes, which would fail every call; that is on the on-device list.
- **Warnings are problems only.** A warning that always fires teaches callers
  to skip warnings, and then they miss the ones that matter: a past date, or a
  deadline the chain can't meet.
- **`lint fix` only for what's mechanical.** Link form has one right answer.
  A dangling dependency or a thin body needs a decision, so lint reports it
  with a command, and doesn't guess.

## 2026-11-06 — CLI-6: lint sees the archive, and agrees with planner.py on scope

First real comparison of 0.2.6's `ttasks:lint` with `planner.py lint`: 23
issues, 14 of them false `dangling-link`s to tasks in `Planner/Archive/2026/10/`.
The CLI context only held the store, which loads `Planner/Tasks`.

- **The lint reads the folder, not the store.** The store refuses old-format and
  nameless notes, which are exactly what `legacy-keys` and `format-drift` exist
  to find. So the host now passes every folder note's raw frontmatter, plus the
  archived task notes for resolving links. That keeps it a snapshot and keeps
  `cliLint.ts` pure.
- **`prefixed-link` was two bugs.** It read only the body, and it treated "has no
  alias" as non-bare. `planner.py`'s hits were frontmatter parent links with a
  `Planner/Tasks/` prefix on completed tasks, which the CLI skipped by default.
  The format checks now cover completed notes too; a bad link is wrong
  whatever the status.
- **`thin-body` on Active only**, matching `planner.py`. A Future or Hold task is
  allowed to be a stub.

## 2026-11-06 — CLI-5: lint, note text, and replies that show what landed

Taylor ran CLI-4 against the vault, using `create … dry-run` only, and found four
gaps. The planner skill's `planner.py lint` was still the only hygiene check. A
dry run didn't show `label=` / `notes=` back. Nothing in `src/cli` handled
`\n`, even though `obsidian help` (Obsidian's text, not ours) says `\n` is a
newline. And the body path could write the folder-prefixed links the skill's
`prefixed-link` check rejects.

- **`ttasks:lint`** ports the skill's checks to the store, using the same ref
  index the UI resolves links with. A body link counts as a task link if it
  resolves to one, or if its filename has the `{6hex}-` shape (that's how a
  link to a deleted task is caught without vault access).
- **Normalize on write rather than only lint.** The CLI rewrites resolvable task
  links to the bare form as it writes, and reports what it changed. Linting
  alone would make every caller remember the rule; the CLI is where the text
  enters.
- **Unescape ourselves.** It's harmless if Obsidian already does it, and it
  fixes the case where it doesn't. `\\` is the escape for a literal `\n`.

## 2026-11-06 — CLI-4: the CLI shows the schedule instead of assuming it's understood

Taylor's concern after CLI-3: TTasks works out most dates itself (dependency
chain, estimates, per-area working calendar), and Blocked/Hold/Future spread
downstream. A person or agent using the CLI won't know that, will read a blank
due date as missing data, stamp dates everywhere, and restatus every waiting
task. The rule already existed for Share/Sync (`meta.dates`: most entries have
no dates on purpose; due only for a real external deadline; size work with
`estimated_days`), but the CLI neither said it nor showed its consequences.

- **Show, don't just tell.** Rules in words (`ttasks:context`) help a reader
  who reads them. The stronger fix is mechanical: every write is a `WritePlan`
  that the runner previews or applies, and both report `impact`, a diff of the
  derived fields (`scheduled_*`, `impeded`) across the whole graph before and
  after. It reuses the export's derived state, so the numbers are the board's.
- **Warnings where the rule bites.** Setting a due date always restates the
  deadline rule; a past date and a deadline the chain can't meet (computed by
  scheduling the task without its due date) are called out. Restatusing to a
  spreading status warns against doing the same downstream.
- **No natural-language dates.** Considered "friday" / "+3d"; declined.
  "Friday" depends on locale and week start, and a quietly wrong date is
  exactly the failure this slice is about. The error names today and its
  weekday, which is all a caller needs to compute an ISO date.
- **Batch writes deferred, not via Share/Sync.** Taylor: Share/Sync is a manual
  bridge for a Copilot that can't run anything, so `ttasks:apply` of its
  change-set isn't worth building. Multi-id writes sit naturally on the plan
  model and are logged in `PROJECT.md`.
- `ttasks:next` and `ttasks:why` answer the two questions that otherwise need
  the propagation rules applied by hand.

---

## 2026-11-06 — CLI-2 and CLI-3: the CLI can open and write

`ttasks:open`, `ttasks:new`, `ttasks:create`, `ttasks:complete`,
`ttasks:status` and `ttasks:depend` (documented in `CLI.md`). Decisions worth
keeping:

- **Commands stay pure; side effects are a host.** `CliActions` is to the CLI
  what the AR-8 host interfaces are to components: `cliActions.ts` validates
  against the snapshot and calls `create` / `complete` / `update` /
  `addDependency`, which the plugin maps one-to-one onto `TaskStore`. That's
  why a CLI write needs no frontmatter code of its own, and why the tests run
  against a fake store.
- **Validate everything, then write.** A multi-target `depend` checks every
  target (self, loop, unknown) before the first write, so an agent never has
  to clean up half a batch.
- **Idempotent by default.** Completing a completed task re-stamping
  `completed` (and possibly tripping the recurrence guard) helps nobody; an
  agent retrying after a timeout should get `"changed": false`.
- **The store lags on some writes.** `update` patches the store optimistically,
  so `complete` / `status` re-read it and treat a missing change as a failure
  (TaskStore reports failure with a Notice, not a throw). `create` and the
  dependency writes only reach the file; the store catches up from the
  metadata cache a moment later. Those commands report the state they wrote,
  with links in the in-memory `.md` form so names resolve. (`types.ts` said
  relationships were held without `.md`; that was stale and is corrected.)
- **Loops are refused** at the CLI, though the UI only warns about them: an
  agent building a plan is the likeliest source of an accidental cycle, and the
  Share/Sync rules already tell it "never make a cycle."
- **Thrown errors become output.** What the Obsidian CLI does with a rejected
  handler is undocumented, so `registerCli.ts` prints it as `{"error": …}`.

---

## 2026-10-24 — Two ⚖ calls taken for 0.2.4: #16 and selected chips

**(16) Graph vertical sort.** Same-column roots stacked by date, so a finished
chain — always the earliest-dated work — floated to the top of its lane. The
rule chosen: a *settled* node (completed, nothing open anywhere downstream —
`findSettledPaths`, a fixpoint so cycles terminate) is laid out in a second pass
of `packLaneNodeRows`, below all open work, whatever its date or priority. A
completed step that still feeds open work is *not* settled: sinking it would
bend every arrow on a live chain. The graph only shows completed tasks that sit
on a chain, so in practice this is "finished chains sink". The rig gained a
finished-chain fixture for it.

**Selected chips.** The detail pane's Status/Priority chips tinted *unselected*
coloured options too (42% border + coloured text), so the selected one differed
only by an 18% fill — invisible in dark mode. Now only the selected chip carries
colour, matching the create modal, which already worked that way.

---

## 2026-10-24 — AR-9 closed: modals take host interfaces too

The three modals the rig opens got the AR-8 treatment: `CreateTaskHost`,
`FocusUntilHost` and `ShareSyncHost` in `src/components/hosts.ts`, implemented by
the plugin and asserted against the rig mock. Removing the `plugin as never`
casts immediately surfaced real mock drift — the rig's `taskStore` had no
`resolveRef` (a dependency chip in the create modal would have thrown), `create`
returned a partial task, and Share/Sync's export/import methods were absent.
Share/Sync now persists through `updateSettings({ shareSync })` instead of
mutating settings and calling `saveSettings()`. A boundary test bans
`../main` imports from `src/modals/`.

---

## 2026-10-24 — AR-8 closed: no component imports the plugin

Steps 2 and 3 followed `GraphHost`. `BoardHost` (extends it) covers the board's
settings, stores, narrow `taskStore` / `archiveService` slices, and the four
actions that used to need `app` or the whole plugin — `confirm`,
`openGraphFullscreen`, `editSmartList`, `promoteCapturedTask` — now host methods.
`DetailHost` does the same for the detail pane (`renderMarkdown`,
`openFocusUntil`, Pomodoro/archive slices) and absorbed its separate `store`
prop. Settings writes all go through `plugin.updateSettings(patch)`.

**Typing the rig mock was the payoff.** Each host check surfaced drift the
`as never` casts had hidden: `graphHiddenProjects` and `settingsRevision` were
missing (the board carried a `?? writable(0)` to cope), and `getByPath`,
`archiveTask`, `setStatus`, `openDetail` and `openFile` returned the wrong
types. All fixed; the component mounts in `test-rig/main.ts` have no casts.

Thin-shell clean-up rode along: the detail pane's Pomodoro session logic is
`taskDetailPomodoro.ts` (tested), and `taskDetailOptions` / `taskDetailFieldProps`
take the schema's `TaskSettings` instead of all of `TTasksSettings`. With no
shell left importing the plugin, the boundary test is now a flat rule. Left for
AR-9: three modals still take the whole plugin.

## 2026-10-24 — AR-8 opens: shells talk to a host interface

Asked whether three plugin-facing shells was right, the answer was yes — a thin
container layer at the edge is the standard split — with two gaps: the shells
took the whole `TTasksPlugin` (so the rig mounts them `as never` and mock drift
only shows in `rig:smoke`), and `TaskBoard` / `TaskDetail` hold logic beyond
wiring. AR-8 gives each shell a narrow host interface (`src/components/hosts.ts`)
that the plugin `implements` and the rig mock is asserted against at compile
time, and routes settings writes through one `plugin.updateSettings(patch)`.

Step 1, `TaskGraph` → `GraphHost` (settings it reads, `updateSettings`, hover
preview, `openCreateTask`), proved the point: the rig mock was missing
`graphHiddenProjects`, and deleting a member from the mock now fails `tsc`
naming it. `TaskGraph` no longer imports the plugin, so it left the shell list.

## 2026-10-24 — AR-1 closed: three shells, everything else on callbacks

`TaskDetailRelationships` (hover preview → `onHoverPreview`) and `TaskKanban`
(store lookups and status moves → `getTaskByPath` / `onSetStatus`; the collapsed
columns setting → `collapsedColumnIds` / `onCollapsedColumnsChange`) finished the
migration, each with render tests. Seven components moved in all.

**Decision: the three left are shells, not debt.** `TaskBoard` and `TaskDetail`
are mounted directly by an `ItemView`; `TaskGraph` was made the graph's shell on
purpose in AR-2. Each exists to turn plugin state into props and callbacks for
the plugin-free components below it, so splitting them further would only move
the same plugin reads into a new wrapper. The boundary test now names them as
the only components allowed to import the plugin or store. Overturnable — if a
shell grows logic worth testing, extract that logic, not the plugin access.

## 2026-10-23 — AR-1 continues; component tests could never see onMount

`TaskDetailNotes` and `TaskArchiveView` dropped their plugin/store props for
callbacks, leaving five legacy components. Writing their first render tests
surfaced a test-infra gap: vitest resolved Svelte's **server** build, where
`onMount` is a no-op, so no component test had ever exercised mount-time logic.
`vitest.config.mts` now sets `resolve.conditions: ['browser']`; the full suite
stayed green, so nothing was quietly depending on the old behaviour.

The rig's Archive scene had also never rendered — its mock `archiveService`
lacked `loadArchivedTasks`, and the view's `load()` had no `finally`, so the
throw left it on "Loading…" forever. The same throw in Obsidian would have done
the same; both are fixed, and the rig now carries three archived summaries.

## 2026-10-23 — AR-4: checklist sync leaves TaskWriter; Pomodoro gets a ribbon icon

**AR-4.** The parent-checklist ↔ child-status sync was four private methods in
`TaskWriter` with no direct tests. It now splits along the usual line: the
decisions (which links a body holds, what each child must do, how a parent line
is rewritten, what a materialised child inherits) are pure functions in
`store/checklistSync.ts`, boundary-listed and unit-tested; `ChecklistSyncService`
does only the vault reads/writes and takes a deps object, not the plugin.
`TaskStore` reaches it as `writer.checklistSync`, replacing the
`syncParentChecklistFromChildPublic` shim. Behaviour is unchanged.

**#15 Pomodoro discoverability.** The rail button, palette commands and the
one-shot pane on first enable already existed; the ribbon was the missing entry
point. A `timer` ribbon icon now opens the pane — users who don't want it hide it
from Obsidian's own ribbon menu, so no setting was added.

Also: the rail shows `v<version>` under Settings, with a `BETA` tag while the
major version is 0.

## 2026-10-23 — AR-6: a field's codec kind must fit its type

`TASK_PERSISTENCE` forced every `Task` key to be described but not *correctly*:
`labels: editable('ttask_labels', 'number')` compiled. Now `KindValue` maps each
`FieldKind` to the value it decodes to, and the table is a mapped
`PersistenceTable` where field `F` only accepts kinds whose value is assignable
to `Task[F]` (`derived` is `never`, so it fits anything). The codec's `decode`
switch became `DECODERS`, typed `{ [K]: (raw, ctx) => KindValue[K] }`, so the
decoders are checked against the same map. The `StoredTaskFields` cast in
`readStoredFields` stays — TS can't follow a loop over a heterogeneous table —
but it is now justified by those two checks rather than trusted. The check is
assignability, so it can't tell `title` from `text` on a `string` field; it
catches wrong-shape kinds, which is the bug class that reached runtime.

## 2026-10-23 — Form controls get accessible names; rig:smoke enforces it

The 2026-09-06 audit said no detail-pane control had a programmatic label. A rig
audit (Chromium's accessibility tree) showed otherwise: the `.tt-fields` grid's
sibling `<label for>` already resolved. The real gaps were narrower and partly
worse:

- **Detail pane:** the Project picker and "Add a dependency" picker
  (`WikiLinkField`, whose label is a `<span>`) had no name; "Repeat Type"'s
  `<SelectField name="repeat">` reused the Repeats menu's `id`, so both labels
  pointed at the Repeats menu; Status/Priority chip rows had no group name.
- **Create modal:** `field()` builds a `<label>` before its control exists, so
  most labels pointed at nothing.

Fixes: `FieldDefinition` gained `ariaLabel` (used when the host blanks `label`
to draw its own heading — `deriveInlineFieldProps` now carries the label there)
and `id` (DOM id override). Chip rows are `role="group"` with `aria-pressed`
chips. The modal links each field's label to its first control after building
(`linkFieldLabels`), or names a chip row as a group. The PROJECT.md "fix is a
deletion" plan was dropped: the grid layout depends on the sibling labels.

`rig:smoke` now asserts, for the detail and modal scenes, that every visible
control has an accessible name and no id repeats — mutation-checked by removing
one `ariaLabel`.

## 2026-10-23 — Renames refresh inbound link aliases

Links are stored `[[path|Name]]`, so renaming a task left every inbound
relationship showing the old title in native Obsidian views (TTasks' own UI
resolves through `resolveTaskRef` and never noticed). `TaskStore.update` now
compares the name before and after the write and, only if the rename landed,
calls `TaskRelationships.rewriteRelationshipAliases`, which re-aliases
`parent_task`, `depends_on` and `repeat_of` in every task note. One hook covers
the detail pane and Share/Sync import, which both write through
`TaskStore.update`. `blocked_reason` is deliberately skipped: links there are
the user's prose. The link-matching regex is now shared with the path-rename
rewriter (`linkPattern`).

## 2026-10-23 — DT-6: one ISO-date check, and a clock-read ratchet

- **`isIsoDateString(value: unknown): value is string`** in `dateUtils.ts` is now
  the only home of `/^\d{4}-\d{2}-\d{2}$/`. It replaced 11 inline copies (codec,
  repeat normalize/builder, protocol, holidays, settings, graph dates, both
  forms, the save controller). Shape-only on purpose — `parseIsoDate` stays the
  calendar-validity check — so behaviour is unchanged at every site.
- **`formatHumanDate`** moved from `components/taskDateMeta.ts` to `dateUtils`,
  next to `MONTH_ABBR`; components import it from there.
- **Two boundary tests:** the regex may not appear outside `dateUtils`; and bare
  `new Date()` is pinned per file (14 sites in 9 files — reminder poll, today
  store, export/archive timestamps, focus-until parsing). The audit's "38" had
  already shrunk via DT-1. A new clock read fails the test until it's injected
  or deliberately listed; `dateUtils` itself is exempt as the boundary.

## 2026-10-22 — TD-6: svelte-check joins the gate

`tsc --noEmit` never type-checks `.svelte` files, and nothing else did, so
component scripts had drifted. First run: 13 errors, all fixed:

- **Real typing holes:** TaskKanban's `store` was `any`, because a default
  import of `TaskStore` resolved to nothing. TaskRow read `fromPreviousDay`
  through a type guard that doesn't carry across `$:` statements; it now holds
  the narrowed value. TaskRail compared a possibly-undefined `$inboxCount`.
- **Drift:** TaskBoard's logbook-mode map and the readonly `statusPolicy.all`
  passed into `string[]` props (TaskList/TaskKanban now take `readonly string[]`).
- **`main.ts`:** Obsidian 1.13's typings added `settings?: unknown` to `Plugin`,
  so the subclass uses `declare settings` (no emitted field, so no runtime change).
- **Mocks:** the rig's TaskRail was missing the required `onOpenPomodoro`, exactly
  the drift "Keeping the rig honest" warns about. The type-check now catches it.
  Two component tests got the rig's `as never` cast and a typed `readable`.

`lint` now runs `svelte-check --threshold error` after ESLint (about 20 s). A
probe file with a deliberate type error fails it. Four warnings remain (all
`-webkit-line-clamp` without the standard property) and are left as is.

---

## 2026-10-22 — AR-2: TaskGraph decomposed

`TaskGraph.svelte` was 2,751 lines: 950 of script, 480 of markup and 1,325 of
CSS, serving two modes that share almost nothing. It's now a 185-line shell.

```mermaid
flowchart TD
  TG["TaskGraph.svelte — shell, the only plugin reader"] --> DG[graph/DependencyGraph]
  TG --> TO[graph/TimelineOverview]
  DG --> PF[GraphProjectFilter]
  DG --> LH[DependencyLaneHeaders]
  DG --> NC[GraphNodeCard]
  DG -.-> PZ[panZoomGestures.ts]
  TO --> TT[TimelineTrack ×2]
```

- **Coupling rule honoured below the shell.** The six `graph/` components take
  props and callbacks: settings values in, `onHiddenProjectsChange` /
  `onCreateDependent` / `onHoverPreview` out. A boundary test fails if one
  imports `main` or `TaskStore`. The shell still takes `plugin` (TaskBoard and
  GraphExpandModal are unchanged), so AR-1's count of ten stands, but this one is thin now.
- **Logic moved out to tested modules:** `computeTrace` (`graphTrace.ts`),
  `computeEdgeAttachments` / `layoutEdgePath` (now grouped by endpoint rather
  than O(nodes × edges), and checked against the old scan as an oracle),
  `nodeSubtitle` / `isReadyNode` / `summarizeByStatus`, `graphLayoutKey`, and
  the pan/pinch state machine (`panZoomGestures.ts`), which now has a test for
  the double-tap-to-open regression.
- **The Defined and Underdefined tracks were copy-pasted markup**; they're one
  `TimelineTrack`.
- **CSS moved verbatim** with its markup. Toolbar pills are shared by both
  modes, so they went to `src/styles.css` under `.tt-graph-toolbar …`. A
  compound selector is needed because a bare `.tt-graph-pill` loses to
  Obsidian's `button:not(.clickable-icon)`. The node-dimming rules keyed on the
  stage's state use `:global(.tt-graph-stage.…)` from `GraphNodeCard`. Two dead
  rules (`.tt-lane-title`, `.tt-lane-count`) were dropped.
- **Verified:** `check:all` green, svelte-check clean for every new file, and
  rig screenshots before/after are pixel-identical (graph, pinned chain,
  project filter, timeline ungrouped and grouped, phone). The timeline's
  1–5 px differences match the run-to-run noise of HEAD itself.
- **One small behaviour change:** each mode is now its own component. Switching
  between the Dependencies and Timeline views resets the graph's zoom and its
  Ready/Independent toggles; the scroll position already reset. Persisted
  choices (hidden projects, timeline grouping, show-completed) are unaffected.

---

## 2026-10-22 — PB-4: component CSS ships in styles.css

Svelte compiled each component's scoped `<style>` into a runtime-injected
`<style>` tag. That broke the "all CSS in `styles.css`" rule: theme snippets
couldn't override component CSS reliably (it landed in `<head>` after them,
whenever a view first mounted), and views could flash unstyled on open.

```mermaid
flowchart LR
  S[src/styles.css<br/>hand-written] --> C[esbuild onEnd]
  V[component style blocks] -->|css: external| M[main.css, temp] --> C
  C --> O[styles.css<br/>shipped, gitignored]
```

- **The hand-written sheet moved to `src/styles.css`.** Root `styles.css` is a
  build output, like `main.js`. The release workflow already runs `check`
  (which builds) before it uploads, so nothing there changed.
- **Cascade order kept:** component CSS goes after the hand-written rules,
  where the injected tags used to sit.
- esbuild's per-block comments carried the build machine's absolute path; the
  build rewrites them to `/* TaskRow.svelte */` so output is deterministic.
- styles.css grows from 61 KB to 146 KB; main.js loses the same CSS as strings.
- **Verified:** `check:all` green, no `<style>` injection left in main.js, all 22
  styled components present. **Reasoned, not observed:** inside real Obsidian.
  The rig compiles Svelte through Vite, so it can't exercise the shipped file.
  On-device check: views look identical, and nothing is unstyled on first open.

---

## 2026-10-22 — AR-3 slice 3: Share/Sync and form controls get keyed tables

AR-3 closes. Every `Task` field is now described in three `Record<keyof Task, …>`
tables, so a new field is a compile error until each surface decides it:

```mermaid
flowchart LR
  T[Task] --> P[TASK_PERSISTENCE<br/>frontmatter]
  T --> J[TASK_JSON_CONTRACT<br/>Share/Sync]
  T --> U[TASK_FIELD_UI<br/>form controls]
  J --> W[IMPORT_UPDATABLE_FIELDS<br/>+ AI meta list]
  U --> D[TASK_FIELD_DEFINITIONS]
```

- **`src/integration/taskJsonContract.ts`** (pure): per field, its contract
  key(s) (`repeat` → `recurrence` + `recurrence_type`, `parent_task` →
  `parent`), the export modes that carry it, and what import does with it
  (`set` / `match` / `link` / `body` / `create` / ignored). The import
  whitelist and its `ImportUpdatableField` type, and the AI meta's
  `updatableFields`, are derived from it — previously two hand-kept lists.
- **Guarded rather than generated:** `exportOne` and the parser stay
  hand-written (each mode shapes values differently), but tests assert each
  export mode emits exactly the table's keys and the parser reads every
  imported key. Verified the guard fails when the table and exporter disagree.
- **`TASK_FIELD_UI`** in `taskFields.ts`: the same definitions keyed by field,
  with `null` for fields that have no form control. `TASK_FIELD_DEFINITIONS` is
  derived from it in the same order (test-pinned).
- **No behaviour change.** The table makes one existing gap visible: `repeat_of`
  isn't in the 'full' export. Left out on purpose — it's a vault path into the
  series, and import ignores it.

---

## 2026-10-22 — Pomodoro timer audit: worker tick, stale-state fixes, close prompt

Follow-up audit of the whole Pomodoro path (Taylor asked whether anything less
freeze-prone was available).

- **Stale state bugs.** Pause / Stop / Skip read the store's `remainingSec`,
  which in a background window can be a minute old. Pause froze the stale
  value (handing time back); Stop under-logged partial minutes; Skip past an
  unnoticed phase end skipped the *next* phase. All three now catch up to the
  wall clock first, and finish a phase that already ran out.
- **Worker heartbeat** (`workerTicker.ts`, desktop). The 1 s tick comes from a
  blob-URL Web Worker instead of a main-thread `setInterval`. Chromium's
  intensive throttling targets main-thread timers that keep rescheduling
  themselves; worker timers are the standard way around it. Falls back to
  `setInterval` on CSP/`onerror`. `PomodoroService` takes an injectable
  `startTicker`, so tests keep fake timers.
- **Throttling off while running** (`backgroundThrottling.ts`): best-effort
  `webContents.setBackgroundThrottling(false)` via `electron.remote` /
  `@electron/remote`, restored when the session ends. Undocumented in
  Obsidian; a miss is a silent no-op.
- **Catch up on return**: `visibilitychange` / window `focus` tick immediately.
- **Audible fallback**: the OS notification is no longer always `silent` — it
  plays the OS sound when our chime can't be confirmed (`hasPlayed`).
- **Close prompt** (new setting, default on, desktop): closing Obsidian
  mid-session cancels `beforeunload` and asks Keep running / Discard and close
  / Stop, log and close, like an unsaved document. Electron cancels silently on
  a prevented unload, hence our own modal + `window.close()` after the answer.
  Reload also triggers it, and the re-issued close quits rather than reloads,
  which is accepted as a rare edge. With the prompt off, the workspace `quit`
  event logs partial focus best-effort. Persisting the session across restarts
  was deliberately not built (Taylor: the prompt covers "forgot it was
  running").
- All reasoned, not observed: the worker's exemption, the `remote` route and
  the `beforeunload` behaviour need the on-device pass.

---

## 2026-10-22 — Pomodoro chime survives a backgrounded window

- **Symptom (Taylor, Windows desktop):** with Obsidian in the background the
  phase-end chime didn't sound; the timer just rolled into the next phase.
- **Cause:** the chime was played from the `setInterval` tick. The 2026-07-21
  wall-clock anchor fixed the *countdown*, but the tick itself still fires late
  when hidden (Chromium aligns hidden timers to ~once a minute), and a fresh
  `AudioContext` created at that moment, from a hidden window with no user
  gesture, can start `suspended` and play nothing.
- **Fix:** `PhaseCueAudio` (`pomodoroAlert.ts`) keeps one `AudioContext`,
  opened inside the Start/Resume click, and queues the chime **on the audio
  clock** for the phase end the moment a phase is anchored. The audio thread
  isn't throttled. `main.ts` syncs it from the session store (cancel on pause,
  release on stop); the late tick checks `hasPlayed(phaseCueKey(...))` and only
  plays the old one-shot chime as a fallback, so it never doubles.
- **Also:** an auto-started phase now anchors at the previous phase's real end
  (`continuationAnchor`), not the late tick, so a 50 s-late tick no longer
  stretches the break by 50 s. If the machine slept through the next phase too,
  it still re-anchors at wake rather than fast-forwarding.
- **Still tick-bound:** the Notice and OS notification fire on the tick, so in
  the background they can lag up to ~1 min. Reasoned, not observed — sessions
  are headless.

---

## 2026-10-13 — RP-3, PB-2 and the repeat builder (→ 0.2.1)

- **RP-3:** spawned instances carry `ttask_repeat_of` (link to the instance they
  came from). The duplicate-spawn guard matches it, so a rename no longer
  defeats it; instances spawned earlier fall back to name + series. The rename
  rewriter keeps the link current and delete clears it. No migration — the key
  only appears on new spawns. Gotcha found on the way: `ttask_repeat_of` shares
  the `ttask_repeat_` prefix with the rule group but isn't part of it; the codec
  clears the group by its exact key list, never by prefix.
- **PB-2:** `DeviceStore` (pure port) over Obsidian's vault-scoped
  `loadLocalStorage` / `saveLocalStorage` for fired reminders, snoozes and the
  quick-create prefs — replacing hand-built `…-<vault name>` keys and two keys
  that leaked across vaults. `migrateLegacyDeviceStorage` copies old raw entries
  into empty slots once and removes them. That API arrived in Obsidian 1.8.7, so
  `minAppVersion` went 1.7.2 → 1.8.7 (single user, on 1.13 — no fallback shim).
  A boundary test now fails on raw `localStorage` anywhere but the hand-off.
- **RP-2 builder:** `src/repeat/builder.ts` maps a flat form state to a rule and
  validates through `normalizeRepeat`, so it can't save what the reader rejects;
  `RepeatBuilder.svelte` is plugin-free (callbacks only) with a component test.
  Inline in the pane via "Custom…" / Edit. Rig caught two things: the theme's
  fixed select height clipped the builder's selects (fixed with the
  `SelectField` treatment + `height: auto`, the CLAUDE.md theme trap), and Repeat
  Type duplicated the builder's "Counts from" (hidden while building).
- **Cleanup deferred:** the vault hadn't been migrated yet (checked read-only),
  so the script stays until it has.

## 2026-10-13 — The `ttask_*` cutover (MD-1, RP wiring, unmigrated-vault guard)

Three commits on top of MD-0/2/3, RP-core and the migration script. The plugin
now reads and writes only `ttask_*` keys; the vault is converted once by the
script, and the plugin never reads an old key.

- **MD-1:** `TASK_PERSISTENCE` / `EXTRA_FM_KEYS` name `ttask_*` keys. Test
  fixtures are written in field names and translated through
  `toStoredFrontmatter`, so they can't drift from the table again. The migration
  script's mapping is now asserted equal to `fmKey()` for every field.
- **Bug found and fixed on the way:** renaming a *label* in Settings read a
  non-existent `label` key, so label renames never reached the notes. Value
  renames now go through `fmKey` / `writeStoredField` (`remapLabels` handles the
  list, removal and de-duplication). The three dev-era migration commands were
  deleted.
- **RP wiring:** `Task.repeat: RepeatRule | null` replaced `recurrence`,
  `recurrence_type` and `recurrence_anchor_day`. The codec reads the
  `ttask_repeat_*` group via `normalizeRepeat` (a nonsensical hand-edit → null
  plus `repeat_warning`, shown in the pane) and writes it via
  `repeatToFrontmatter`. Completion uses `nextOccurrence` with a calendar built
  from the configured holidays; `count` decrements per spawn, `until`/`count` end
  the series; the dedupe guard compares the series ignoring `count`. The next
  instance keeps the same start→due lead time. Rescheduling a pinned
  monthly/yearly rule moves the pin (`repinToDueDate`, the old RP-1 rule).
  `store/recurrence.ts` deleted.
- **UI:** the pane keeps the familiar preset menu + Repeat Type, adds
  "Custom — <description>" for richer rules (never flattened), a warning chip, and
  a next-three-dates preview (rig-verified desktop + phone). The create modal
  builds a rule from the preset.
- **Share/Sync contract unchanged:** `repeatContract.ts` exports presets as the
  same `recurrence` / `recurrence_type` strings and a custom rule as its
  description; importing that text back is "unchanged", and import only ever
  sets a rule from a cadence it understands.
- **Tripwire:** `schemaGuard.ts` classifies notes; a folder with only old-format
  notes is *unmigrated* → persistent notice and every write refused (writer,
  convert-to-project, Settings renames). A few stray old notes in a migrated vault
  → a notice to re-run the script; they stay hidden.
- **End-to-end guarantee:** `migrationScript.test.ts` migrates a fully populated
  legacy note with the script and reads it back through the plugin's codec —
  every value, including the repeat rule, comes out intact.
- **Not done:** RP-3 (`ttask_repeat_of`), the repeat builder UI, PB-2. The
  user's own template and Bases file need updating by hand.

## 2026-10-11 — MD-4 (part 1): the vault migration script

- **`Scripts/migrate-prefixed-schema.mjs`** + pure `Scripts/lib/schemaMigration.mjs`.
  Dry run by default; `--apply` backs each changed note up, rewrites it, re-reads
  it and restores from the backup if the check fails. Idempotent. Renames to
  `ttask_*`, drops blank optional keys, drops `blocks`, converts recurrence to
  `ttask_repeat_*`, leaves foreign properties and `cssclasses` alone.
- **Preserves formatting** by editing the YAML *document* (the `yaml` package, now
  a dev dependency) rather than re-dumping: comments, quoting, key order, CRLF,
  nested `archive_history` and the body survive. Caught on the way: the library
  pads flow lists (`[ttask]` → `[ ttask ]`), fixed with `flowCollectionPadding`.
- **Kept honest against `src/`:** `migrationScript.test.ts` asserts the script's
  mapping equals `ttask_<field>` for exactly the stored fields in
  `TASK_PERSISTENCE`, that its "core" set equals the table's `always` fields, and
  that its recurrence conversion normalizes to the same rule the repeat engine's
  legacy bridge builds, across every rule × type × anchor × due date.
- **A real-vault survey** (read-only, via the Obsidian connection) shaped it:
  bare `key:` blanks, nested `archive_history`, a foreign `creation date`, mixed
  link styles, an orphan anchor, a nested archive tree — and no recurring tasks
  at all. Details in `SCHEMA_BREAK_PLAN.md`.
- **Not done:** running it on the real vault (needs the machine that has it) and
  all plugin-side cutover work.

## 2026-10-11 — RP-core: the repeat engine, proven but not yet wired

First half of the RP redesign; the rest rides the schema cutover.

- **`src/repeat/`** (pure, listed in the boundary test): `types` (the `RepeatRule`
  model), `normalize` (flat `ttask_repeat_*` keys ⇄ rule; inconsistent combos
  become a warning, never a guess), `describe` (display-only labels),
  `next` (`nextOccurrence(rule, anchor, after, calendar?)`), `dates`, and
  `legacy` (a temporary bridge from `recurrence` / `recurrence_type` /
  `recurrence_anchor_day`).
- **Implements the full spec, not just the legacy subset** — every N, weekday
  sets, month-day / last / nth, working-day targets, `roll`, `until`, `count`,
  completion basis — because the data model has to be able to express its final
  shape before the migration script is written. Settled edges are pinned in
  `next.test.ts`: last weekend = last weekend *day*; a nonexistent nth skips the
  month; yearly Feb 29 clamps per year and returns in leap years; week counting
  is Monday-based from the anchor's week.
- **Proven, not swapped.** `legacyEquivalence.test.ts` runs the old
  `recurrence.ts` and the new engine side by side over ~480 dates for every
  legacy rule, fixed (derived and pinned anchors) and from-completion. They
  agree everywhere except one documented case: a pinned anchor day *later* than
  the due date (a hand-edited date) — the old code skipped a whole interval, the
  new one returns the next occurrence on the pinned schedule.
- **Deliberately not wired.** The completion path, writer and UI still use
  `recurrence.ts`, so there is no user-visible change. Swapping them is part of
  the cutover (the fields themselves change then), when `recurrence.ts` and
  `legacy.ts` are deleted and `ttask_repeat_of` (RP-3) is added.

## 2026-10-11 — MD-3: `blocks` is derived, not stored

- `deriveBlocks` (pure, `src/store/deriveBlocks.ts`) computes the reverse index of
  `depends_on` over the held tasks. `TaskStore.tasks` is now a wrapper store
  whose `set` / `update` run every write through it, so *every* path (initial
  load, a rescan of one file, the optimistic patch after `update()`, delete,
  rename) yields consistent `blocks`. Tasks whose `blocks` is already right keep
  their object identity, so unrelated rows don't re-render.
- **Deleted:** `syncBlocks` (store, relationships, seeder), the `Sync blocks`
  command, `addToBlocks`, the `blocks` cleanup in `removeDependency`, and
  `blocks` in the rename/delete link rewriters. `TASK_PERSISTENCE.blocks` is now
  `derived` (no key); the reader ignores a stored `blocks:`.
- **Why it ships alone:** no vault conversion is needed. Old notes keep a stale
  `blocks:` that nothing reads, and the MD-4 script strips it. Half of the
  "renamed task leaves stale aliases" bug goes with it, and TTasks no longer
  rewrites *other* notes' frontmatter when you add a dependency.
- **Trade-off:** native Obsidian views / Bases no longer show `blocks`.
- Rig's vault loader derives it the same way.

## 2026-10-11 — MD-2: sparse writes

- **Rule:** `type`, `name`, `status`, `created`, `status_changed` (+ `cssclasses`)
  are always written. Every other field is written only when non-blank *for its
  kind* and its key is **deleted** when it becomes blank. Blank = what the
  reader's missing-key fallback already returns: null, `""`, `[]`, `false`, and
  priority `None`. Zero is a value (`estimated_days: 0` stays).
- **Where:** `onCreate` in `TASK_PERSISTENCE` now defaults to `when-set`
  (redefined from "only for a recurring task" to "only when non-blank");
  `isBlankStoredValue` is the one definition of blank; `writeStoredField` is the
  one update-time writer. `TaskWriter.update`, the relationship writers,
  `removeRelationshipReferences`, `syncBlocks` and `convertToProject` all use it.
  Unlike literals, that is not guarded by a test — new writers should copy the
  pattern (see CLAUDE.md).
- **Why it ships alone:** no vault conversion is needed — an absent key already
  reads as blank (`taskCodec.test.ts` pins it), so old full-key notes keep
  working until the MD-4 script strips them.
- **Trade-off:** the Properties panel only lists keys that exist, so setting an
  absent field by hand means adding the property. TTasks' own UI is unaffected.

## 2026-10-10 — MD-0: one door for frontmatter keys

First step of the approved schema-break plan (`SCHEMA_BREAK_PLAN.md`). No
behaviour change.

- `fmKey(field)` and `EXTRA_FM_KEYS` (`cssclasses`, `archive_history`) in
  `taskPersistence.ts`. Every literal key in `TaskWriter`, `TaskRelationships`,
  `ArchiveService` and `TaskStore` now goes through them — these had bypassed the
  AR-3 table, so flipping `fmKey` alone would have produced mixed-format vaults.
- `frontmatterKeyAccess.test.ts` fails on any `fm.<key>` / `fm['<key>']` in
  `src/store/` (verified to bite by injecting one). `TaskMigrations` is exempt —
  it names legacy keys on purpose and is deleted by MD-4.
- Plan decisions recorded; a read-only look at the real vault (~170 notes)
  surfaced the script's edge cases (foreign keys, mixed link styles, an orphaned
  `recurrence_anchor_day`, odd filenames, the archive folder).

## 2026-10-09 — DT-5: the agenda counts real weeks

- **Before:** This Week = `≤ today+7`, Next Week = `≤ today+14`. By Friday the
  bucket was almost entirely *next* week and refilled from the future as the week
  drained, so "what's left this week?" had no answer.
- **Now:** This Week runs through the end of the calendar week containing today,
  Next Week is the following one. Tomorrow keeps its own bucket, so when tomorrow
  is already next week, This Week is simply empty (buckets only render when
  non-empty). New `weekStartsOn` setting (`sunday` default | `monday`), in the
  Working calendar section; the board feeds it to the query as a store so a
  change re-buckets live. `dateUtils` gains `weekdayOfLocal` / `endOfWeekLocal`.
- **Rolling stays first-class** as the `within_days` operator (already in the
  query editor), so no second mechanism was built.
- **Logbook:** its look-back bucket was also called `this-week`, opposite
  direction. Kept rolling (a look-back window should be), key renamed
  `last-7-days`. Nothing renders that key as a label today (the archive view
  regroups by month), so no UI string changed.
- **Default follows the system locale.** The setting is `system` (default) |
  `sunday` | `monday`; `system` resolves through `Intl` week info
  (`systemWeekStart`), falling back to Sunday for Saturday-first locales or
  runtimes without week info (only Sun/Mon are supported week starts). The
  dropdown labels the current resolution, e.g. "System default (Monday)".

## 2026-10-09 — DT-2: `due_time` becomes real (reminders only)

`due_time` was stored, sortable and offered in the query editor but unsettable
and consumed by nothing. Now:

- **Settable** — new `time` field type + `TimeField.svelte`; a `due_time` entry in
  `TASK_FIELD_DEFINITIONS` (visible only when a due date is set) rendered in the
  detail pane and the create modal. Clearing the due date clears the time.
- **Consumed** — `due-time-passed` reminder rule: due today + `due_time` ≤ now +
  not complete. It fires *alongside* `due-today` (which still fires on the first
  poll), once per day via the existing fired-storage key. Gated by the existing
  "due today" setting rather than a new toggle. `evaluateReminders` takes
  `nowTime` (from the new `dateUtils.localTimeString`) so the rules stay pure.
- **Deliberate asymmetry** — overdue styling stays date-based. A 09:00 task is
  not overdue-red at 09:01; the reminder fires, the styling doesn't change.
- **Caught by lint** — the service's count chain had an `else` that would have
  tallied the new rule as "stale"; now has its own "due now" summary part.

## 2026-10-09 — Pre-0.1.16 audit

Reviewed everything since 0.1.15 (DT-1 `today` injection, Pomodoro volume and
per-phase sounds, AR-3 slices 1–2, rig favicon/console tweaks) plus a
codebase-wide sweep. `check:all` green: lint, tsc, 1898/1898 tests, 11/11 rig
scenes. Nothing blocking. Logged AR-6 (codec `kind` not type-tied), AR-7 (sound
catalogue vs. playback), and comment nits under AR-5. Taylor's call on the
duplicate Pomodoro mute controls: **drop the "Sound when a phase ends" toggle** —
volume 0 is the off switch. A persisted `alertSound: false` (≤0.1.15, which had
no volume key) normalizes to volume 0, and the key falls away on the next save. The remaining `localDateString()` reads in
`TaskBoard`/`TaskDetail` are click-time stamps, not render-time — correct as is.

## 2026-10-09 — AR-3 slice 2: the codec reads and writes from the table

- **`src/schema/taskCodec.ts`** (pure): `readStoredFields(fm, ctx)` and
  `serializeNewTaskFrontmatter(task, resolveName)` both walk `TASK_PERSISTENCE`.
  `TaskStore.fileToTask` and `buildTaskFrontmatter` are now thin callers.
- **Named `kind`s, not type inference:** the existing coercions differ on purpose
  (`source`/`blocked_reason` aren't list-unwrapped on read, `area`/`recurrence` are;
  `due_time` is single-quoted, `recurrence` double-quoted). Each distinct behaviour
  got a kind so the refactor preserves them rather than normalising them.
- **Verified byte-identical** against the previous builder across six varied tasks
  (quotes/backslashes, links with and without a resolvable name, lists, recurrence
  with and without an anchor) before the old code was deleted; permanent tests now
  cover the write→read round-trip, key order, and the `blank`/`created` seeds.
- **Seeds:** a new note's `blocks` is blank, `completed` is null, and
  `status_changed` takes `created` — previously three special cases inline, now
  `seed` on the descriptor.
- **Small intentional difference:** a `null` `created` now writes `null` rather than
  the string `'null'`. Unreachable in practice (creation always stamps it).
- The rig's `list` scene logged one non-fatal console error that predated this
  work: a 404 for the favicon on first page load. Fixed with an inline
  `data:` icon in `test-rig/index.html`; `rig:smoke` now prints console-error text
  instead of only counting it.

---

## 2026-10-09 — AR-3 slice 1: a typed persistence table

- **`TASK_PERSISTENCE: Record<keyof Task, …>`** in `src/schema/taskPersistence.ts`
  says, per field, its frontmatter key, whether `update()` writes it, and whether
  creation emits it. The `Record` type is the lockstep mechanism: adding a `Task`
  field is a compile error until it is described.
- `TaskWriter.update`'s hand-kept `writtenFields` array is now
  `UPDATABLE_TASK_FIELDS`, derived from the table.
- **Guarded rather than generated, for now:** the creation YAML builder and
  `fileToTask` are still hand-written (their quoting/coercion differs per field),
  but tests assert they agree with the table — builder emits exactly the table's
  keys, reader returns a key for every stored field, and `TASK_FIELD_DEFINITIONS`
  names only stored fields. Generating them is the next slice; doing it in the
  same commit as introducing the table would have mixed a mechanical refactor with
  a behaviour-sensitive one.
- No behaviour change; `due_time` still has no UI definition (that is DT-2).

---

## 2026-10-09 — DT-1: queries stop going stale at midnight

A board left open overnight showed yesterday's Overdue/Today buckets while row
badges (subscribed to the `today` store) had already moved on.

- **`applyQuery` / `applyFilter` / `applyGroup` take a `QueryContext { today }`**
  (last optional param, after `schedule`). The engine no longer reads the clock
  internally; the wall clock is consulted only in `defaultContext()` at the entry
  point, so existing callers and tests are unchanged.
- **`createTaskQuery` derives from `[tasks, query, schedule, today]`**, defaulting
  `today` to the shared midnight store. Date-relative filters (`today`, `+7d`,
  `within_days`) and agenda/logbook buckets now re-run at rollover.
- **Tests inject the date** instead of faking timers: one existing test relied on
  `vi.setSystemTime` and broke because the singleton store captured the real date
  at import — exactly the nondeterminism TD-5 described.
- **Swept the stale-at-mount surfaces:** the graph's today marker / range padding
  (`buildHybridTimeline` gained `options.today`; `TaskGraph` derives it from
  `$today`), `TaskDetail`'s projected-schedule label, and the status bar
  (subscribes to the store, so Overdue/Due-today counts refresh at midnight).
- **Left alone on purpose:** `localDateString()` calls inside click/save handlers
  (`TaskBoard.batchComplete`, `TaskDetail.markComplete`, `TaskWriter`, quick
  actions) — they run at action time, so they are correct by construction.
- Unobserved: midnight rollover itself is unit-tested via an injected store, not
  watched on a live board.

---

## 2026-10-08 — Pomodoro: log location, alerts, pane restyle

Taylor's report: the pane looked bad, the log wasn't where expected, and there
were no notifications or indicators.

- **Log stays CSV** (Taylor's call: Markdown is a poor data file; CSV is open).
  It moved from the vault root to the **tasks folder** (or a `logFolder`
  override), and a `logSplit` setting (none / year / month) changes only the
  file name, so size is the user's choice. `logPath` is retired; an existing
  `ttasks-pomodoro-log.csv` at the root is left where it is. Columns are
  unchanged, but `ended_at` is now **local time with an offset** instead of UTC
  `toISOString()`, so the date part is the user's day.
- **Alerts:** the service gained an optional `alert` dep. Each phase boundary
  makes one combined call ("Focus complete — logged 25m to X. Short break
  started.") instead of two toasts. Taylor: "we need some sort of notification"
  — so it is deliberately unmissable. Main turns it into a Notice that stays
  until clicked (replacing the previous phase's, so they don't stack), an
  optional synthesized chime, a vibration on Android, and on desktop an OS
  `Notification` **every time**, not only when the window is unfocused. The
  chime and the OS notification are on by default; Electron's Notification API
  doesn't prompt for permission. iOS gets the Notice and chime only. Obsidian
  mobile exposes no local-notification API. A **"Send test"** button in
  settings reports what happened. Taylor was on 0.1.13, which had no OS
  notifications at all, and Windows can drop one silently (Focus Assist,
  per-app setting), so a failure has to be visible to be diagnosed.
- **Alert sound (follow-up):** Taylor found the chime too quiet and wanted
  different sounds for work vs rest. Added `alertVolume` (0-100, default 80, was
  a fixed 0.25 gain), plus `focusEndSound` / `breakEndSound` picking from five
  synthesized presets (chime, bell, marimba, beep, alarm). The service's `alert`
  dep now also receives the phase that *ended* so main can choose the sound.
  Defaults: chime when focus ends, marimba when a break ends. Each picker has a
  preview button. `playChime` is replaced by `playAlertSound`.
- **Status bar:** `.ttasks-pomo-statusbar`'s `display` beat the shared hide
  class through source order, so idle showed a bare timer icon.
- **Theme trap, plugin-wide:** app.css's `button:not(.clickable-icon)` (0,1,1)
  outranked `.tt-btn-primary`, so every primary button rendered unfilled with an
  `--input-shadow` ring. Fixed with compound `button.tt-btn*` rules.
- **Pane:** one fixed 184px dial for idle and running (the digits had
  overflowed the 140px idle ring), with the phase label inside it. The idle ring
  is track-only rather than a full accent circle. The gear and the clear-task
  button use native `.clickable-icon`, the redundant "No focus session running."
  is gone, and `.tt-pomodoro-view` is a token root.

## 2026-10-08 — Planning-docs audit

A read-through of every planning doc against the code. No product change.

- **`PROJECT.md` reordered around a single critical path** (DT-1 → AR-3 → DT-2 →
  DT-5 → MD-1/2/3 + RP → MD-4/5), with the on-device checks that had been
  scattered across four sections folded into one verification queue. Landed work
  was cut down to one-liners; the narratives it carried moved here.
- **Stale facts corrected:** the #8 cascade badge (Slice 2) had shipped on rows
  and kanban cards since 2026-07-31 but was still listed open; `TaskGraph.svelte`
  is ~2,750 lines, not ~2,125; the rig smoke covers 11 scenes, not 9; the
  `run-ttasks` skill still described a symlinked vault and 1,261 tests;
  `API_DESIGN.md` cited `TaskStore.ts` line numbers that had drifted and
  proposed a `search` protocol action that already exists.
- **Item (14), dependency-picker sorting, was a real bug** — see above: the
  same-project comparison failed across `.md`/extensionless path forms, so the
  create modal never grouped same-project tasks first. Fixed in
  `utils/dependencySort.ts`. Also dropped the unreferenced `Scripts/graph-c2/`
  C2-workshop screenshots (the analysis lives in this file).
- **Ordering calls changed:** AR-3 now precedes DT-2 (a new field should land in
  the descriptor table once, not be added and then migrated); N7 (Bases) and N3
  (public API) now wait on MD-1, because the `ttask_*` prefix renames every
  property they would otherwise have to be rewritten for; AR-1 demoted 🔴 → 🟡
  (the summary never counted it as a release gate).

## 2026-09-09 — Agenda/Kanban start honoring the inferred date (DT-7)

Taylor's ask: "for our tasks we have inferred dates... views should use the
computed value" — except the Detail pane, which edits the raw field and always
will. Audit found the inferred-date badge (`resolveInferredDueDate`, shown on
List/Graph rows when a task has no explicit `due_date` but a dependency-chain-
resolved finish) was purely cosmetic: `src/query/engine.ts` classified and
sorted Agenda buckets off raw `task.due_date` only, so a task with an inferred
finish sat in "No Date" and sorted last — visibly contradicting the badge on
its own row. Kanban didn't even have the badge; `TaskBoard.svelte` never passed
`schedule` to `TaskKanban`, so an inferred-only task showed no date badge on
its card at all.

Fix threads an optional `schedule` map through `applyQuery` → `applyGroup` /
`applyFieldGroup` / `applySort` / `applyFilter`, all funneling `due_date`
through one `effectiveDueDate()`: explicit value wins, otherwise the resolved
end from `store/taskSchedule.ts`. `useTaskQuery`/`createTaskQuery` take the
schedule as a store (not a plain value) so the derived query recomputes when
it changes; `TaskBoard` feeds its existing `schedule` reactive value in via a
one-line `scheduleStore`, and now also passes `schedule` to `TaskKanban`,
which gets the same inferred-badge fallback List/Agenda/Graph already had.

Separately flagged in the same conversation: Agenda and the "Active" list view
render from genuinely different code paths (List rebuilds tree/status sections
itself; Agenda just renders the query engine's date buckets flat) — but the
actual bug behind the visible "rows reflow differently" symptom was narrower:
`TaskAgenda` never received the `selectable` checkbox / batch-select props
`TaskList` always has, so toggling selection mode added/removed a checkbox
column in List but never in Agenda. Both views now share
`selectable`/`selectedPaths`/`onSelect` and a single `BatchActionBar` mount in
`TaskBoard.svelte`.

Shipped as `0.1.13`.

## 2026-09-06 — Hover scaled every button; field CSS was seven copies (0.1.12)

**Hover flickered scrollbars all over the UI.** The 2026-08-24 share-modal fix
(below) had treated one symptom of a general problem. Underwater ships
`body:not(.no-button) button { transition: all .5s ease-out; &:hover { transform:
scale(1.04) } }`, and a transformed child counts toward its scroll container's
overflow area — so every hovered row, card, chip and graph node (all bare
`<button>`s) nudged scrollWidth / scrollHeight and flickered a scrollbar. Fixed
once at the plugin roots in `styles.css` with `transform: none !important`. The
`!important` is load-bearing: the theme selector is (0,2,2) because `:not()`
takes its argument's specificity, which outranks `.tt-board button:hover` at
(0,2,1). The local `.tt-overview-bar:hover { transform: none }` still works
(Svelte's scope hash lifts it to (0,3,1)) and is left as in-place documentation.

Rig-verified A/B, deleting the opt-out rule at runtime to reproduce the pre-fix
build: a hovered `.tt-task-btn` went `none` → `matrix(1.04, …)` and **622 →
646.88px** wide; a `.tt-graph-node` went 196×96 → 203.84×99.84. With the rule
active neither moves. The scrollbar consequence reproduced too — pre-fix,
hovering a rail button tipped `.tt-rail-views` from 0 to **1px** of vertical
overflow; post-fix no scroll container gains overflow across all 75 buttons in
the scene. `.tt-kanban-card` was never affected: it is a `<div role="button">`,
so the theme's `button` element selector misses it. That is luck, not design — if
it ever becomes a real `<button>` it inherits the bug, and the opt-out.

**Field-component CSS was seven verbatim copies.** `.tt-field`,
`.tt-field-required`, `.tt-field-error-msg` and the label rule were
byte-identical in all seven `src/components/fields/*`, and the label copy was
byte-identical to `.tt-label` in `styles.css`. The input control surface was six
near-copies under three class names with identical `:focus`/`:disabled`/
`.tt-field-error` triples. Moved to `styles.css`; only per-variant deltas
(padding, background, font, cursor, `flex`) stay scoped. **−211 lines**, and
`TextField.svelte` lost its `<style>` block entirely. The three remaining
`<div class="tt-divider">` became `<hr>`.

## 2026-08-31 — Four papercuts: subprojects, Future, filters, the gantt

Taylor reported four things in one message. Each turned out to be a different
kind of problem, which is worth recording because the shapes recur.

### One was already built, just not reachable

"Projects can be subprojects but there's no exposed UI." True — and the data
model, the store, and `flattenWithDepth`'s recursive nesting all supported it
already. The create modal never gated the parent field either. The single line
standing in the way was `{#if task.type === 'task'}` around the detail pane's
Project field, so a project could be given a parent at birth and never after.

What the fix did need was `collectDescendantPaths`: with projects nestable, the
picker could otherwise offer an option that closes a loop. `flattenWithDepth`
survives a cycle — it has a visited guard — but it survives by dropping the pair
to depth 0, so the structure the user asked for silently isn't the one that
renders. Making the choice unavailable is cheaper than explaining it.

### One was a semantic decision, not a code change

"Future should probably cascade down (ensure our export handles this)" has two
readings: down the dependency chain, or down from a project to its tasks. Taylor
picked dependencies, which makes Future a third `ImpedimentKind` — and the
existing engine took it almost unchanged, because `reduceContributions` already
takes a max over ranks rather than last-write-wins. Blocked > Hold > Future, and
the result stays order-independent.

The part that needed care was the *pointer*. Future is a user-renameable status,
so hardcoding the string would break any vault that renamed it. It's now
`settings.futureStatus` → `StatusPolicy.future`, nullable exactly like `hold`:
a vault with no such status must not fall back to one, or every task downstream
of anything reads Future. And a status **rename** remaps the pointer, matching
`completionStatus` — without that, normalization drops an unresolvable pointer to
`''` and the cascade quietly switches off, which presents as the feature being
broken rather than as a setting being stale.

The export needed nothing: `impeded`/`impeded_by` were already kind-agnostic and
name the vault's own status. That's the 2026-08-31 bridge work paying off a week
early — shipping *answers* instead of algorithms means a new kind of answer costs
zero prose. `IMPEDIMENT_RULE` grew by two tokens.

### One was a control that could only ask the wrong question

The toolbar's Priority and Area filters were native `<select>`s, so they could
only ever ask "is it exactly this one?". "Blocked or Hold" is a single question a
user has, and it was unanswerable. The engine was never the limit — `FilterGroup`
is allowed anywhere a `FilterCondition` is, so multi-select is an OR group and
needed no new operator. `labels` is the exception: it's a list on the task, so it
takes `contains`/`contains_any` rather than `is`.

Two details worth keeping. A *single* selection stays a plain `is` condition
rather than a one-armed OR group, because the spec is user-visible in the Smart
List JSON editor and a group of one reads like a bug. And Escape is handled on
`window` in the **capture** phase: the board registers its shortcuts on
`document`, so a bubble-phase listener would always run second and the board
would clear the search before the menu ever closed.

Adding four dropdowns collapsed the search box to its magnifier icon, then
wrapping the bar onto two rows broke the 44px alignment with the detail pane's
topbar (BUGFIX #7). Folding the due-date range into the same dropdown pattern
reclaimed ~300px and put it back on one row — the fix and the feature turned out
to be the same move.

### One was a bug wearing a readability complaint

"The gantt chart is hard to read… impossible to tell what it is without
scrolling." Before touching labels, the rig showed something worse: **nine bars
in the DOM and nothing on screen.** `.tt-hybrid-track-canvas` took its `flex: 1`
from `.tt-hybrid-lane-sidebar + .tt-hybrid-track-canvas` — a sibling selector on
an element that isn't rendered when there's only one lane, which is the default
grouping. The canvas collapsed to 2px of border and every bar was positioned at a
percentage of nothing.

Nothing threw, so `rig:smoke` stayed green: it asserts that views *mount*, and
this view mounted perfectly. It took looking at a screenshot to see it, which is
the argument for the screenshot matrix existing at all.

Then the actual request. A pinned name column means rows must be 1:1 with tasks,
so first-fit packing had to go — a packed row holds three tasks and a column
can't honestly label it. The chart is taller now and reads left-to-right like a
gantt. Bars lost their in-bar titles, since the column carries the name and a
two-day bar could only ever render "Re…".

The column's width is set inline from `overviewSidebarPx` rather than in CSS, and
that's load-bearing: the axis reserves the same gutter, so a media query moving
one without the other would shift their percentage bases apart and leave the
"Today" line offset from the tracks' today band. It narrows to 124px below a
560px viewport — on a phone, 220px of names left almost no chart.

---

## 2026-08-31 — Right-click "Open", and the review-bot sweep

Taylor: *"right click open on a task should open the note in a new tab, not the
side panel."* The context menu's **Open** called `openTaskDetail`, which reveals
the board plus the detail pane — precisely what a left click on the row already
does. So the menu item cost a click and changed nothing. It now calls
`taskStore.openFile` (`getLeaf('tab')`), and the port carrying it is renamed
`openTaskDetail` → `openTaskNote`, because "open" is ambiguous exactly where
this bug lived: TTasks has two of them, and the type name should say which.
Left click is deliberately untouched — the detail pane is the right default for
a row you're triaging.

That prompted a "what else is cheap?" pass over PB-2, and the answer was more
than expected.

### The one that could lose data

`syncCompletionToSource` ticks the checkbox in the note a task was captured
from. It read the whole file, edited one line **in memory**, and wrote the whole
file back. Anything typed into that note between the read and the write was
gone — no conflict, no warning, just an older copy of the file landing on top.
The window is small but the source note is, by construction, a note the user
works in: a daily note, a meeting note.

`vault.process` closes it — Obsidian re-reads under its own lock and hands the
callback the current content. The rewrite moved into a pure `rewriteSource()`
that returns `null` for "no change", which let the same function serve two
callers: a cheap `cachedRead` **pre-check** that decides whether to write at
all, and the `process` callback that re-derives the answer from fresh content.
The pre-check matters because `process` writes whatever it returns — without it,
every status change on a captured task would rewrite its source note, bump
mtime, and re-trigger the scan for nothing.

`vaultSafe.safeModify` turned out to have **no production callers at all**, so
it was deleted rather than left as a flagged wrapper around a call we'd decided
not to make. `VaultLike` no longer declares `modify`, which is what actually
stops this regressing — you can't reach for it by accident.

### Gating the logs without going blind

The console-noise flag is trivially "wrap `plugin.log` in a NODE_ENV check" —
and that would have been a mistake. Roughly **half of the ~40 call sites are
failure reports**: `create failed for…`, `import link failed…`,
`archive move failed…`. Silencing those in production removes the only evidence
a user could paste into a bug report. So `log()` is now dev-gated for
breadcrumbs (scan counts, migration tallies, timings) and a sibling `logError()`
always reports; the failure sites moved over. The `ScanEngine` and
`migrationSettingsSection` paths needed nothing — they already `console.error`
alongside `plugin.log`, which is why the split was safe to make mechanically.

Adding `logError` to the plugin surface broke four test mocks that had `log` and
not `logError` — the exact drift `CLAUDE.md` warns about, caught by the suite
rather than in a vault.

### Two flags that were already fixed

PB-2 listed five `innerHTML` sites and a deprecated `workspace.activeLeaf`.
Both were clean on inspection: `innerHTML` survives only in the Obsidian test
mock, and `TaskBoardView` already uses `getActiveViewOfType` with a comment
explaining why. The audit entry had gone stale — worth noting because a stale
backlog item costs the same to re-investigate as a real one.

### Where sentence case stops

The heading work was mechanical — `setHeading()` in the settings section, four
modals moved off a hand-built `<h2>` banner onto `titleEl`, 'View Type' →
'View type'. But **"Smart List" stays capitalized.** It's a product noun in 26
places, including a setting named "Smart List name" sitting directly under the
modal title. Sentence-casing just the title flagged by the audit would have left
two spellings of the same term three lines apart. Renaming it app-wide is a
product call, not a casing fix.

---

## 2026-08-31 — The bridge described the graph instead of resolving it

Taylor: *"when we share to other LLMs like my work AI it has trouble
understanding the flow."* Same complaint as the 2026-08-24 wording pass, which
had already shortened the instructions by 26% without fixing it — a sign the
problem wasn't length.

It wasn't. The export was teaching two algorithms and expecting the reader to
execute them. `meta.impediments` explained that Blocked/Hold propagate
transitively with Blocked winning; `meta.dates` explained that a task starts the
day after its last dependency ends and runs for `estimated_days`. Both are
accurate descriptions of `computeImpediments` and `resolveTaskDates`. Neither is
something a weak model actually *does*. Copilot reads `status: Active,
due_date: null` and concludes "workable, and missing a date" — wrong twice, and
wrong in the direction that produces confident bad advice.

**The fix is to ship the answers.** `src/integration/taskDerivedState.ts`
materializes both derivations into `ai`-mode exports as `impeded`, `impeded_by`,
`in_cycle`, `scheduled_start` and `scheduled_end`, each placed next to the raw
field it explains and omitted when it doesn't apply.

### Why this doesn't contradict "derived, never written"

That rule (backlog #8, 2026-07-25) is about **frontmatter**: a cascaded status
can't be cleanly un-written when the blocker clears, because you'd have to
remember what each task's status *was*. An export has no such problem — it is a
point-in-time projection, regenerated on every copy and discarded after. The
file stays clean; the wire carries the resolved view. The distinction worth
keeping is *persistent store* vs *projection*, not *computed* vs *shipped*.

### What the round trip needed: nothing

`IMPORT_UPDATABLE_FIELDS` is a whitelist and `ParsedImportTask` is a fixed shape,
so a reply echoing `impeded` or `scheduled_start` back was already dropped
silently. The fields are listed in `meta.ignoredOnImport` so the model is told,
but no import code changed. Considered and rejected for now: validating a reply
*against* the graph (flagging "sets Blocked on an already-impeded task", or a
`due_date` earlier than the chain allows) — `taskImportPlan` has no warnings
concept, and that's a bigger slice than the comprehension bug warranted.

### The filtered-export trap

Exports are filtered (`taskExportFilter.ts`) and both call sites passed only the
selection. Impediment and date propagation are properties of the **whole** graph:
a blocker outside the filter still blocks. Deriving over the selection would have
reported stuck tasks as workable — silently, and only for filtered exports. So
`DerivedStateContext.allTasks` is the full store, threaded from
`plugin.taskDerivedStateContext()`. A side benefit fell out: the link resolver
now has the full name map, so a `depends_on` pointing outside the selection
resolves to a real title instead of degrading to its `{6hex}-{slug}` basename —
a standing violation of "never derive a display name from a file path."

### What it costs

Measured on a synthetic 100-task, 20-chain export: **JSON +20% (~2,150 tokens),
TOON +7.5% (~350)**. The columnar form absorbs five mostly-empty columns far
better than pretty-printed JSON absorbs five keys per entry — the clearest
argument yet for TOON on a large vault. The interop prose *grew* ~56 tokens: the
new `DERIVED_RULE` costs more than the trims to `IMPEDIMENT_RULE` and
`DATES_RULE` saved, since both now carry only the write rules ("set Blocked only
on the task actually stuck", "don't fill blank dates in") and no longer teach the
mechanism. Bought knowingly: the instruction budget grew slightly and the
reasoning burden went to zero.

---

## 2026-08-24 — Share/Sync wording tuned for a weak model

Taylor's work AI (Copilot) was skimming the export block. Instructions were
rewritten in short declarative sentences with a worked `meta.example` to copy,
and the prompt/contract halves split: `presetAsk()` is the user-owned "what to
do", `buildInteropRules()` is the export-derived contract. **6,815 → 5,051 chars
(~1,704 → ~1,263 tokens, −26%)** while *adding* the example and an `align`
preset. The `GRAPH_RULE` ↔ `meta.graph` duplication is retained deliberately:
`meta` must stand alone under the "No preamble" preset.

Same day: hovering in the Share/Sync modal flickered a scrollbar. Themes scale
buttons on hover (~1.01); a transformed child counts toward its scroll
container's overflow area, so the fraction of a pixel tipped `scrollHeight` past
`clientHeight` (803 → 804 on `?share=1`). Fixed with 4px of bottom padding on
`.modal-content`. This was the first sighting of what 2026-09-06 fixed properly.

## 2026-08-21 — The AI bridge couldn't apply a rename

Reported as "I asked for better titles, the AI replied, and the preview sees
nothing." The reply was well-formed — 16 entries, each `{ref, action: "update",
name}` — and it parsed cleanly. It just diffed to zero changes.

`IMPORT_UPDATABLE_FIELDS` in `taskImportPlan.ts` listed every writable field
"minus name/links/notes". So every entry matched its task by ref, found no
changed field, and fell into `unchangedCount`; `isEmptyImportPlan` was true and
Apply stayed disabled. **A retitle-only reply was structurally unrepresentable**
— which matters because "suggest better titles" is one of the things people most
naturally ask an AI to do with a task list, and the `review` preset invites it.

Fixed by making `name` updatable, but **gated on how the record matched**.
`name` is load-bearing twice over: it's the new title *and* the fallback match
key. On a ref-matched record the ref identifies the task, so a differing name can
only be a new title. On a name-matched record the name *is* the key, and matching
is case-insensitive — so the only difference it can carry is casing, and treating
that as a rename would silently re-case titles off an AI's incidental
capitalisation. Two existing tests caught exactly that when `name` was first
added unguarded (`Apollo` → `apollo`), which is why `diffField` now takes
`matchedByRef` and `matchExisting` returns how it matched.

The AI-facing contract was wrong in the same way, so `meta.rename` now states the
rule the model has to follow: a new title **must** travel with its ref, because
without one there is nothing to match a changed name against and the entry
becomes a create instead.

### Blocked/Hold propagation was never in the contract

Separately, Taylor reported Copilot not understanding that Blocked/Hold travel
downstream. It didn't, because nothing ever told it. `computeImpediments`
(`src/query/taskImpediment.ts`) has had well-specified semantics since
2026-07-25 — Blocked propagates, Hold propagates weaker, Blocked wins where they
meet, and the whole thing is **derived from the graph and never written** — and
none of it appeared in `meta` or the preamble. `meta.graph` covered ordering and
acyclicity only.

Added as `IMPEDIMENT_RULE` (its own preamble paragraph, not buried in
`GRAPH_RULE`) and `meta.impediments`, so it survives the "No preamble" preset.
The "derived, never written" half is the part that needed saying loudest: a model
that *does* grasp propagation will helpfully stamp Blocked down the whole chain,
which is wrong precisely because TTasks computes it.

Also folded `meta.notesTruncated` and `meta.notes` apart. Under a truncating
notes policy they had both carried the full warning, so the payload said "do not
send notes back" three times across two adjacent keys — the sort of repetition
that teaches a skimming model to skip the meta block. `notesTruncated` is now the
terse flag, `notes` the single instruction.

The broader length complaint is left open in `PROJECT.md`: `GRAPH_RULE` ↔
`meta.graph` and `NO_NEW_VALUES_RULE` ↔ `meta.instructions` are duplicated
*deliberately*, documented in `sharePreamble.ts` as "prose is what actually
steers the reply". Undoing a documented tradeoff is Taylor's call.

---

## 2026-08-11 — The dependency chain trace, put back on the nodes

Reported as "we've lost the downstream highlighting on the dependency graph."
The trace had not actually stopped firing — clicking a node still walked the
full chain and recoloured every edge on it (rig-verified: chains of 1–4 edges,
isolated tasks correctly trace nothing). What was gone was the *node* half.

`computeTrace` has always returned `{ nodes, edges }`, but only `.edges` was
ever consumed. The node-level signal came from somewhere else entirely: the lane
spotlight's `is-dim`, which faded every node **off** the chain. When the GP4
tint and GP8 spotlight were torn out on 2026-07-26 at Taylor's request, `is-dim`
went with them — correctly, it was spotlight machinery — and the commit reasoned
that "the trace now reads by its own accent rather than by dimming everything
else." On a dense graph it doesn't. Four recoloured strokes among sixty nodes is
not a highlight, which is why this read as a lost feature rather than a subtler
one.

Fixed by consuming the half that was already being computed and discarded:
`.tt-graph-node.is-traced` from `traceSets.nodes`, with `.is-traced.is-active`
turned up for the clicked origin so the trace still says where it was cast from.
Placed last among the node ring treatments, matching the existing precedence on
`.tt-graph-edge.is-traced` — a pin is a deliberate, transient act and outranks
the resting cycle/ready rings until cleared.

**Nothing dims.** That constraint from 2026-07-26 still holds and the fix
doesn't reach for it: the chain is marked by what it *is*, not by suppressing
what it isn't. Verified dark and light in the rig.

**Superseded the next day (2026-08-12).** Rings alone were not enough, and the
report was precise about why: *"everything else is fully visible and it makes it
more challenging to pick them out."* A project lane in Taylor's vault runs to 18
tasks, so marking 3 leaves 15 competing at full strength. Non-chain nodes now
fade to 0.3 and non-chain edges to 0.14 while a chain is pinned.

This is worth distinguishing from the thing removed on 2026-07-26, because on
paper it looks like the same idea coming back. What Taylor rejected was
**ambient** dimming — it fired on hover and on lane rollover, so the graph
churned as the pointer moved and you couldn't read anything while navigating.
This fires only on a **deliberate pin** and clears on Esc or a click on empty
canvas. Dimmed nodes keep full pointer events, so clicking one re-pins from
there. The distinction that matters is not whether pixels fade, it's whether the
user asked for it.

`toggleHighlightReady` now clears the pin. "Ready now" and a pinned chain are
competing lenses that each dim what the other wants to show; left both on their
opacities multiply and the graph turns to soup. `onNodeClick` already dropped
ready mode when pinning — this is the same trade in the other direction.

---

## 2026-08-07 — Ghost sidebar tabs, and the deferred-view trap behind them (0.1.3)

Reported from the phone: TTasks sidebar buttons showing as Obsidian's
missing-item ghost icons, with a *second*, live TTasks entry appearing beside
them once the plugin loaded.

**Two bugs stacked.** Obsidian persists every sidebar leaf into the workspace
layout and restores it on launch whether or not the owning plugin is loaded, so
with TTasks disabled on a device our leaves come back as dead placeholder tabs.
`registerView` does not retroactively revive them — it only affects leaves
created *after* it runs. That produced the ghosts. Separately, `onLayoutReady`
called `ensureSideLeaf(pomodoro)` on **every** launch, which put a live tab next
to each ghost and also re-added a Pomodoro tab the user had deliberately closed.

The second half was squarely an anti-pattern the API notes for 1.7.2 name in so
many words: *"`onUserEnable` … If your plugin has a custom view, this is a good
place to initialize it rather than recreating the view in `Plugin#onload`."*
The one-shot moved there, which still satisfies #15's discoverability goal
without re-running forever. `views/leafHygiene.ts` handles the cleanup: it
reapplies a ghost's *persisted* view state to rebuild the real view in place,
then collapses each of our types to one leaf, keeping the earliest so the user's
sidebar order survives. Both halves are scoped strictly to view types we own —
another plugin's dead tab isn't ours to touch, and a leaf Obsidian has already
stripped of its type is indistinguishable from an ordinary empty tab.

**The sweep that followed matters more than the original bug.** Asked whether we
contravened the API guidance anywhere else, the answer was four more places, one
of them with teeth:

- `TaskWriter.isFileOpenInEditor` reached through `(leaf.view as any).file.path`.
  Our `minAppVersion` is 1.7.2 — the release that made background tabs deferred —
  so a `DeferredView` with no `.file` is the *common* case, not an edge one. A
  note open in a background tab therefore read as closed, skipping the settle
  delay before `vault.process()` rewrites the whole body, and could drop
  unflushed editor state. `views/openFileLeaves.ts` reads the view state instead.
- `TaskBoardView` gated its shortcuts on the deprecated `workspace.activeLeaf`.
- `QueryEditorModal` had three `innerHTML = '✕'` glyph buttons, against both
  Obsidian's guidance and our own setIcon rule.
- `ScanEngine` left debounce timers armed across unload.

**The lesson worth keeping:** `leaf.view` is the wrong thing to read about a leaf
you did not just open. Since deferred views landed, the *view state* is the only
representation that's populated whether or not the view is loaded — both fixes
here are the same move, and a third instance would look the same.

So it's enforced rather than just written down: `architectureBoundaries.test.ts`
now fails on any `.view as …` cast in shipped source, pointing at
`openFileLeaves.ts`. The cast is the tell — `leaf.view.getViewType()` stays legal
(a DeferredView reports its type honestly), as does handing `leaf.view` to
something that duck-types it, which is why the ban is on the assertion and not on
touching `.view` at all. The guard was checked by reintroducing the old
`TaskWriter` line and confirming it failed by name.

**Also, while in there:** the graph's fullscreen modal drew its own collapse
button pinned top-right, and hid `Modal`'s close button with `display: none` —
except the system button was showing anyway on device, so the two controls sat on
top of each other. `Modal` already provides a close control, so ours is gone
along with the rule hiding the system one, and `TaskGraph`'s `isFullscreen` prop
went with it (nothing could set it true any more). The two `innerHTML = ''`
clears in `CreateTaskModal` and `TaskDetailNotes` became `.empty()`.

Verification is honest about its limits: all of this is unit-tested and rig-green,
but the machine doing the work has no Obsidian and no vault, so the ghost-revival
path and the QueryEditor icons still want an on-device eyeball. Tracked in
`PROJECT.md` under the mobile sweep.

---

## 2026-08-06 — CI covers the rig: type-check + a mount smoke test

Follow-on to the `StatusPolicy` entry, where the rig broke and nothing in the
gate noticed. `test-rig/` was covered by **nothing**: `tsconfig.json` included
only `src/**`, eslint globs only `src/**`, and vitest never touches it. So a
change to the plugin surface could — and did — leave the rig blank while
`npm run check` stayed green.

**Type-check first.** Adding `test-rig/**/*.ts` to `tsconfig.json` surfaced seven
errors, three of them real:

- `openFirstDetail` was declared *inside* the board-mounting `else` branch, so
  the block-scoped declaration (ES modules are strict) was invisible to the
  toolbar handler at module scope. `?detail=1` worked, which is why nobody
  noticed the **"Open detail" button had been throwing a ReferenceError**.
- The rig's `PomodoroService` got a config missing `logPartialOnStop`, so the rig
  silently discarded partial sessions on Stop while the real plugin logs them.
  `getConfig` now reads the rig's own settings blob, so the two can't diverge.
- `scanEngine.tasks` was typed `Writable<Task[]>` where the board wants
  `Readable<ExternalTask[]>`.

`RigSettings` is now typed against the plugin's own `PomodoroSettings`,
`StatusPolicySettings` and `BadgeColorSettings` rather than being opaque.
`**/*.ts` deliberately excludes the `.mts` build tooling.

**But the type-check does not close the gap, and it's worth being exact about
why.** Every mount site casts `plugin as never` — `RigPlugin` cannot structurally
implement `TTasksPlugin`, which extends Obsidian's `Plugin`. Deleting
`statusPolicy` from *both* `RigPlugin` and the mock, exactly as the original bug
looked, leaves `tsc` **completely silent**. Verified, not assumed. The type-check
guards `RigPlugin`'s own contract; it cannot know what the components require.

**So: `npm run rig:smoke`** (`test-rig/smoke.mjs`). Boots the rig headless and
asserts all nine scenes — one per renderer plus detail/modal/pomodoro — reach
`data-rig-ready` with no uncaught exception. Re-running the deletion above:
`tsc` passes, the smoke test fails **8 of 9**. (`pomodoro` survives because it
doesn't mount the board — which is precisely why the scene list covers every
renderer rather than sampling one.)

Only `pageerror` is fatal. Console errors are reported but not fatal: the first
page load 404s on a favicon, and failing a perfect boot over that would have made
the check untrustworthy within a week.

It tolerates stubbed CSS on purpose — `ensureVendorCss` stubs what a machine
can't vendor, and mounting is a JS property, not a visual one. That's what makes
it runnable on CI, where no Obsidian install exists. `rig:shots` still refuses
stubs, correctly.

Kept **out of** `npm run check` so the local loop stays fast and browser-free;
`npm run check:all` is the CI equivalent. CI runs `check` then `rig:smoke`, and
gained `timeout-minutes: 15` — the gate is ~2 minutes, so anything near that is
hung, and the default is six hours.

**Unverified on a runner:** GitHub Actions was in a major outage when this
landed, so `rig:smoke` has not yet executed on CI. It relies on the runner
image's preinstalled Chrome (`browserCandidates()` already lists the Linux paths
and `BROWSER_ARGS` already adds `--no-sandbox`). If it can't find one, the fix is
a `CHROME_PATH` env or a setup-chrome step.

## 2026-08-06 — Area/label badges are one neutral pill, colour-configured or not

Taylor, on the leftover flagged in the `BadgePalette` entry: *"Lets get rid of
the dead code if it's no longer needed."* Removing it turned up a real defect —
the code wasn't dead, it was **conditionally applying styling that had nothing to
do with the colour it was keyed on**.

`.tt-badge-cat` had no base rule of its own. So an area badge got its appearance
from whether a colour happened to be configured:

| | background | border |
| --- | --- | --- |
| area **with** a colour | `--background-secondary` | `--background-modifier-border` |
| area **without** one | `--background-modifier-border` | `transparent` |

…and neither branch used the colour, because `.tt-badge-cat.tt-badge-tinted`
overrode all three of `.tt-badge-tinted`'s declarations back to neutral. Labels
were the same story one notch quieter: `.tt-badge-type` already set the secondary
background, so only the *border* appeared or vanished with the colour.

Visible in the rig's own fixtures, which is how it was confirmed: `docs` is the
one label with no configured colour, and it rendered as bare text next to
`feature` / `bug` / `research` pills on every other row. Nobody had set out to
style it differently — it just fell through.

Fixed by giving area and label the same pill unconditionally (`.tt-badge-cat,
.tt-badge-type`), and deleting `.tt-badge-tinted`, both compound overrides, and
`.tt-badge-type.tt-badge-tinted::before { content: none }` — which cancelled a
`::before` that no rule anywhere defines. `--tt-badge-color` survives with
exactly one consumer, `.tt-badge-impediment`, which is the only badge that
legitimately reads a configured colour.

The render sites collapse to `<span class="tt-badge tt-badge-cat">{task.area}</span>`.
With no colour to resolve there, `TaskBadge.text` and `.tinted` lost their last
consumers, so the type is now `ResolvedColor { color, style }` — the palette
resolves *colours*, and the only badge that renders one is the impediment.

Rig sweep: list / kanban / agenda change (as intended), graph and the create
modal are byte-identical, both themes, desktop and mobile. This is the first
change in the three-part sweep that *should* move pixels, and it moves exactly
the ones predicted.

**Still open, still a design call:** the three tint recipes disagree —
`.tt-badge-impediment` mixes at 10%/32%/55%, `applyOptionStyle` at 18%/60%,
`applyAreaTint` at 10%/42%. Untouched here because each is a deliberate weight in
its own context, and unifying them is a visual decision, not a cleanup.

## 2026-08-06 — Status pointers resolve to a `StatusPolicy`, not per-site calls

Second half of the same sweep as the entry below, and the deeper of the two.

`completionStatus` and the quick-action start/block/hold names are *pointers*
into the user's `statuses` list, so each can go stale when the list is edited.
The codebase grew a family of resolvers for that — and then called them at the
point of use. `resolveCompletionStatus(this.plugin.settings.statuses, this.plugin.
settings.completionStatus)` appeared **verbatim at eight sites** (TaskWriter ×6,
TaskStore, TaskDetail), and `statuses[0] ?? 'Active'` was hand-inlined at seven
more *despite* `resolveEmergencyStatus` existing for exactly that.

The tell that nobody knew what was authoritative: `main.ts` read
`settings.completionStatus` raw in one place while eight others didn't trust it
enough to skip the resolver. **Both were right and both were unnecessary** —
`normalizeSettingsFromSources` re-resolves every pointer, and it runs on load, on
*every* `saveSettings()`, and on external settings change. The re-resolutions
were idempotent no-ops on an already-resolved value.

New pure module `settings/statusPolicy`, read via `TTasksPlugin.statusPolicy`.
The getter caches on settings *identity*, which is self-invalidating because all
three assignments to `this.settings` go through `normalizeSettingsFromSources`
and that returns a fresh object — worth caching because `fileToTask` needs the
policy once per file and a vault load runs it thousands of times.

`hold` is `string | null`, not `''`. That was the one thing to preserve rather
than flatten: `resolveOptionalStatus` deliberately refuses the `valid[0]` fallback
because a vault with no Hold would otherwise resolve `holdStatus` to "Active",
treat every active task as impeded, and cascade a bogus Hold across the whole
graph. Making it a nullable field puts that in the type instead of a comment, and
`ImpedimentStatuses.holdStatus` widened to match. The `blocked ? block : hold`
ternary that appeared twice in `taskImpediment` became `impedingStatusName()`,
which documents why its `?? ''` is unreachable (`ownKind` won't produce a `held`
state unless a Hold status is configured).

The four resolvers are **no longer exported from `src/settings.ts`**. They belong
to normalization; consumers get a policy. `settings.test.ts` imports them from
`./settings/defaults` directly now, and `isSystemStatus` — dead before this work,
superseded by `policy.isSystem` — went with them.

Full gate green (1760 tests). Verified in the rig as byte-identical PNGs across
list/kanban/agenda/graph/detail/modal × desktop/mobile × dark/light; the fixture
set includes the Hold cascade, so `policy.hold` is on the verified path.

**Caught by the rig, not by the tests:** `test-rig/fixtures.ts` builds its own
plugin mock, and it needed `statusPolicy` too — the rig went blank (never reached
`data-rig-ready`) until it got one. The unit-test fakes had the same gap and the
type-checker found those; the rig's mock is untyped, so only running it did.
That's the second harness to teach, and it's now a CLAUDE.md rule.

**Left alone deliberately:** `quickActionsSettingsSection.ts` and
`SettingsTab.ts` still do `statuses.includes(x) ? x : (statuses[0] ?? '')` for
their dropdown display values. Those are at the normalization boundary rather
than in a consumer, the branch is dead given the invariant above, and the
settings tab is the one surface the rig cannot verify — so changing it would be
unverifiable churn.

## 2026-08-06 — Badge colours resolve to a `BadgePalette`, not raw maps

Same shape as the `TaskRef` work below, found by asking where else the codebase
re-derived something it could hold as an object. Taylor: *"are there any parts of
our code where a similar option could drop in?"*

`areaColors` / `labelColors` / `statusColors` are `Record<string, string>` maps in
settings, so the views held the raw maps and looked a colour up at every render —
making "is a colour configured?" a policy each site re-derived, **twice over**,
once for the class and once for the style:

```svelte
class:tt-badge-tinted={!!areaColors?.[task.area]}
style={getBadgeStyle(areaColors?.[task.area])}
```

`getBadgeStyle` was copy-pasted verbatim into `TaskRow` and `TaskKanban` — the TS
version of the shared-looking-class-in-one-component bug. `taskImpediment.ts`
even documented its `color` field as shaped to fit "the components' existing
`getBadgeStyle` helpers", *plural*: the comment named the duplication.

New pure module `utils/badgePalette`. A `TaskBadge` carries `text` / `color` /
`tinted` / `style`, so once you hold one there is no map, no optional chain and
no per-site fallback. `buildBadgePalette(settings)` is built once in `TaskBoard`
and threaded down as **one prop replacing three**, through list, kanban, agenda,
graph, `GraphExpandModal` and `CreateTaskModal` (which had three private getters
of its own). Resolution is memoised per palette, so 500 rows sharing three areas
allocate three badges — and the *same* three objects each render, which keeps
Svelte from seeing churn that isn't there.

`areaSpine()` and `statusAccent()` derive from the same resolution as the badge,
so a spine and its badge can't disagree about whether a colour exists, and the
graph's five `?? 'var(--interactive-accent)'` fallbacks collapse to one place
(`color-mix()` drops the whole declaration on an invalid argument rather than
degrading, so that fallback has to exist — it just doesn't have to exist five
times). `ImpedimentBadge` now carries a ready-to-render `style` instead of a
`color`, which retires the last reason for `getBadgeStyle`.

`priorityColor()` joins `PRIORITY_COLORS` in `constants.ts`: five sites wrote
`PRIORITY_COLORS[p] ?? PRIORITY_COLORS.None`, and since `fileToTask` coerces the
frontmatter value through `PRIORITIES`, that `??` was unreachable at all five — a
fallback nobody could delete because nobody owned the resolution.

One hardening the single resolver earned: lookups are own-property and
string-valued only. These maps are keyed by user frontmatter, so an area named
`constructor` previously resolved through the prototype to a function.

`buildImpedimentBadges` had no test coverage at all, which is why its signature
change broke nothing — added it. Full gate green (1748 tests). Verified in the
rig as **byte-identical PNGs** across list/kanban/agenda/graph × desktop/mobile ×
dark/light: a pure refactor should change no pixels, and it changed none.

**Noted, acted on the same day — see the entry below.** The area/label tint
overrides looked like dead code from here; they were something worse.

## 2026-08-05 — Relationships resolve to `TaskRef`s, not paths

Follow-on to the entry below, from Taylor's question: *"shouldn't the UI always
grab the name from the class for the task?"* Yes — and the model already
guarantees it works. `Task.name` is a non-optional `string`, and
`TaskStore.fileToTask` returns `null` rather than building a `Task` with a blank
`name`. So **any `Task` in hand has a real title**; there was never a naming
question to answer.

The previous fix made the *fallback* honest but left the underlying shape: the
UI held path strings and re-resolved them at every render, so "this link doesn't
resolve" stayed an easily-forgotten null at ~31 call sites.

- New pure module `src/utils/taskRef.ts`. `TaskRef` is
  `{ kind: 'task'; task: Task }` or `{ kind: 'missing'; path; id }` — the
  failure is now a variant the compiler forces each site to handle, not a null
  it can skip. `taskRefName` is the **single** place the missing placeholder
  gets formatted; `taskLabel.ts` is reduced to formatting it.
- **The missing variant is kept, not filtered away.** A link can legitimately
  point outside the current task set (a filtered board, a note moved out of the
  folder). Dropping those would silently under-report what's blocking a task —
  the same failure mode in a new outfit.
- `buildTaskRefIndex` replaces the per-chip `Array.find` scans with an O(1)
  lookup. `byLeaf` buckets are arrays so the short-wikilink fallback
  (`[[abc123-slug]]` from a sibling note) keeps its first-match-wins behaviour,
  and the suffix must land on a folder boundary so `Tasks/a.md` can't claim
  `Other/Tasks/a.md`.
- **Stored link strings are kept alongside the refs** in the two editable lists.
  Removal matches what's actually written in frontmatter, so substituting the
  canonical resolved path could fail to find the entry to delete.
- Fixed a latent staleness bug in passing: the relationship tree closed over
  `tasks`, so Svelte didn't treat it as a dependency of the reactive statements.
  The index is now threaded through as a parameter.
- `taskDetailLinks.ts` is deleted — `findLinkedTask` / `resolveLinkedTaskPath`
  are fully superseded; their contracts moved into `taskRef.test.ts`.
  `resolveTaskLabel` / `resolveTaskLabelFromMap` went with them.
- `describeImpediment` / `buildImpedimentBadges` now take a `TaskRefIndex`
  instead of a parallel `path -> name` map, so the tooltip reads names off real
  `Task` objects.
- `TaskStore.resolveRef` covers store-backed callers that have no task array.

Verified in the rig: the missing-link chip, the multi-level dependency tree, and
the graph all render identically to before.

---

## 2026-08-05 — Bare titles never leak from paths; one title primitive

Taylor: *"in some sections you can see bare task titles or project titles being
exposed — that means something in our model is broken and we're not using the
classes properly."* Two distinct defects, swept across the whole codebase.

**1. A path was never allowed to become a title.** Every link label resolved as
`task?.name ?? pathLeaf(path)`. `pathLeaf` strips the folder, the `.md`, and the
`{hex}-` prefix, so a dangling link rendered `scrape-the-barnacles` — which
reads exactly like a real title. A broken relationship was therefore
*indistinguishable from a working one*, and the underlying data defect (a
deleted note, a note moved out of the tasks folder) stayed invisible forever.

- New pure module `src/utils/taskLabel.ts`. `resolveTaskLabel` returns
  `{ text, resolved }`; an unresolvable path becomes **`Missing task (a1b2c3)`**.
  We surface the **task id** and nothing else, because the id is the one thing a
  dangling link still genuinely carries — it survives renames, and it's what the
  hash-prefix search shipped earlier today matches on. So the label is
  *actionable*: paste the hash into search to find what happened.
- A filename that doesn't follow `{hex}-{slug}` contributes no id at all
  (`Missing task`), rather than echoing its name back as a pseudo-title.
- A **blank `name:`** field counts as unresolved too — same defect, same signal.
- Fixed at seven UI sites: detail relationships (chips + tree), `WikiLinkField`,
  the graph's hybrid-timeline anchors, both graph lane labels, the impediment
  tooltip, and the create-modal dependency chips. All pair the label with
  `.tt-chip-warning` so a broken link *looks* broken.
- **The writers were corrupting the vault, not just the view.** `TaskWriter` and
  `TaskRelationships` synthesized an alias from the filename and wrote
  `[[path|scrape-the-barnacles]]` into frontmatter, baking a fake title into the
  data where Obsidian's own views would render it. `buildAliasedLink` now takes
  `alias: string | null` and emits a bare `[[path]]` when the name is unknown —
  honestly broken, and repairable later once the target resolves.
- **`pathLeaf` is deleted.** It had zero remaining callers and it was the whole
  footgun; leaving it invites the next recurrence. `pathUtils.ts` carries a note
  pointing at `resolveTaskLabel` in its place.
- Left alone deliberately: `taskJsonExport`'s basename fallback fires for links
  *outside a filtered export* (a scoping boundary, not a broken link) and is part
  of the AI paste-back contract; `fileScanner` / `promoteTaskToTTasks` derive a
  name for external notes that genuinely have none.

**2. There was no shared title primitive — ten components each invented one.**
Every task/project name did carry a class, but *not one of them was defined in
`styles.css`*; all ten lived in component-scoped `<style>` blocks. The result
was five font sizes (0.8/0.82/0.88/0.9/0.92rem), four weights (unset/500/600/700)
and the truncation triad copy-pasted six times — so the same task read
differently depending on which view you looked at it in.

- Added `.tt-title` (+ `.tt-title-sm`, `.tt-title-strong`) and `.tt-truncate` to
  `styles.css` as plugin-global primitives, plus `--tt-font-title{,-sm}` tokens.
  Components now carry layout only, per the design-system rule in `CLAUDE.md`.
- **`.tt-title` deliberately sets no `line-height`.** The first cut set 1.4 and
  grew every list row ~3px; single-line rows are the common case and density
  matters more than the convenience. Wrapping contexts (kanban cards, graph
  nodes, timeline bars) set their own.
- `.tt-chip-warning` was itself only defined inside `TaskDetailRelationships`'s
  scoped styles — the same bug in miniature, and it would have silently no-oped
  in the three other components that now use it. Promoted to `styles.css`.
- The mobile 2-line clamp is written as `.tt-task-name.tt-truncate` so it
  outranks the global primitive on specificity rather than relying on Svelte's
  scoping hash to win by accident.

Rig fixtures gained a permanently-dangling dependency so the broken-link state is
visible in the rig instead of only in tests.

---

## 2026-08-05 — Search by task hash prefix

- **The hash is now a first-class search key.** A task's `{6hex}` filename
  prefix is the only identity it has that survives a rename, and it already
  leaks into share exports and `ttasks://` links — but nothing could find a task
  by it. The search box now matches on it.
- **Two entry forms, because they answer different needs** (Taylor's call).
  A bare all-hex term of **≥ 3 characters** ORs an id-prefix match on top of the
  usual name/notes match, so pasting a hash just works with no syntax to learn.
  A **`#`-prefixed** term (`#a1b2`) matches the id *only*, suppressing name and
  notes — the escape hatch for when a hash also appears in a task's text.
- **The 3-character floor is the whole reason the bare form is usable.** At
  three hex digits a stray collision is ~1 in 4096 per task; at one or two it
  would drag unrelated tasks in on every keystroke. Below the floor a bare term
  stays pure text search — the sigil still works there, since it's explicit.
- **A non-hex `#` term falls back to a literal text search** (`#bug`, and
  Obsidian tags generally), so the sigil never silently eats a query it can't
  serve.
- **One pure module, `src/query/hashSearch.ts`**, owns the grammar; `applyFilter`
  delegates to it, which means the board, Smart Lists, and the protocol's
  `action=search` all inherited the behaviour without individual wiring. The
  archive view — which had its own inline name-only filter — was pointed at the
  same helper.
- **The jump switcher keeps the id out of its fuzzy text on purpose.** Obsidian's
  fuzzy matcher is subsequence-based, so folding six hex characters into
  `getItemText` would let a query like "ace" hit ids it has no business hitting.
  `getSuggestions` resolves hash queries by exact prefix instead and ranks those
  hits above the fuzzy results.
- **Incidental:** `splitTaskBasename`/`taskIdFromPath` moved to `pathUtils` so
  the `{id}-{slug}` split has one definition (`TaskStore` and `ArchiveService`
  had it inline); `ArchivedTaskSummary` gained an `id`.
- **Rig note:** the driver hardcoded port 5199, so a rig left running in another
  worktree silently answers — the first verification pass was reading a different
  branch's code. `TTASKS_RIG_PORT` now overrides it, with `--strictPort` so a
  collision fails loudly instead of drifting to another port.
- Tests 1645 → **1705**.

---

## 2026-08-02 — Docs consolidated; Node moved off EOL runtimes

- **Four live docs became two.** `BACKLOG.md` (1332 lines), `ROADMAP.md` (1032),
  `AUDIT_2026-07.md` (809), and `CLAUDE.md` (959) totalled ~4,100 lines with
  heavy duplication — CLAUDE.md's "Recent Updates" and all of ROADMAP.md were
  **two dated journals of the same events**, with near-identical checkpoint
  dates. Now: **`PROJECT.md`** is the single live doc (status + all open work +
  the audit's rationale), **`CLAUDE.md`** is conventions and workflow only, and
  this file holds the history. The eight closed-sweep files in
  `Scripts/archive/` were folded in below.
- **Node: dropped two end-of-life runtimes.** The CI matrix and the declared
  `engines` floor both pointed at **Node 20, which went EOL 2026-04-30**, and the
  dev box was running **Node 25, EOL 2026-06-01**. Neither receives security
  patches. Verified `npm run check` green on Node 24 (1645 tests) before
  changing anything. Matrix is now **22 + 24** — 22 is the new `engines` floor
  and is supported to 2027-04, 24 is the active LTS. Added `.nvmrc` (24). The
  machine's global Homebrew default was deliberately left alone, since it
  affects unrelated projects.
- **Server checkout verified end-to-end.** Fresh clone on a box with no
  Obsidian, no vault, and no symlink: `localPaths` resolved all three
  machine-local paths to `null`, `rig:sync-css` fell back to git sources
  (`obsidian-releases` 1.13.4 asar → 635 KB `app.css`; `seniblue/Underwater` →
  122 KB theme — byte-identical to the sizes the local path produces), the rig
  booted, and `/__vault.json` degraded to `{files: []}` so the fixture fallback
  took over. Screenshots are the one gap: no browser is installed.

---

## 2026-07-31 — CI + release automation; portable dev environment

**CI and releases landed (closes audit TD-1 🔴; PB-1 down to just the README).**
The stated blocker was gone — `origin/main` was no longer a divergent history —
and Taylor's call was to build it now regardless of whether the phone ends up fed
by Sync or BRAT: *"either way we should be pushing releases while we're in dev
mode."*

- **`ci.yml`** — `npm ci && npm run check` on push to `main`, every PR, and
  manual dispatch, across a Node matrix. The matrix exists so the `engines`
  claim is *verified* rather than merely restated. `concurrency` cancels
  superseded runs. **No CI special-casing was needed** for the vault copy:
  `localPaths.VAULT` resolves to `null` when no candidate path exists, and
  `vaultCopyPlugin` already treats that as a silent no-op.
- **`release.yml`** — fires on a bare semver tag, re-runs `check` (a release
  build is the one that reaches devices), then attaches `main.js` /
  `manifest.json` / `styles.css` via `gh release create --generate-notes`. It
  **fails before building** if the tag ≠ `manifest.json`'s version, or if
  `versions.json[tag]` ≠ `minAppVersion` — the submission checker enforces the
  first and BRAT resolves releases the same way, so a mismatch is caught at the
  cheapest point instead of producing a release nothing can install.
- **Release ergonomics** — `version-bump.mjs` syncs package.json → manifest.json
  → versions.json (2-space + trailing newline, so a bump diffs as one line, not a
  reformat) and rejects anything that isn't bare semver; the `version` npm script
  stages both files into the version commit; `.npmrc`'s `tag-version-prefix=""`
  stops `npm version` minting a `v`-prefixed tag in the first place — belt and
  braces with the workflow's check.
- **Both workflows verified live.** CI green on both matrix legs (~1m10s each;
  `checkout`/`setup-node` bumped v4 → v5 to clear a deprecation annotation).
  Then **`0.1.1` was cut deliberately to exercise the release path** — identical
  plugin code to `0.1.0`, since only CI and docs had changed; the point was to
  find a broken pipeline before needing it. Only the guard's **happy path** is
  CI-proven — deliberately not tested against a mismatched tag, since a broken
  guard would publish a junk release to prove the point.

**Dev environment made portable** (prep for a server checkout + the BRAT
handover). Goal: run this repo on a box with no Obsidian, no vault, no symlink.
`src/`, esbuild, vitest and eslint were already clean — the whole problem was the
visual rig, which hard-failed on any machine but Taylor's.

- **`test-rig/vendor/` is gitignored but was imported statically**, so a fresh
  clone died at vite resolve time before rendering anything. New `vendorCss.mjs`
  writes a marked empty stub for whichever file is missing and warns — the rig
  boots, structure and behaviour are real, only Obsidian's look is absent
  (explicitly *not* sign-off-worthy).
- **CSS now has a git source, not just a local-install one** (Taylor: "vault will
  not be on the server, source these elsewhere like the git repos"): `app.css`
  falls back to `obsidianmd/obsidian-releases`' `obsidian-<v>.asar.gz`, and the
  theme falls back to `seniblue/Underwater`.
- **New `test-rig/localPaths.mjs`** is the one place that knows machine-local
  paths, each with an env override. An override wins even when the path is
  missing **so typos fail loudly**, and **set-but-empty means "absent"**, which
  is how a machine with a vault reproduces the server's vault-less behaviour.
- **Browser resolution unified** — `shots.mjs` and the skill driver had duplicate
  hardcoded lists (with a "keep in sync" comment); now one resolver that scans
  `.browser/` and probes Windows/macOS/**Linux** paths.
- **`vite` was undeclared**, resolving transitively through vitest; now a real
  devDependency.

**The vault install became a real folder, NOT a symlink — do not recreate the
symlink.** `.obsidian/plugins/ttasks` used to symlink to this checkout, which
pointed **Obsidian Sync at the entire repo**: 827 MB `test-rig` + 212 MB
`node_modules` + 9.7 MB `.git`, to deliver a 1.4 MB plugin. That was the
long-standing **mobile deploy blocker** — the phone wasn't failing to load fresh
builds so much as Sync was never finishing, which is why the symptom read as
"*fresh* builds don't arrive" rather than "plugin missing." The 2026-07-19
guesses (plugin-sync disabled, mobile JS cache, app-kill needed) were all wrong.

Replaced with a `vaultCopyPlugin` esbuild `onEnd` hook copying `main.js` /
`manifest.json` / `styles.css` into the vault — deliberately **never
`data.json`**, which is Obsidian's, holds user settings, and syncs between
devices. **`npm run build` is the deliberate "publish to my devices" step;
`npm run dev` no longer touches the vault at all**, because a watch rebuild is a
3.85 MB inline-sourcemap bundle vs 1.37 MB for prod — copying on watch would push
a multi-megabyte Sync upload at every save and land unfinished builds on the
phone mid-edit. There is no live-reload link any more; rebuild to deploy.

**Released `0.1.0` + GPL-3.0 licensed.** First tagged release so BRAT can install
betas. **Not** submitted to the community plugin list — Taylor's line is GitHub
releases yes, `obsidianmd/obsidian-releases` not yet. LICENSE is verbatim GPL-3.0;
Obsidian requires *a* LICENSE but prohibits no type, and all five bundled deps are
MIT/ISC/0BSD, so GPL-compatible.

---

## 2026-07-25 — Recurrence drift fixed; the audit folded into the backlog

**Recurrence drift (audit RP-1 / DT-3 🔴).** A month-end recurring task
permanently collapsed onto February's day: Jan 31 → Feb 28 → **Mar 28 → Apr 28 …**
forever, because each occurrence was computed from the previous *already-clamped*
date instead of from the schedule's anchor day. The drift was even **codified as
an expected-behaviour test**, which is why it survived.

- `advanceDate(date, rule, anchorDay?)` now clamps **per-occurrence** instead of
  cumulatively. Omitting the anchor reproduces the old behaviour exactly, so every
  pre-existing test still passed unchanged — including two encoding deliberate
  intent (`Feb 29 monthly → Mar 29`, `Feb 28 yearly stays Feb 28`).
- Those two tests are also **why a month-end heuristic was rejected**: without a
  real anchor you can't distinguish "monthly on the 31st, clamped" from "monthly
  on the 30th", and guessing month-end mis-fires on a genuine 29th/30th schedule.
  Taylor picked the persisted-anchor option.
- New pure `deriveAnchorDay(dueDate)` and a **`recurrence_anchor_day`**
  frontmatter field, derived whenever `due_date` is written *without* an explicit
  anchor (so a manual reschedule redefines the schedule) and passed **explicitly**
  by `completeAndRecur` and `buildDuplicateInput` so a clamped occurrence never
  re-derives a wrong anchor — that re-derivation *is* the bug. Written only for
  recurring tasks; kept out of `TASK_FIELD_DEFINITIONS` because it's derived, not
  user-editable.
- Result: Jan 31 → Feb 28 → **Mar 31** → Apr 30 → May 31, stable over 12 months.
  Tasks predating the field fall back to their due date's own day. **+50 tests.**

**`AUDIT_2026-07.md` was an untracked second registry.** It held 🔴
pre-publication items that `BACKLOG.md` — the self-described "single live backlog
for all open work, every horizon" — didn't list at all. The repeat redesign that
RP-1 was nominally waiting on wasn't scheduled anywhere. All open items were
indexed into the backlog. *(Both files are now merged into `PROJECT.md`.)*

**Lint cleared + a real local gate (audit TD-2).** Lint had been failing with
**50 `no-mixed-spaces-and-tabs` errors** — up from 10 at audit time, because it
ran in neither CI nor the local gate. Every one was the same thing: a comment
**continuation** line indented with tabs *then* spaces to align prose under the
opening delimiter. Cleared them the way an earlier commit already had — a
continuation takes the opening line's tab depth and no spaces — which is
**comments only**: exactly 50 insertions / 50 deletions, no code, selector, or
markup change. Added **`npm run check`** (`lint && build && test`) so the three
gates run as one and this can't drift again.

---

## 2026-07-22 — Share/Sync payloads, detail-pane clipping, frontmatter types

**Share/Sync: TOON payload, notes policy, graph framing, per-item review.**
Started as "can we add TOON?" and became an evaluation first — TOON, YAML, NDJSON,
CSV/TSV, markdown table and minified JSON all measured against a real 100-task
export with a real tokenizer. Two findings drove the design:

1. **Note bodies were 62% of the export** (24,372 of 39,278 tokens) — a bigger
   lever than every format choice combined.
2. **TOON as-is saves 7%, not the advertised ~40%**, because its tabular form
   needs uniform keys and scalar cells, while the 'ai' export prunes empty fields
   and carries array fields. Filling the keys but keeping arrays measured **-0.5%**.

Shipped: a **`notesPolicy`** control (Full / First 200 chars / Omit) — **safety,
not sizing**, because a truncated body must never come back as a replacement or it
overwrites the real one with a fragment. **TOON as an export-only payload
format** — deliberately export-only, since a sparse reply can't be tabular and its
decoder hard-throws on a miscounted `[N]`, a 4-space indent, or an unquoted comma.
CSV/TSV were marginally smaller and rejected: no self-description, bespoke parser,
can't carry `meta`. **Graph framing** in every preset, telling the AI the export is
a dependency graph, not a flat list. **Per-item import review** — every plan bucket
flattened into keyed, rejectable rows.

Measured end-to-end through the shipped code on a 108-task vault: JSON+full
**50,821** tokens → TOON+full 43,243 (**-15%**) → JSON+omit 14,775 (**-71%**) →
TOON+omit 6,579 (**-87%**).

Earlier the same day: **message presets + packaging** (five presets over an
editable textarea; a **Copy as** control with One block / Two fields / JSON only),
**last-used memory**, and **notes + projects on import** — `notes` already worked
on creates while the meta claimed otherwise; `meta.projects` finally told the
receiving AI that `type: "project"` exists.

**Detail sidebar clipping fixed.** Narrowing the detail leaf to 300 px on a
1280 px viewport left its content 413 px wide, silently cut off by
`overflow-x: hidden`. Three separate "floors at min-content" causes:

1. The field grid's two-column → one-column collapse was gated on
   `@media (max-width: 768px)`, which reads the **viewport**, not the resizable
   pane — so labels rendered one character per line on desktop. Re-keyed to a
   **container query**, threshold **360 px** measured (not guessed) so the default
   440 px sidebar keeps two columns; the old media query kept as a
   pre-container-query fallback.
2. The P5 centering rule left the relationship tree at max-content, so one long
   task name sized the section to 527 px. The tree chips are `<button>`s
   inheriting app.css's `nowrap` — the **theme-specificity trap** — and now wrap.
3. `minmax(0, 1fr)` tracks + `min-width: 0` on grid and flex items.

Rig-swept by leaf width: **zero clipped elements from 220 px up** (was 31 at
300 px).

**Frontmatter type-handling audit.** Hardened the whole frontmatter → Task
boundary against Obsidian's **native property types** — retyping a property in the
Properties UI rewrites that field vault-wide, and every mismatch was **silent data
loss**:

- A Text-typed list (`labels: feature`) was dropped by an `Array.isArray` guard.
- A List-typed scalar (`area: [Work]` → Inbox; `status: [In Progress]` → reset to
  default; `name: [Ship it]` → empty) failed a `typeof === 'string'` check.
- `type` and `priority` were unchecked `as`-casts, so `type: [project]` made a
  project read as a task everywhere.
- Numeric/boolean fields were exact-type-only, so a quoted `"4"` reset a count.

Fixed with new pure coercion helpers including a closed-set
`toFrontmatterEnum` (exact-then-case-insensitive, so a hand-edited
`priority: high` now resolves). The **write side is deliberately unchanged** — the
plugin still writes canonical shapes, and Obsidian re-normalizes on its next
write. **+39 tests.**

**Graph: add a blocker/parent from a node.** Each node gained a **left-side `+`**
mirroring the right-side "add dependent". Implemented via a symmetric
`initialBlocks?: string[]` option — after the blocker is created it calls
`taskStore.addDependency(target, newTask)`, so `blocks` syncs through the
canonical write path, honouring the "blocks is always derived" convention.

---

## 2026-07-21 — Pomodoro drift; centralized filtering

- **Pomodoro backgrounding drift fixed.** `tick()` decremented by a fixed 1 s per
  `setInterval` firing, but browsers throttle intervals in backgrounded windows,
  so the countdown fell behind real time. Every running phase is now anchored to a
  **wall-clock instant** and each tick derives the remainder from `Date.now()`, so
  a starved interval catches up. Pause freezes; resume re-anchors. Note: if the
  machine sleeps through an entire focus phase, the phase is logged and advanced
  on the first wake tick rather than fast-forwarded through multiple phases.
- **Agenda date-range filter, then centralized the same day** (Taylor: *"try and
  centralize this sort of filtering logic and reuse it across views"*). New
  inclusive `on_or_after`/`on_or_before` operators — `before`/`after` were kept
  strictly exclusive because they're already relied on elsewhere with that
  meaning. The ad-hoc toolbar-filter logic moved into a pure, tested
  `boardFilters.ts`, mirroring the existing `boardQuery.ts` pattern. Widened from
  Agenda-only to List + Kanban + Agenda; Graph and Archive/Logbook excluded
  (relationship-first / `completed`-not-`due_date`).

---

## 2026-07-20 — Taylor's feedback batch (10 of 22 triaged and shipped)

Picked off the clearly headless-workable items; left taste-call (⚖) and
research-needed (🔎) items open.

- **List views** — Group-by/Sort-by toolbar controls for any list-rendered view,
  covering three separate asks **in one general mechanism rather than three
  special cases**. Today's filter gained an OR branch for the configured start
  status; Agenda's date-bucket grouping gained `activeStatusBucket` so an
  in-progress task reads as "today" regardless of due date *unless already
  overdue* (that stays the more urgent signal). New pure `taskReadiness.ts`
  stable-partitions Today so ready-to-work tasks float above blocked ones.
- **Dependency graph** — Independent lane shown by default; the "Ready now"
  highlight clears when you open the highlighted task; a completed dependency's
  edge renders muted green (investigation found edges weren't actually
  priority-coloured as reported — the signal was simply missing); the Projects
  popover gained a capture-phase click-outside listener.
- **Share/Sync** — the importer required a `name` on every entry even when a
  `ref` alone should suffice, contradicting the AI meta's own instructions — a
  real bug, now accepts ref-only entries. The AI export's meta now embeds this
  vault's configured statuses/priorities/areas/labels so a replying AI picks real
  values instead of inventing them.
- Also discovered the backlog's "relationships not imported" limit note was
  **stale** — relationship import had already shipped; corrected the doc.

---

## 2026-07-18/19 — Graph polish, colour model, Pomodoro expansion, Share/Sync

**GP1 — fullscreen expand modal.** The graph was near-useless in its cramped
in-board leaf on phones. Research first: the native pop-out
(`moveLeafToPopout`/`openPopoutLeaf`) is **desktop-only and throws on mobile**, so
it can't serve the mobile goal; the chosen mechanism is a **fullscreen `Modal`**,
which works on both. Opening a task closes the modal first so the detail drawer
doesn't sit behind it. Esc and the phone back gesture close it now that
`Modal implements HistoryHandler` in obsidian 1.13. Also bumped obsidian typings
1.12.3 → 1.13.1 (was resolving stale under `"latest"`).

**GP7 — Dependency and Timeline split into two rail views.** The in-view toggle is
gone; each view is locked to its `graphMode`. Because both use the same renderer,
switching rail entries keeps the same component instance and just updates the mode
through the existing reactive prop sync. Per-view persistence was free — the
active view id already rode on N2's `getState`/`setState`.

**GP8 — lane focus.** GP4's always-on swim-lane tint became on-demand: a lane's
tint shows only while active (hovered on desktop, or pinned by interaction). Other
lanes recede — **except** tasks connected to the active lane's dependency chain,
which stay in focus while their own lane gets a softer tint.

**GP5 — partly landed, partly backed out.** The `+` add-subshape shipped. A first
rev made the header body a pin toggle that grew the pinned lane to reveal its full
vertical title (block-flow + `height:auto`, since a flex column mis-measures a
vertical-writing-mode child's block size); Taylor felt it was *"not that nice…
come back and tune later,"* so both the pin-toggle and the grow were reverted.

**GP3 — project filter.** Hidden projects are removed *before* connectivity is
computed, so a satellite that only linked to a hidden project drops with it.

**Colour-model workshop → V2 "colour spine".** Status/area/label colours were
competing on cards. Baseline + 3 rig-rendered variants were shipped as a
self-contained artifact; Taylor picked **V2**. Shipped model: **identity colour
moves off the badges onto the card/row left edge**, keyed to the task's project
`area`, so the badge row stays monochrome. The list row uses an inset `box-shadow`
rather than a real border so row content stays aligned with group headings instead
of shifting 3 px. **The solid-red overdue slab and solid-green completed slab
soften to tints** — that date slab was the single loudest offender, out-shouting
the area it was supposed to sit under.

**P2-8 — overdue red softened, badge-only.** Overdue also painted the **whole task
name** red, which shouted when several piled up in a column. Chose badge-only; the
alternative (a red left edge) was rejected because the area-colour spine now owns
that edge and a red bar would fight it.

**Pomodoro expansion.** Untethered sessions (no task); an RFC-4180 **CSV session
log**; **"focus until X:XX"** via a pure planner that fills whole cycles plus a
shortened final focus so nothing runs past the target; a **dedicated pane**; a
desktop **status-bar countdown** (driven by subscribing to the existing 1/s
session tick — no second interval); and **log-partial-on-stop**, where stopping
mid-focus logs elapsed minutes as a partial that adds to `focused_minutes` and
writes a CSV row but does **not** bump `pomodoro_count` — a stopped session isn't
a completed pomodoro.

**Share/Sync shipped** (JSON import/export). Export: mode toggle + toggle-chip
filters + live count + copy/save. Import: paste → preview → apply, matching by
(type, case-insensitive name), with only set/change semantics — **never clear from
an omitted value**.

**Docs reconcile.** Removed the backlog/roadmap coverage seam; BACKLOG became the
single all-horizons registry with a new `Later` tier, and ROADMAP was demoted to a
dated journal. *(Both since merged into `PROJECT.md` and this file.)*

---

## 2026-07-04 → 2026-07-12 — Bugfixes, Autopilot A–I, native workspace

**Autopilot batches A–I** (an unattended execution queue; each session ran exactly
one batch then stopped, with a driver script starting the next):

- **A** — detail-pane centering + top/bottom actions + native `addAction` header
  buttons on all three leaves.
- **B/C** — kanban collapsed one-line header, inset selected-row highlight, and a
  conservative list-row visual pass.
- **D/E** — jump-to-task fuzzy switcher, protocol `action=jump` + new-task prefill
  + `PROTOCOL.md`, view-state persistence via `getState`/`setState`, and a richer
  status bar.
- **G** — graph pinch-zoom + touch targets; zoom-edge detach fixed (root cause was
  `.tt-graph-stage min-width`).
- **H** — `API_DESIGN.md` + Taylor's decisions on its five open questions.
- **I** — the C2 layout workshop; Taylor greenlit **V1 Compact + F1/F4/F5**
  (satellite unassigned lanes), which landed.

**Bugfix report #1–#13** (Taylor's 2026-07-04 pass): the detail pane now derives
its task from the store (fixing "Task Not Found" on create) and `TaskWriter.update`
applies an optimistic in-memory patch so edits propagate without waiting on a
metadata rescan; selected rows use an accent tint distinct from hover grey; a
universal `holidays` list + per-area workweek toggle threaded through the
working-day math; graph tooltips moved from native `title=` to `aria-label` (no OS
tooltip during pan/zoom); clicking a graph node pins its chain highlight.

**Native three-pane workspace (N1–N6)** — rail / board / detail render as
workspace leaves with native header buttons, layout persistence, a fuzzy switcher,
protocol handling, and a status bar.

---

## 2026-04 → 2026-05 — Foundations (Streams D–K, Phases 1–7)

Condensed; full detail in git.

- **Phases 1–4** — task store over the vault API, list view, create/edit modal,
  detail panel; kanban, mobile layouts, search/filter; ID collision-safe creation,
  relationship safeguards, configurable categories, lint + store tests; dependency
  graph, due-date reminders, quick actions; derived `is_complete`/`is_inbox`,
  delete confirm, `status_changed` + stale-progress tracking, task duplication.
- **Phase 6 — data model + smart lists** — `area` replaced `category`, `labels[]`
  replaced `task_type`, a shared query engine (`filter`/`sort`/`group`/`limit`/
  `search`), agenda date buckets moved into shared grouping, persisted Smart Lists
  with a Builder + JSON query editor.
- **Phase 7 — archive infrastructure** — `ArchiveService`, auto-archive, archive
  view, logbook, migration command.
- **Streams D–G** — kanban card fields + column collapse; multi-select batch ops +
  keyboard shortcuts; graph lane sidebar headers + accessibility; reminder snooze
  + per-task override.
- **Stream H** — component test coverage and `BoardStateService` extraction.
- **Stream I** — the capture/promote pipeline: pure parsers (checkbox, emoji
  fields, filename dates), capture-source configuration with auto-detection, a
  pure `fileScanner` + `ScanEngine`, promote + completion-sync (so completing a
  promoted task updates the `[ ]`/`[x]` in its source line), and one-shot bulk
  import.
- **Stream J** — boundary hardening, constants extraction, `ReminderService`
  decomposition, a performance slice (bounded concurrency + an O(1) `getByPath`
  index), a DRY slice, and type-safety cleanup removing unsafe casts from
  `main.ts`.
- **Major decompositions** — `TaskStore` 900 → 596 lines (extracting
  `TaskMigrations`, `TaskRelationships`, `TaskWriter`); `settings.ts` 1869 → a
  35-line re-export shim; `TaskDetail.svelte` 1381 → 721 lines.

Test-count trajectory: 553 (2026-05-14) → 961 → 1060 → 1114 → 1241 → 1261 →
1436 → 1511 → 1616 → 1645 → **1705**.

---

## Closed sweeps

These ran as their own task files and are all fully closed. Summarized here;
originals in git.

| Sweep | Scope | Outcome |
| --- | --- | --- |
| **Audit Sweep 2** (2026-07-02) | Date handling in dependency chains, interface consistency across views, DRY/SOLID cleanups (A1–A6, B1–B3, C1–C6, D1–D7) | ✅ complete |
| **Design & Style Audit** (2026-07-02) | P0-1…P0-6, P1-1…P1-6, P2-1…P2-7 — the design-system overhaul that produced the token set and shared primitives | ✅ complete; P2-8 closed 2026-07-19 |
| **Bugfix report** (2026-07-04) | #1–#13 from Taylor's pass | ✅ #1–#8, #10, #12, #13 shipped; #9/#11 carried into Autopilot G and I |
| **UI Polish + Settings overhaul** | P1–P7, C1, C2 | ✅ complete |
| **Native Obsidian integration** | N1–N6 | ✅ complete; N3 (public API) and N7 (Bases) remain gated on Taylor |
| **Autopilot** | The A–I unattended batch queue | ✅ complete 2026-07-09 |
| **Graph Polish** | GP1–GP8 | ✅ GP1/GP2/GP3/GP4/GP6/GP7/GP8 landed; GP5 partly (see `PROJECT.md`) |
| **Graph layout C2 workshop** | Density/layout variant study | ✅ V1 Compact + F1/F4/F5 greenlit and landed; **C2-F2 still open** — pulling source-only nodes rightward changes what a column *means* and can perturb the 0-crossing layout |
| **Modal & detail exploration** (2026-05-19) | Mapped create/edit modal and detail-pane components, fields, and inconsistencies | ✅ fed the UI polish sweep |
