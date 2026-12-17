import type { Task } from '../../types';
import { isIsoDateString } from '../../utils/dateUtils';
import { isClosed } from '../../utils/taskClosed';
import { addDays, formatDateISO, isWeekend, parseIsoDate } from './graphTimeline';
import { normalizeTaskPath, resolveOwningProjectPath, dedupePaths } from './taskGraph';

// ---------------------------------------------------------------------------
// Working calendar types
// ---------------------------------------------------------------------------

export interface WorkingCalendar {
	workweekOnly: boolean;
	holidayDates: Set<string>;
	/** Recurring holidays as MM-DD, matched against any year. */
	recurringHolidays: Set<string>;
}

/**
 * Universal working-calendar configuration resolved from plugin settings.
 * Holidays are a single vault-wide list; whether a task actually skips
 * weekends/holidays is decided per area via `areaWorkweek`. Kept Obsidian-free
 * so this module stays a pure dependency of the graph/timeline layers.
 */
export interface CalendarConfig {
	/** Universal one-off holiday dates (YYYY-MM-DD). */
	holidays: string[];
	/** Universal recurring holidays as MM-DD, matched against any year. */
	recurringHolidays?: string[];
	/** Per-area "skip weekends & holidays" toggle. Areas absent fall back to
	 *  legacy per-task/project `workweek_only`. */
	areaWorkweek: Record<string, boolean>;
}

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

export interface ResolvedTaskDate {
	start: Date;
	end: Date;
	/** True when the start was worked out (from the chain, or from today) rather
	 *  than set by the user. The timeline draws these bars differently. */
	isInferred: boolean;
	/** The task, or something upstream of it, is Blocked, on Hold or Future. The
	 *  dates then mean "if this were unparked today". */
	tentative: boolean;
	/** Set on an unfinished task that can't meet its explicit due date: the
	 *  earliest it can finish. `end` carries the same date so dependents plan from
	 *  the realistic finish, while views keep listing the task under its explicit
	 *  due date ("At risk"). */
	atRiskFinish?: Date;
	/** Set on an unfinished task that nothing is holding up and that has no due
	 *  date, when its original plan has already run out: the finish that plan
	 *  gave. Projections restart from today, so this is the only trace of the slip. */
	slippedFrom?: Date;
	/** What the start follows from. Absent on finished work. */
	startSetBy?: StartSetBy;
}

/**
 * Why unfinished work starts when it does:
 * - `chain`: the day after the latest of its dependencies; `paths` are the
 *   dependencies that finish last, so the ones to chase.
 * - `start_date`: its own "not before" date. `today`: nothing holds it back.
 * - `due_date`: counted back from its deadline. `started`: it has begun.
 */
export type StartSetBy =
	| { kind: 'chain'; paths: string[] }
	| { kind: 'start_date' | 'today' | 'due_date' | 'started' };

/** The status names the schedule depends on (`StatusPolicy`). */
export interface ScheduleStatuses {
	startStatus: string | null;
	blockStatus: string | null;
	holdStatus: string | null;
	futureStatus: string | null;
}

export interface ResolveTaskDatesOptions {
	/** Local calendar date, YYYY-MM-DD. Unfinished work is never planned before it. */
	today: string;
	statuses?: ScheduleStatuses;
	/** Universal calendar config (holidays + per-area workweek toggle). When
	 *  omitted, only legacy per-task/project fields drive the calendar. */
	calendarConfig?: CalendarConfig;
}

// ---------------------------------------------------------------------------
// Private helpers
// ---------------------------------------------------------------------------

function parseHolidayDates(value: unknown): string[] {
	if (!Array.isArray(value)) return [];
	return value.filter(isIsoDateString);
}

function parseRecurringHolidays(value: unknown): string[] {
	if (!Array.isArray(value)) return [];
	return value.filter((entry): entry is string => typeof entry === 'string' && /^\d{2}-\d{2}$/.test(entry));
}

function isNonWorkingDay(date: Date, calendar: WorkingCalendar): boolean {
	const iso = formatDateISO(date);
	if (calendar.holidayDates.has(iso)) return true;
	if (calendar.recurringHolidays.has(iso.slice(5))) return true;
	if (!calendar.workweekOnly) return false;
	return isWeekend(date);
}

