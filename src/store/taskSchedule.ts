/**
 * The schedule every surface reads: dates worked out once from the whole store
 * (`resolveTaskDates`), and the questions views ask of them.
 *
 * Different questions, with one answer each, so no view makes its own rule:
 * - **When is it planned?** `effectiveDueDate`: an explicit due date, else the
 *   projected finish. Filters, sorting and Forecast use it.
 * - **When does it next need looking at?** `forecastDate`, with `checkBackState`
 *   for parked work.
 * - **Is it due?** `dueState`: only an explicit due date can be due today or
 *   overdue, because a projection moves along with today. Today's Due section,
 *   the status-bar counts, reminders and CLI lint use it.
 *
 * Pure aside from the identity-keyed memo cache.
 */
import type { Task } from '../types';
import { resolveTaskDates, type ResolvedTaskDate, type ResolveTaskDatesOptions } from './graph/taskGraphDates';
import { daysBetweenLocal, formatDateISO } from '../utils/dateUtils';
import { isClosed } from '../utils/taskClosed';

export type { ResolvedTaskDate };

// The store replaces the task array on every change, so caching on array
// identity is enough for the tasks. The signature covers everything else the
// dates depend on: the calendar, the status names, and today (at midnight the
// same array needs new dates).
interface ScheduleCacheEntry {
	sig: string;
	result: Map<string, ResolvedTaskDate>;
}
const cache = new WeakMap<Task[], ScheduleCacheEntry>();

function optionsSignature({ today, statuses, calendarConfig }: ResolveTaskDatesOptions): string {
	return JSON.stringify([
		today,
		statuses && [statuses.startStatus, statuses.blockStatus, statuses.holdStatus, statuses.futureStatus],
		calendarConfig && [calendarConfig.holidays, calendarConfig.recurringHolidays ?? [], calendarConfig.areaWorkweek],
	]);
}

/**
 * Resolve every task's schedule, memoized. `tasks` is the **whole store** (or a
 * preview of it), never a filtered list: hiding a task must not move another's dates.
 */
export function buildTaskSchedule(tasks: Task[], options: ResolveTaskDatesOptions): Map<string, ResolvedTaskDate> {
	const sig = optionsSignature(options);
	const cached = cache.get(tasks);
	if (cached && cached.sig === sig) return cached.result;
	const result = resolveTaskDates(tasks, options);
	cache.set(tasks, { sig, result });
	return result;
}

export interface ProjectedSchedule {
	start: string;
	end: string;
	isInferred: boolean;
}

/**
 * Detail-panel display rule (pure). Returns the projected schedule to show under
 * the Start/Due fields, or null when it adds no information.
 *
 * Shows when the resolution is inferred, or when the resolved end differs from
 * the explicit due date (e.g. end derived from `estimated_days`). Hides when the
 * explicit due date already matches the resolution and nothing was inferred.
 */
export function resolveProjectedSchedule(
	task: Pick<Task, 'due_date'>,
	resolved: ResolvedTaskDate | undefined,
): ProjectedSchedule | null {
	if (!resolved) return null;
	const start = formatDateISO(resolved.start);
	const end = formatDateISO(resolved.end);
	const addsInfo = resolved.isInferred || end !== (task.due_date ?? null);
	if (!addsInfo) return null;
	return { start, end, isInferred: resolved.isInferred };
}

/**
 * List-row / dependency-card projected-date badge (pure): the finish to show as
 * `~{date}` on an open task with no due date of its own, or null.
 */
export function resolveInferredDueDate(
	task: Pick<Task, 'due_date' | 'is_complete' | 'is_cancelled'>,
	resolved: ResolvedTaskDate | undefined,
): string | null {
	if (isClosed(task)) return null;
	if (task.due_date) return null;
	if (!resolved) return null;
	return formatDateISO(resolved.end);
}

/**
 * The date a task is planned for and listed under: its `due_date` when set,
 * otherwise the projected finish. Read path only, never written back.
 *
 * A tentative projection doesn't count unless the task has a start date of its
 * own: "if this were unparked today" isn't a plan, and parked work would
 * otherwise pile up on today. Its badge still shows the date.
 */
export function effectiveDueDate(
	task: Pick<Task, 'due_date'> & Partial<Pick<Task, 'start_date'>>,
	resolved: ResolvedTaskDate | undefined,
): string | null {
	if (task.due_date) return task.due_date;
	if (!resolved || (resolved.tentative && !task.start_date)) return null;
	return formatDateISO(resolved.end);
}

export type DueState = 'overdue' | 'today' | 'upcoming';

/**
 * Whether a task is due, or null when it has no due date or is closed. Only an
 * explicit due date counts: unfinished work is projected from today, so "its
 * projection says today" would be true of most ready work, every day.
 */
export function dueState(
	task: Pick<Task, 'due_date' | 'is_complete' | 'is_cancelled'>,
	today: string,
): DueState | null {
	if (isClosed(task) || !task.due_date) return null;
	if (task.due_date < today) return 'overdue';
	return task.due_date === today ? 'today' : 'upcoming';
}

/**
 * Whether it's time to look at parked work again, or null when there is no
 * check-back date. `due` from that day until the date is moved or the work is
 * picked back up. It is a nudge, not a deadline: never overdue, and the schedule
 * doesn't read it.
 */
export function checkBackState(
	task: Pick<Task, 'is_complete' | 'is_cancelled' | 'check_back'>,
	today: string,
): 'due' | 'upcoming' | null {
	if (isClosed(task) || !task.check_back) return null;
	return task.check_back <= today ? 'due' : 'upcoming';
}

/**
 * The day Forecast lists a task under: when it next needs looking at. That's its
 * check-back date (today, once that has passed) or its due date, whichever comes
 * first; otherwise when it is planned (`effectiveDueDate`).
 */
export function forecastDate(
	task: Pick<Task, 'due_date' | 'is_complete' | 'is_cancelled' | 'check_back'> & Partial<Pick<Task, 'start_date'>>,
	resolved: ResolvedTaskDate | undefined,
	today: string,
): string | null {
	const state = checkBackState(task, today);
	if (!state) return effectiveDueDate(task, resolved);
	const checkBack = state === 'due' ? today : task.check_back!;
	return task.due_date && task.due_date < checkBack ? task.due_date : checkBack;
}

/**
 * The date a task slipped past, for catch-up: its missed due date, or the finish
 * its original plan gave, once that is `thresholdDays` ago. Only the first
 * unfinished task of a chain has a plan of its own to slip (`slippedFrom`), so
 * one late task doesn't bring everything behind it along.
 */
export function slippedDate(
	task: Pick<Task, 'due_date' | 'is_complete' | 'is_cancelled'>,
	resolved: ResolvedTaskDate | undefined,
	today: string,
	thresholdDays: number,
): string | null {
	if (dueState(task, today) === 'overdue') return task.due_date;
	if (isClosed(task) || !resolved?.slippedFrom) return null;
	const planned = formatDateISO(resolved.slippedFrom);
	return daysBetweenLocal(planned, today) >= thresholdDays ? planned : null;
}

/**
 * The earliest finish the chain and estimate allow, when that's after the task's
 * explicit due date ("At risk: earliest finish Dec 15"); otherwise null. The due
 * date stays the date the task is listed under.
 */
export function resolveAtRiskFinish(
	task: Pick<Task, 'is_complete' | 'is_cancelled'>,
	resolved: ResolvedTaskDate | undefined,
): string | null {
	if (isClosed(task) || !resolved?.atRiskFinish) return null;
	return formatDateISO(resolved.atRiskFinish);
}
