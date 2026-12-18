# TTasks

Task management for [Obsidian](https://obsidian.md) with kanban, dependency
tracking, an agenda, and a dependency graph — stored as plain markdown
frontmatter.

TTasks exists to replace a patchwork of QuickAdd + Meta Bind + Dataview with one
cohesive plugin, without giving up the thing that makes Obsidian worth using:
**your data stays plain, readable markdown.** Every task is a normal note with
normal frontmatter. Disable the plugin and you still have a folder of readable
files — no proprietary database, no lock-in.

> **Status: early.** Versions are `0.x` and TTasks is **not** in Obsidian's
> community plugin list. Install it via BRAT if you want to follow along.
>
> **Upgrading from a version before the `ttask_*` properties?** Your notes need a
> one-time conversion — see [Migrating to `ttask_*` properties](#migrating-to-ttask_-properties).

![The task list](docs/screenshots/list-dark.png)

*Screenshots use fictional sample data, not a real vault.*

## What makes it different

Most task plugins model a flat list with dates. TTasks models **work that depends
on other work**:

- **Dependency tracking** — `depends_on` / `blocks`, maintained as a real forward
  and reverse index, with cycle detection.
- **A dependency graph** — an interactive, pannable/zoomable view with project
  swim-lanes, a "ready now" highlight, and chain tracing, so you can see what's
  genuinely unblocked rather than what merely has the earliest date.
- **Blocker visibility** — blocked tasks are surfaced, not buried, and blocked
  status propagates along the dependency chain (derived, never written).
- **Realistic planning** — a Today list ordered so ready-to-work tasks float
  above blocked ones, plus a working-day calendar with holidays and per-area
  workweeks.

### The dependency graph

Project swim-lanes, dependency edges, cycle detection, and a "ready now" filter —
so you can see what's genuinely unblocked. Dependencies cross project boundaries.

![The dependency graph](docs/screenshots/graph-dark.png)

### Kanban, agenda, and detail

Blocked and held state propagates along the chain, shown as an **upstream** badge
on everything downstream, so a task waiting three hops back still reads as
blocked.

![Kanban board](docs/screenshots/kanban-dark.png)

![Agenda](docs/screenshots/agenda-dark.png)

![Task detail](docs/screenshots/detail-dark.png)

### Mobile

<img src="docs/screenshots/mobile-list-dark.png" width="320" alt="The task list on a phone">

## Features

**Views** — List, Inbox, Today, Blocked, Kanban, Forecast, Dependencies,
Timeline (Gantt-style), and Logbook (finished work, archived or not). Plus
**Smart Lists**: saved custom queries built in a visual editor or raw JSON.

**Task management** — create/edit modals, a detail pane, task duplication, batch
operations, multi-select, keyboard navigation, and quick actions (desktop
commands plus a mobile hold menu).

**Search** — the search box matches task names and notes, and also matches a
task's **hash** — the `a1b2c3` prefix of its filename, which is the one piece of
identity that survives a rename. Paste a hash and it just works; prefix it with
`#` (`#a1b2`) to match the hash *only*, ignoring names and notes. The same
grammar works in the "Jump to task" switcher.

**Dates & recurrence** — start/due dates, estimated days, `status_changed`
tracking, reminders with snooze and per-task overrides, and recurring tasks with
correct month-end behaviour (a "31st of the month" schedule stays on the 31st
instead of collapsing onto February's day).

**Pomodoro** — a native focus timer (no external dependency, works on mobile):
per-task or untethered sessions, a dedicated pane, a desktop status-bar
countdown, "focus until 3:30pm" planning, and an appendable CSV session log.

**Share / Sync** — export a filtered subset of tasks as JSON or TOON to paste
into an AI assistant, with message presets and a notes policy; then paste the
reply back and review a per-item bulk-edit summary before applying it.

**Command line and URLs** — with Obsidian's CLI turned on (desktop, Obsidian
1.12.7+), `obsidian ttasks:list`, `ttasks:show` and `ttasks:export` give scripts
and AI agents the same task data as JSON. See [`CLI.md`](CLI.md). The
`obsidian://ttasks` URLs in [`PROTOCOL.md`](PROTOCOL.md) open the board, a task,
or the create modal from other apps.

**Capture** — scan daily notes and other configured sources for `- [ ]`
checkboxes and promote them into real tasks, keeping the source line in sync when
you complete them.

**Mobile** — first-class. `isDesktopOnly: false`; layouts, hit targets, and the
graph are all built for a phone.

## Install

TTasks is not in the community plugin list. Use
[BRAT](https://github.com/TfTHacker/obsidian42-brat):

1. Install and enable BRAT from Community Plugins.
2. **BRAT → Add Beta Plugin** → `TWDickson/ttasks`.
3. Enable **TTasks** in Community Plugins.

Or install manually: download `main.js`, `manifest.json`, and `styles.css` from
the [latest release](https://github.com/TWDickson/ttasks/releases/latest) into
`<vault>/.obsidian/plugins/ttasks/`, then reload Obsidian.

Requires Obsidian **1.8.7** or newer.

## Getting started

1. Open settings and set the **tasks folder** — every task and project note lives
   there.
2. Run **TTasks: Open board** (or click the ribbon icon).
3. Run **TTasks: New task**. Set an area, a due date, and — the interesting part —
   what it depends on.

Useful commands: `Open board`, `Bring TTasks to the front`, `New task`, `New project`, `Jump to task`,
`Insert task link`, `Duplicate task`, `Share / Sync`, `Start Pomodoro`,
`Focus until a time…`, `Open Pomodoro pane`.

## Data model

Each task is a note named `{6hex}-{slug}.md`. Everything structured lives in
frontmatter; the body is yours.

```yaml
---
ttask_type: task
ttask_name: "Ship the release workflow"
cssclasses: [ttask]
ttask_area: Work
ttask_status: In Progress
ttask_priority: High
ttask_labels:
  - feature
ttask_parent_task: '[[Tasks/a1b2c3-infra|Infrastructure]]'
ttask_depends_on:
  - '[[Tasks/d4e5f6-ci-workflow|CI workflow]]'
ttask_start_date: '2026-08-01'
ttask_due_date: '2026-08-08'
ttask_estimated_days: 2
ttask_created: '2026-07-28'
ttask_status_changed: '2026-08-01'
ttask_repeat_every: 1
ttask_repeat_unit: month
ttask_repeat_monthday: 8
---

Free-form notes go here. The plugin renders all structured UI on top.
```

- **Every property is prefixed `ttask_`**, so TTasks doesn't crowd Obsidian's
  property suggestions or collide with other plugins' `status` / `type` / `name`.
  (`cssclasses` is Obsidian's own and stays as it is.)
- **Only five keys are always present** (`ttask_type`, `ttask_name`,
  `ttask_status`, `ttask_created`, `ttask_status_changed`). Everything else is written when it has a value and removed
  when it's cleared, so a bare task is a handful of lines. To set an absent field
  by hand, add the property in Obsidian's Properties panel.
- **`ttask_type`** is `task` or `project`; a project groups tasks via
  `ttask_parent_task`.
- **`ttask_depends_on`** is what you edit. What a task *unblocks* is its reverse
  index, worked out by the plugin on load and never written to the note.
- **Repeats** are a small group of `ttask_repeat_*` keys — `every` + `unit`
  (`day` / `week` / `month` / `year`), plus optional `weekdays`, `monthday`
  (a number or `last`), `month`, `nth` + `nth_target` ("first working day"),
  `basis: completion`, `roll`, `until` and `count`. The task pane offers the
  common presets and a **Custom…** builder for the rest, with a preview of the
  next dates. A hand-edited combination that doesn't make sense is ignored with a
  warning on the task, never guessed at.
- Wiki-links are stored with aliases (`[[path|Name]]`) so they read as human names
  in Obsidian's own link views and graph.
- **Statuses, priorities, areas, and labels are configurable** in settings. The
  defaults are Planned / In Progress / Future / Hold / Blocked / Cancelled / Completed.
  *Planned* is work you intend to do; *Future* is someday, with nothing expected yet.

### Recommended property types

Obsidian guesses a property's type the first time it sees it and remembers the
guess for the whole vault (in `.obsidian/types.json`). TTasks reads its values
the same way whatever type is set, so this only affects how the Properties panel
and Bases show and edit them. To change one, click the property's icon in the
Properties panel and pick **Property type**.

| Type | Properties |
| --- | --- |
| **Text** | `ttask_type`, `ttask_name`, `ttask_area`, `ttask_status`, `ttask_priority`, `ttask_parent_task`, `ttask_blocked_reason`, `ttask_assigned_to`, `ttask_source`, `ttask_due_time`, `ttask_reminder_override`, `ttask_repeat_of`, `ttask_repeat_unit`, `ttask_repeat_monthday`¹, `ttask_repeat_nth_target`, `ttask_repeat_basis`, `ttask_repeat_roll` |
| **List** | `ttask_labels`, `ttask_depends_on`, `ttask_holiday_dates`, `ttask_repeat_weekdays`, `ttask_status_history`, `ttask_archive_history` |
| **Date** | `ttask_created`, `ttask_status_changed`, `ttask_start_date`, `ttask_due_date`, `ttask_check_back`, `ttask_completed`, `ttask_repeat_until` |
| **Number** | `ttask_estimated_days`, `ttask_pomodoro_count`, `ttask_focused_minutes`, `ttask_repeat_every`, `ttask_repeat_month`, `ttask_repeat_nth`, `ttask_repeat_count` |
| **Checkbox** | `ttask_workweek_only` |

¹ Text, not Number: it can hold `last`.

- **Use Date, not Date & time**, for the date properties. TTasks keeps only the
  calendar day either way, but a Date & time picker invites a time that is then
  thrown away. A due time goes in `ttask_due_time` (`HH:MM`).
- The two histories are lists of text the plugin adds to, one line per change,
  keeping the latest 50. Archive entries from before 0.2.18 become text the next
  time that note is archived or restored.
- To set them all at once, close Obsidian everywhere (it rewrites the file while
  it runs) and run `node Scripts/set-property-types.mjs "<vault>"` to see the
  changes, then add `--apply` to write them. It keeps a `types.json.bak`.
- If you used a version before 0.2.1, `types.json` may still list the old
  unprefixed names (`status`, `due_date`, …). They're harmless, and the dry run
  lists them. `--prune` removes them, but only use it if no other notes in the
  vault have properties with those names.

### Migrating to `ttask_*` properties

Versions before 0.2.1 wrote unprefixed properties (`type`, `name`,
`status`, …). The plugin no longer reads those, so convert your notes once with
the one-shot script, which lives in the **`0.2.2` tag** (removed from `main`
once converted). It is a **dry run unless you pass `--apply`**, backs up every
note it changes, checks each one after writing, and is safe to run again.

```sh
git checkout 0.2.2 && npm ci   # the script needs the `yaml` dev dependency
# With Obsidian closed on every device:
node Scripts/migrate-prefixed-schema.mjs "<vault>/<tasks folder>" "<vault>/<archive folder>"          # look first
node Scripts/migrate-prefixed-schema.mjs "<vault>/<tasks folder>" "<vault>/<archive folder>" --apply  # then convert
```

If you open an unconverted vault with the new version, TTasks shows a notice
explaining why the board is empty and **pauses editing** until the notes are
converted, so old- and new-format notes never get mixed. Afterwards, update any
templates or Bases views of your own that refer to the old property names.

### A note on dates

Date fields are **local calendar dates**, not timestamps — `due_date: 2026-08-08`
means that calendar day wherever you are, which is what "due Saturday" actually
means to a person. The tradeoff: if you **travel across timezones**, a date does
not shift with you, and "today" is your device's current local day. This is
deliberate, and internal date arithmetic is done in UTC to keep it free of DST
artifacts.

## Settings

Tasks folder · statuses, priorities, areas, and labels (all user-defined, with
colours) · completion and start statuses · working calendar (holidays, per-area
workweeks) · reminders · archive and auto-archive · kanban card fields · capture
sources · Pomodoro (durations, long-break interval, auto-start, CSV log) ·
Share/Sync defaults.

## Development

```sh
npm ci
npm run dev     # watch build
npm run check   # lint + build (incl. tsc --noEmit) + test — the full gate
```

Requires **Node ≥ 22** (`.nvmrc` pins 24; CI runs a 22 + 24 matrix).

There's a **visual test rig** that renders the real components against Obsidian's
actual `app.css` and a community theme, so UI changes can be checked without
launching Obsidian:

```sh
npm run rig:sync-css   # fetch Obsidian + theme CSS (from GitHub; no install needed)
npm run rig            # localhost:5199
npm run rig:shots      # desktop/mobile x dark/light screenshot matrix
```

See `CLAUDE.md` for conventions and architecture rules, `PROJECT.md` for what's
open, and `test-rig/README.md` for the rig.

## Licence

[GPL-3.0-or-later](LICENSE).