export function addCalendarDays(date: Date, days: number, calendar: WorkingCalendar): Date {
	if (days === 0) return addDays(date, days);
	if (!calendar.workweekOnly && calendar.holidayDates.size === 0 && calendar.recurringHolidays.size === 0) return addDays(date, days);

	let cursor = new Date(date.getTime());
	let remaining = Math.abs(days);
	const step = days > 0 ? 1 : -1;

	while (remaining > 0) {
		cursor = addDays(cursor, step);
		if (isNonWorkingDay(cursor, calendar)) continue;
		remaining -= 1;
	}

	return cursor;
}

export function createWorkingCalendarResolver(
	tasks: Task[],
	options?: { allTasks?: Task[]; calendarConfig?: CalendarConfig },
): (task: Task) => WorkingCalendar {
	const allTasks = options?.allTasks ?? tasks;
	const allTaskByPath = new Map(allTasks.map((task) => [task.path, task]));

	// Universal config from settings (holidays + per-area skip toggle).
	const universalHolidays = parseHolidayDates(options?.calendarConfig?.holidays);
	const universalRecurringHolidays = parseRecurringHolidays(options?.calendarConfig?.recurringHolidays);
	const areaWorkweek = options?.calendarConfig?.areaWorkweek ?? {};

	// Legacy per-project fields, kept for notes not yet migrated to the
	// area-driven model.
	const projectCalendarByPath = new Map<string, WorkingCalendar>();
	for (const candidate of allTasks) {
		if (candidate.type !== 'project') continue;
		projectCalendarByPath.set(candidate.path, {
			workweekOnly: candidate.workweek_only === true,
			holidayDates: new Set(parseHolidayDates(candidate.holiday_dates)),
			recurringHolidays: new Set<string>(),
		});
	}

	// A calendar that skips nothing — shared so the common (default) case does
	// not allocate a fresh Set per task.
	const noSkipCalendar: WorkingCalendar = { workweekOnly: false, holidayDates: new Set<string>(), recurringHolidays: new Set<string>() };

	return (task: Task): WorkingCalendar => {
		const projectPath = resolveOwningProjectPath(task, allTaskByPath);
		const legacyProject = projectPath ? projectCalendarByPath.get(projectPath) : undefined;

		// A single "skip weekends & holidays" toggle governs both. Prefer the
		// per-area setting when the task's area is configured; otherwise fall
		// back to the legacy owning-project / per-task flag.
		let workweekOnly: boolean;
		if (task.area != null && task.area in areaWorkweek) {
			workweekOnly = areaWorkweek[task.area] === true;
		} else {
			workweekOnly = (legacyProject?.workweekOnly ?? false) || task.workweek_only === true;
		}

		if (!workweekOnly) return noSkipCalendar;

		// When skipping, non-working days = weekends plus the union of universal
		// (one-off + recurring), legacy-project, and legacy-per-task holidays.
		const holidayDates = new Set<string>(universalHolidays);
		if (legacyProject) for (const date of legacyProject.holidayDates) holidayDates.add(date);
		for (const date of parseHolidayDates(task.holiday_dates)) holidayDates.add(date);

		return { workweekOnly: true, holidayDates, recurringHolidays: new Set(universalRecurringHolidays) };
	};
}

// ---------------------------------------------------------------------------
// Public: resolve task dates via topological propagation
// ---------------------------------------------------------------------------

interface DependencyGraph {
	taskByPath: Map<string, Task>;
	/** Deduped, self-loop-free dependency paths that exist in the task set. */
	depsOf: Map<string, string[]>;
	dependentsOf: Map<string, string[]>;
	inDegree: Map<string, number>;
}

/**
 * Builds the dependency adjacency structure shared by date resolution and cycle
 * detection: self-references and links to unknown tasks are dropped, so both
 * consumers agree on what counts as an edge.
 */
function buildDependencyGraph(tasks: Task[]): DependencyGraph {
	const taskByPath = new Map(tasks.map((t) => [t.path, t]));

	const depsOf = new Map<string, string[]>();
	for (const task of tasks) {
		const deps = dedupePaths(
			(task.depends_on ?? [])
				.map((p) => normalizeTaskPath(p))
				// A cancelled dependency holds nothing up and adds no time.
				.filter((p): p is string => !!p && p !== task.path && taskByPath.has(p) && !taskByPath.get(p)!.is_cancelled),
		);
		depsOf.set(task.path, deps);
	}

	const dependentsOf = new Map<string, string[]>();
	for (const task of tasks) dependentsOf.set(task.path, []);
	for (const [path, deps] of depsOf) {
		for (const dep of deps) dependentsOf.get(dep)?.push(path);
	}

	const inDegree = new Map<string, number>();
	for (const task of tasks) inDegree.set(task.path, depsOf.get(task.path)?.length ?? 0);

	return { taskByPath, depsOf, dependentsOf, inDegree };
}

