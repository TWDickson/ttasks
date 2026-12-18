/**
 * The English UI strings — the single place to change the plugin's wording.
 *
 * Grouped by surface, then by control. A `{name}` placeholder is a parameter:
 * `t()` makes the caller supply every one the message names (a missing or
 * misspelled one is a type error), so a message and its call sites can't drift.
 *
 * Only **UI wording** belongs here. User data — status, priority, area and label
 * names — is shown exactly as configured and never passes through `t()`:
 * translating it would change what's written to the notes.
 */
export const en = {
	filter: {
		/** Trigger's accessible name with nothing selected. */
		filterBy: 'Filter by {label}',
		/** Trigger's accessible name with a selection: "Status: Active, Hold". */
		selection: '{label}: {values}',
		clear: 'Clear {label}',
	},
	graph: {
		projectFilter: {
			pill: 'Projects',
			all: 'All',
			hidden: '{count} hidden',
			title: 'Show projects',
			showAll: 'Show all',
		},
		/** Scrolls to a project's lane; unlike the filter, it hides nothing. */
		jump: { pill: 'Go to project' },
		/** Back to the top left at fit width. */
		recenter: 'Recenter',
		/** Following an inherited "Hold upstream" badge to the task causing it. */
		cause: {
			/** Appended to the badge's own tooltip. */
			badgeTitle: '{reason}. Click to go to it.',
			waiting: '“{name}” is waiting on “{cause}”',
			/** The cause is filtered off the graph, so its details open instead. */
			hidden: '“{name}” is waiting on “{cause}”, which isn’t on the graph',
			position: '{index} of {count}',
			back: 'Back',
			next: 'Next',
			close: 'Dismiss',
		},
		/** The hover controls on a card: the `+` handles, the move grip, break-link. */
		handle: {
			addBefore: 'New task before “{name}”',
			addAfter: 'New task after “{name}”',
			/** Tooltip on both `+` handles. */
			hint: 'Click for a new task, or drag onto a card to link it',
			move: 'Drag to move “{name}”',
			unlink: 'Remove link: “{dependent}” waits on “{blocker}”',
		},
		/** The live label next to the pointer while dragging. */
		drop: {
			/** Dragged from a card's left `+`: the target becomes its blocker. */
			linkBefore: '“{target}” must finish first',
			/** Dragged from a card's right `+`: the target waits on it. */
			linkAfter: '“{target}” waits on this',
			insertBefore: 'Insert before “{target}”',
			moveToLane: 'Move to {lane}',
			refused: {
				cycle: 'Would create a dependency loop',
				exists: 'Already linked',
				self: 'Same task',
				noop: 'Already here',
				'not-task': 'Not a task',
			},
		},
		notice: {
			linked: 'TTasks: “{dependent}” now waits on “{blocker}”',
			unlinked: 'TTasks: “{dependent}” no longer waits on “{blocker}”',
			inserted: 'TTasks: moved “{name}” before “{target}”',
			moved: 'TTasks: moved “{name}” to {lane}',
			refused: 'TTasks: not changed. {reason}',
			failed: 'TTasks: graph edit failed. {error}',
		},
	},
	detail: {
		/** `blocked_reason`, shown for the blocked and hold statuses. */
		reasonLabel: 'Reason',
		checkBackLabel: 'Check back',
		/** Under the projected schedule, when the chain can't meet the due date. */
		projectedNote: 'worked out from today, dependencies and estimate',
		projectedTentative: 'tentative: if the parked work were picked up today',
		atRiskNote: 'earliest finish {date}, after the due date',
		/** Dated updates, kept in the note under "## Updates" (that heading isn't translated). */
		updates: 'Updates',
		updatePlaceholder: 'What happened?',
		addUpdate: 'Add update',
		showAllUpdates: 'Show all {count}',
		showFewerUpdates: 'Show fewer',
		updateFailed: 'TTasks: could not add the update. Check vault permissions or disk space.',
		statusHistory: 'Status history ({count})',
	},
	/** Guided catch-up (design decided 2026-12-09). Decisions are staged until Apply. */
	bringToFront: {
		command: 'Bring TTasks to the front',
		action: 'Bring TTasks panes to the front',
	},
	catchUp: {
		title: 'Catch up',
		command: 'Catch up on slipped tasks',
		progress: '{current} of {total}',
		left: '{left} of {total} left',
		reviewed: '{total} reviewed',
		several: 'Decide several at once',
		oneAtATime: 'One at a time',
		tickSome: 'Tick the tasks to decide, or a project for all of its tasks.',
		ticked: '{count} ticked.',
		unchanged: '{count} stayed in the list: that choice changes nothing for them.',
		row: {
			finished: 'Looks finished',
			stale: 'In progress {days} days',
		},
		/** Shown while the staged dates leave a chain impossible. */
		conflict: 'At risk with these choices: {names}. What they wait on finishes too late for their date.',
		conflictMore: 'At risk with these choices: {names} and {count} more. What they wait on finishes too late for their date.',
		hint: 'Slipped dates, stale In progress, and work that looks finished. One project at a time, upstream first, so a new date reaches the chain before its dependents.',
		noProject: 'No project',
		position: '{project} · {current} of {total}',
		empty: 'Nothing to catch up on.',
		reason: {
			due: 'Due {date}',
			projected: 'Planned to finish {date}',
			late: '{days} days late',
			lateOne: '1 day late',
			stale: 'In progress for {days} days. Still in progress?',
			finished: 'Everything that waited on it is done. Finished but never ticked?',
			waiting: '{count} open tasks wait on this. A new date moves their projections too.',
			waitingOne: '1 open task waits on this. A new date moves its projection too.',
		},
		alreadyDone: 'Already finished?',
		markDone: 'Mark done',
		newDate: 'New date',
		/** Under the date buttons, when a task on offer has no due date to move. */
		startNote: 'Work with no due date that hasn’t started gets this as its start date (not before), so due dates stay real deadlines.',
		tomorrow: 'Tomorrow',
		nextMonday: 'Next Monday',
		inTwoWeeks: 'In 2 weeks',
		pickDate: 'Pick a date',
		setDate: 'Set',
		park: 'Or park it',
		clearDate: 'Clear date',
		otherStatus: 'Other status…',
		skip: 'Skip',
		undo: 'Undo last',
		discard: 'Close without saving',
		apply: 'Apply {count} changes',
		applyOne: 'Apply 1 change',
		finished: 'All caught up',
		finishedHint: 'Nothing is saved until you press Apply.',
		log: 'This pass',
		logEmpty: 'Nothing decided yet.',
		logBatch: '{count} tasks: {names}',
		decision: {
			done: 'Done',
			due: 'Due {date}',
			start: 'Not before {date}',
			date: 'New date {date}',
			clear: 'Date cleared',
			skip: 'Skipped',
		},
		notice: {
			applied: 'TTasks: caught up {count} tasks',
			failed: 'TTasks: {count} changes couldn’t be saved',
		},
	},
	query: {
		field: {
			/** Complete, or in the cancelled status. */
			isClosed: 'Is closed (done or cancelled)',
		},
	},
	settings: {
		cancelledStatus: {
			name: 'Cancelled status',
			desc: 'Tasks with this status are closed without being done: hidden by default, never due, and not holding up what depends on them.',
			none: '— none —',
		},
	},
	timeline: {
		note: 'Dates are the earliest finish, worked out from today; they don’t account for how much you can do at once. The Underdefined track has tasks with no estimate, one day each. Faded bars are parked work.',
		empty: 'No scheduled tasks. Give a task a date, an estimate or a dependency to see it here.',
		/** Accessible name of a parked task's bar. */
		tentativeBar: '{name} — {start} to {end} (tentative)',
	},
	list: {
		showMore: 'Show more ({count} left)',
	},
	/** The built-in Logbook: finished work, archived or not (combined 2026-12-16). */
	logbook: {
		empty: 'No finished tasks to show.',
		archived: 'Archived',
		archivedTitle: 'In the archive folder. Click to open the note.',
		restore: 'Restore',
		restoreLabel: 'Restore “{name}” from the archive',
		showBoard: 'Show as board',
		showList: 'Show as list',
		toggleTitle: 'Archived tasks appear in the list only',
		loadFailed: 'TTasks: could not read the archive folder',
		group: {
			today: 'Today',
			yesterday: 'Yesterday',
			lastSevenDays: 'Last 7 days',
			noDate: 'No completion date',
		},
	},
	/** The built-in Forecast view (was Agenda; renamed 2026-12-09). */
	forecast: {
		empty: 'Nothing scheduled ahead.',
		overdue: '{count} overdue',
		overdueHint: 'Folded away so they don’t bury what’s ahead.',
		triage: 'Triage',
		today: 'Today · {count}',
		todayHint: 'In progress and due today live in the Today view.',
		openToday: 'Open Today',
		later: 'Later · {count}',
		noDate: 'No date · {count}',
		noDateHint: 'Not scheduled, so not on the forecast. Ready ones appear in Today’s Next up.',
		show: 'Show',
		hide: 'Hide',
	},
	/** The Today view (design decided 2026-12-09). */
	today: {
		empty: 'Nothing on for today.',
		emptyHint: 'No tasks are in progress, due, or ready to pick up.',
		summary: '{inProgress} in progress · {due} due today · {overdue} overdue',
		catchUp: 'Catch up on {count} slipped',
		section: {
			projects: 'Open projects',
			inProgress: 'In progress',
			due: 'Due',
			overdue: 'Overdue',
			dueToday: 'Due today',
			checkBack: 'Check back',
			nextUp: 'Next up',
		},
		nextUpCount: '{shown} of {ready} ready',
		start: 'Start',
		startLabel: 'Start “{name}”',
		checkBackHint: 'Parked work you asked to look at again by today. Move the date, or pick the work back up.',
		nextUpHint: 'Ready to start: dated first, then by priority and what it unblocks.',
		showAllOverdue: 'Show all {count}',
		showFewerOverdue: 'Show fewer',
		project: {
			progress: '{done} of {total} done',
			next: 'Next up',
			noneReady: 'Nothing ready to start',
			open: 'Open project',
			close: 'Close',
			catchUp: 'Catch up on these',
			/** "Website relaunch · 2 overdue" */
			focusTitle: '{project} · {flag}',
			flag: {
				overdue: '{count} overdue',
				blocked: '{count} blocked',
				'at-risk': '{count} at risk',
				held: '{count} on hold',
				'in-progress': '{count} in progress',
			},
		},
	},
	dates: {
		/** `~date` badge: a task with no due date, dated by its dependency chain. */
		projectedTitle: 'Projected finish, worked out from today, its dependencies and estimate',
		/** The same badge on parked work (Blocked, on Hold, Future, or behind one). */
		tentativeTitle: 'Tentative: when this would finish if the parked work were picked up today',
		/** Badge on a task whose explicit due date its chain or estimate can't meet.
		 *  The task stays listed under its due date (decided 2026-12-08). */
		atRisk: 'At risk',
		atRiskTitle: 'At risk: earliest finish {date}, after the due date.',
		/** Badge on parked work: `check_back`. */
		checkBack: 'Check back {date}',
		checkBackTitle: 'When to look at this parked work again. It doesn’t change the schedule.',
	},
	contextMenu: {
		/** A new task this one waits on, so it comes before it in the chain. */
		createBefore: 'New task before this',
		/** A new task that waits on this one. */
		createAfter: 'New task after this',
		/** Copies the 6-hex id from the filename — what the CLI and `obsidian://ttasks` take. */
		copyId: 'Copy task ID',
		copiedId: 'TTasks: copied task ID {id}',
		copyFailed: 'TTasks: could not copy to the clipboard',
	},
	relationships: {
		/** Heading over every `depends_on` entry, finished or not. "Blocked by" is
		 *  kept for the pill that counts the open ones (feedback 2026-12-08). */
		dependsOn: 'Depends on',
		dependsOnHint: 'These must finish before this task can start',
		treeDependsOn: '↑ Depends on',
		dependencyDone: 'Finished',
		removeDependency: 'Remove dependency',
		/** Groups in the detail pane's "Add a dependency" picker. */
		picker: {
			placeholder: '+ Add a dependency…',
			ariaLabel: 'Add a dependency',
			/** A project group whose project record isn't loaded (never a path-derived name). */
			unknownProject: 'Other project',
			sameProject: 'This project',
			noProject: 'No project',
			done: 'Done',
		},
	},
} as const;