/**
 * Returns the set of task paths that participate in a dependency cycle (or sit
 * downstream of one so they can never be scheduled). Reuses the same Kahn
 * in-degree traversal as `resolveTaskDates`: any node never dequeued still has
 * an unresolved dependency and is therefore part of / blocked by a cycle.
 */
export function detectDependencyCyclePaths(tasks: Task[]): Set<string> {
	const { dependentsOf, inDegree } = buildDependencyGraph(tasks);

	const queue: string[] = [];
	for (const task of tasks) {
		if ((inDegree.get(task.path) ?? 0) === 0) queue.push(task.path);
	}

	const processed = new Set<string>();
	while (queue.length > 0) {
		const path = queue.shift()!;
		processed.add(path);
		for (const dependent of dependentsOf.get(path) ?? []) {
			const newDegree = (inDegree.get(dependent) ?? 1) - 1;
			inDegree.set(dependent, newDegree);
			if (newDegree === 0) queue.push(dependent);
		}
	}

	const cyclePaths = new Set<string>();
	for (const task of tasks) {
		if (!processed.has(task.path)) cyclePaths.add(task.path);
	}
	return cyclePaths;
}

const latest = (...dates: Array<Date | null>): Date | null =>
	dates.reduce<Date | null>((max, date) => (date && (!max || date > max) ? date : max), null);

function onWorkingDay(date: Date, calendar: WorkingCalendar): Date {
	let cursor = date;
	while (isNonWorkingDay(cursor, calendar)) cursor = addDays(cursor, 1);
	return cursor;
}

/** Working days a task takes: its estimate, or one day so dependents still advance. */
function durationOf(task: Task): number {
	return hasEstimate(task) ? Math.max(1, Math.round(task.estimated_days!)) : 1;
}

function hasEstimate(task: Task): boolean {
	return !!task.estimated_days && task.estimated_days > 0;
}

/** Finished work is history: anchored on when it was completed. */
function resolveCompleted(task: Task, chainStart: Date | null, calendar: WorkingCalendar): ResolvedTaskDate | null {
	const explicitStart = parseIsoDate(task.start_date);
	const due = parseIsoDate(task.due_date);
	const completed = parseIsoDate(task.completed);
	const start = explicitStart ?? chainStart ?? due ?? completed;
	if (!start) return null;
	const isInferred = !explicitStart && !!chainStart;
	// The day it was finished is a fact; a start after it (stamped when someone
	// got round to updating the task, or worked out from its chain) is not.
	if (completed) return { start: completed < start ? completed : start, end: completed, isInferred, tentative: false };
	const end = due ?? addCalendarDays(start, durationOf(task) - 1, calendar);
	return { start, end: end < start ? start : end, isInferred, tentative: false };
}

interface OpenTaskPosition {
	/** The first working day after every dependency, or null with none. */
	chainStart: Date | null;
	/** The dependencies that finish last, which is what sets `chainStart`. */
	lastDependencies: string[];
	hasOpenDependency: boolean;
	hasOpenDependent: boolean;
	tentative: boolean;
	started: boolean;
	today: Date;
}

/** Unfinished work is planned from today on. Null = nothing to plan from. */
function resolveOpen(task: Task, at: OpenTaskPosition, calendar: WorkingCalendar): ResolvedTaskDate | null {
	const { chainStart, started, today, tentative } = at;
	const explicitStart = parseIsoDate(task.start_date);
	const due = parseIsoDate(task.due_date);
	const days = durationOf(task);

	const inChain = !!chainStart || at.hasOpenDependency || at.hasOpenDependent;
	const hasFinish = !!due || hasEstimate(task) || inChain;
	// A start date or a status doesn't say when a project ends.
	if (!hasFinish && (task.type === 'project' || (!explicitStart && !started))) return null;

	let start: Date;
	let startSetBy: StartSetBy;
	if (started) {
		startSetBy = { kind: 'started' };
		const changed = parseIsoDate(task.status_changed);
		start = [explicitStart, changed].find((date) => date && date <= today) ?? today;
	} else {
		const from = latest(chainStart, explicitStart, today)!;
		start = onWorkingDay(from, calendar);
		startSetBy = from.getTime() === today.getTime() ? { kind: 'today' }
			: from.getTime() === chainStart?.getTime() ? { kind: 'chain', paths: at.lastDependencies }
			: { kind: 'start_date' };
	}
	const finish = latest(addCalendarDays(start, days - 1, calendar), started ? today : null)!;

	const dueOnly = !!due && !started && !explicitStart && !chainStart;
	if (dueOnly) {
		// Only a deadline: draw the work leading up to it, not from today until it.
		const lead = addCalendarDays(due, -(days - 1), calendar);
		if (lead > start) {
			start = lead;
			startSetBy = { kind: 'due_date' };
		}
	}

	const resolved: ResolvedTaskDate = {
		start,
		end: latest(due, finish)!,
		isInferred: !started && !dueOnly && start.getTime() !== explicitStart?.getTime(),
		tentative,
		startSetBy,
	};

	if (due && finish > due) {
		const chainPushed = !started && !!chainStart && chainStart > today;
		// Past its due date with nothing in the way is overdue, not at risk.
		if (chainPushed || (hasEstimate(task) && due >= today)) resolved.atRiskFinish = finish;
	}

	if (!due && !tentative && !at.hasOpenDependency) {
		const planned = started ? start : latest(chainStart, explicitStart);
		const plannedEnd = planned && addCalendarDays(onWorkingDay(planned, calendar), days - 1, calendar);
		if (plannedEnd && plannedEnd < today) resolved.slippedFrom = plannedEnd;
	}
	return resolved;
}

/**
 * Start and end dates for every task, by topological sort over the dependency
 * graph. **Pass the whole store**: a task left out takes its place in the chain
 * with it, so views filter the result, never the input.
 *
 * - Completed work sits where it finished.
 * - Unfinished work is planned from today: a task that hasn't started begins on
 *   the latest of its chain, its `start_date` ("not before") and today; started
 *   work keeps its real start and finishes today at the earliest.
 * - An explicit due date is the finish, unless the work can't be done by then.
 * - Parked work (Blocked, Hold, Future, or behind any of those) is projected
 *   the same way and marked `tentative`.
 * - Cancelled tasks, dependency cycles, and tasks with no date, estimate or
 *   place in a chain get no entry.
 *
 * Dates assume unlimited parallel work: earliest finishes, not a workload plan.
 */
export function resolveTaskDates(
	tasks: Task[],
	options: ResolveTaskDatesOptions,
): Map<string, ResolvedTaskDate> {
	const today = parseIsoDate(options.today);
	if (!today) throw new Error(`resolveTaskDates: today must be YYYY-MM-DD, got "${options.today}"`);
	const { startStatus, blockStatus, holdStatus, futureStatus } = options.statuses
		?? { startStatus: null, blockStatus: null, holdStatus: null, futureStatus: null };
	const parked = new Set([blockStatus, holdStatus, futureStatus].filter((status): status is string => !!status));

	const resolveCalendar = createWorkingCalendarResolver(tasks, options);
	const { taskByPath, depsOf, dependentsOf, inDegree } = buildDependencyGraph(tasks);

	const queue: string[] = [];
	for (const task of tasks) {
		if ((inDegree.get(task.path) ?? 0) === 0) queue.push(task.path);
	}

	const resolved = new Map<string, ResolvedTaskDate>();

	for (let next = 0; next < queue.length; next++) {
		const path = queue[next];
		const task = taskByPath.get(path);
		if (!task) continue;

		for (const dependent of dependentsOf.get(path) ?? []) {
			const newDegree = (inDegree.get(dependent) ?? 1) - 1;
			inDegree.set(dependent, newDegree);
			if (newDegree === 0) queue.push(dependent);
		}
		if (task.is_cancelled) continue;

		const calendar = resolveCalendar(task);
		const deps = depsOf.get(path) ?? [];
		const latestDepEnd = latest(...deps.map((dep) => resolved.get(dep)?.end ?? null));
		const chainStart = latestDepEnd && addCalendarDays(latestDepEnd, 1, calendar);
		const entry = task.is_complete
			? resolveCompleted(task, chainStart, calendar)
			: resolveOpen(task, {
				chainStart,
				lastDependencies: deps.filter((dep) => resolved.get(dep)?.end.getTime() === latestDepEnd?.getTime()),
				hasOpenDependency: deps.some((dep) => !taskByPath.get(dep)!.is_complete),
				hasOpenDependent: (dependentsOf.get(path) ?? []).some((dep) => !isClosed(taskByPath.get(dep)!)),
				tentative: parked.has(task.status) || deps.some((dep) => resolved.get(dep)?.tentative),
				started: !!startStatus && task.status === startStatus,
				today,
			}, calendar);
		if (entry) resolved.set(path, entry);
	}

	return resolved;
}
