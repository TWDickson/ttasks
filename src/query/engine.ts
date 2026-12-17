import type { Task } from '../types';
import type {
	FilterCondition,
	FilterGroup,
	FilterSpec,
	FieldGroupSpec,
	GroupSpec,
	QuerySpec,
	SortScope,
	SortSpec,
	TaskGroup,
} from './types';
import type { ResolvedTaskDate } from '../store/graph/taskGraphDates';
import { effectiveDueDate as sharedEffectiveDueDate, forecastDate } from '../store/taskSchedule';
import { addDaysLocal, endOfWeekLocal, localDateString, type WeekStart } from '../utils/dateUtils';
import { AGENDA_BUCKET_ORDER, type AgendaBucketKey } from './agendaBuckets';
import { filterBySearch } from './hashSearch';
import { PRIORITIES } from '../constants';
import { sortReadyFirst } from './taskReadiness';
import { isClosed } from '../utils/taskClosed';

// ── Date resolution ───────────────────────────────────────────────────────────

const PRIORITY_ORDER: Record<string, number> = Object.fromEntries(PRIORITIES.map((p, i) => [p, i]));

/**
 * Resolves a date value which may be an absolute YYYY-MM-DD string or a
 * relative expression: 'today', '+7d', '-3d'.
 */
function resolveDate(value: string, today: string): string {
	if (value === 'today') {
		return today;
	}
	const relative = /^([+-])(\d+)d$/.exec(value);
	if (relative) {
		const sign = relative[1] === '+' ? 1 : -1;
		const days = parseInt(relative[2], 10);
		return addDaysLocal(today, sign * days);
	}
	return value;
}

/**
 * The "now" a query evaluates against. Injected rather than read from the
 * clock so a view can re-run the query when the date rolls over (the `today`
 * store) and so tests are deterministic.
 */
export interface QueryContext {
	/** Local calendar date, YYYY-MM-DD. */
	today: string;
	/** First day of the calendar week for the This Week / Next Week buckets. */
	weekStart?: WeekStart;
}

function defaultContext(): QueryContext {
	return { today: localDateString() };
}

const RELATIVE_DATE_RE = /^(today|[+-]\d+d)$/;

/**
 * For equality operators (`is`/`is_not`) a relative date expression such as
 * `'today'` or `'+7d'` must be resolved to a concrete YYYY-MM-DD string before
 * comparing, otherwise `due_date === 'today'` never matches. Non-relative values
 * are returned untouched.
 */
function resolveEqualityValue(value: unknown, today: string): unknown {
	if (typeof value === 'string' && RELATIVE_DATE_RE.test(value)) {
		return resolveDate(value, today);
	}
	return value;
}

// ── Field extraction ──────────────────────────────────────────────────────────

function effectiveDueDate(task: Task, schedule?: Map<string, ResolvedTaskDate>): string | null {
	return sharedEffectiveDueDate(task, schedule?.get(task.path));
}

function getFieldValue(task: Task, field: string, schedule?: Map<string, ResolvedTaskDate>): unknown {
	if (field === 'due_date') return effectiveDueDate(task, schedule);
	if (field === 'is_closed') return isClosed(task);
	return (task as unknown as Record<string, unknown>)[field] ?? null;
}

// ── Single condition evaluation ───────────────────────────────────────────────

function evalCondition(task: Task, cond: FilterCondition, ctx: QueryContext, schedule?: Map<string, ResolvedTaskDate>): boolean {
	const { field, operator, value } = cond;
	const raw = getFieldValue(task, field, schedule);

	switch (operator) {
		case 'is':
			return raw === resolveEqualityValue(value, ctx.today);

		case 'is_not':
			return raw !== resolveEqualityValue(value, ctx.today);

		case 'is_null':
			// For arrays, null means empty
			return raw === null || (Array.isArray(raw) && raw.length === 0);

		case 'is_not_null':
			return raw !== null && !(Array.isArray(raw) && raw.length === 0);

		case 'contains': {
			if (Array.isArray(raw)) return raw.includes(value as string);
			if (typeof raw === 'string') return raw.includes(value as string);
			return false;
		}

		case 'not_contains': {
			if (Array.isArray(raw)) return !raw.includes(value as string);
			if (typeof raw === 'string') return !raw.includes(value as string);
			return true;
		}

		case 'contains_any': {
			if (!Array.isArray(raw) || !Array.isArray(value)) return false;
			return (value as string[]).some(v => raw.includes(v));
		}

		case 'contains_all': {
			if (!Array.isArray(raw) || !Array.isArray(value)) return false;
			return (value as string[]).every(v => raw.includes(v));
		}

		case 'before': {
			if (typeof raw !== 'string') return false;
			return raw < resolveDate(value as string, ctx.today);
		}

		case 'after': {
			if (typeof raw !== 'string') return false;
			return raw > resolveDate(value as string, ctx.today);
		}

		case 'on_or_after': {
			if (typeof raw !== 'string') return false;
			return raw >= resolveDate(value as string, ctx.today);
		}

		case 'on_or_before': {
			if (typeof raw !== 'string') return false;
			return raw <= resolveDate(value as string, ctx.today);
		}

		case 'within_days': {
			if (typeof raw !== 'string') return false;
			const cutoff = resolveDate(`+${value as number}d`, ctx.today);
			return raw >= ctx.today && raw <= cutoff;
		}

		default:
			return false;
	}
}

// ── Group evaluation (recursive) ─────────────────────────────────────────────

function evalGroup(task: Task, group: FilterGroup, ctx: QueryContext, schedule?: Map<string, ResolvedTaskDate>): boolean {
	if (group.conditions.length === 0) return true;

	if (group.logic === 'and') {
		return group.conditions.every(c =>
			'logic' in c ? evalGroup(task, c, ctx, schedule) : evalCondition(task, c, ctx, schedule)
		);
	} else {
		return group.conditions.some(c =>
			'logic' in c ? evalGroup(task, c, ctx, schedule) : evalCondition(task, c, ctx, schedule)
		);
	}
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Filters a task list using a FilterSpec (recursive AND/OR tree).
 * Optional `search` string pre-filters on name + notes (case-insensitive), and
 * on the task's hash id prefix — see `hashSearch.ts` for the term grammar.
 * `schedule`, when given, makes any `due_date` condition read the
 * dependency-chain-inferred date for tasks with no explicit due date.
 * `ctx.today` anchors relative dates (`today`, `+7d`, `within_days`); it defaults
 * to the wall clock only at this entry point.
 */
export function applyFilter(
	tasks: Task[],
	spec: FilterSpec,
	search?: string,
	schedule?: Map<string, ResolvedTaskDate>,
	ctx: QueryContext = defaultContext(),
): Task[] {
	const result = search ? filterBySearch(tasks, search) : tasks;

	return result.filter(t => evalGroup(t, spec, ctx, schedule));
}

/**
 * Sorts a task list by one or more sort keys in order.
 * Priority uses semantic ordering (High → Medium → Low → None).
 * Null date values always sort last regardless of direction.
 * `schedule`, when given, makes a `due_date` sort key use the
 * dependency-chain-inferred date for tasks with no explicit due date.
 */
export function applySort(tasks: Task[], sort: SortSpec, schedule?: Map<string, ResolvedTaskDate>): Task[] {
	if (sort.length === 0) return [...tasks];

	return [...tasks].sort((a, b) => {
		for (const { field, direction } of sort) {
			const av = getFieldValue(a, field, schedule);
			const bv = getFieldValue(b, field, schedule);
			const mul = direction === 'asc' ? 1 : -1;

			if (field === 'priority') {
				const ap = PRIORITY_ORDER[av as string] ?? 3;
				const bp = PRIORITY_ORDER[bv as string] ?? 3;
				if (ap !== bp) return (ap - bp) * mul;
				continue;
			}

			// Nulls always last
			if (av == null && bv == null) continue;
			if (av == null) return 1;
			if (bv == null) return -1;

			if ((av as string) < (bv as string)) return -1 * mul;
			if ((av as string) > (bv as string)) return 1 * mul;
		}
		return 0;
	});
}

function applyFieldGroup(tasks: Task[], group: FieldGroupSpec, schedule?: Map<string, ResolvedTaskDate>): TaskGroup[] {
	const groupBy = group.field;

	const map = new Map<string, Task[]>();

	for (const task of tasks) {
		const raw = getFieldValue(task, groupBy, schedule);
		const key = raw === null
			? groupBy === 'parent_task' ? 'No Parent'
			: groupBy === 'area'        ? 'No Area'
			: 'None'
			: String(raw);

		if (!map.has(key)) map.set(key, []);
		map.get(key)!.push(task);
	}

	// Priority groups get semantic ordering
	if (groupBy === 'priority') {
		const ordered: TaskGroup[] = [];
		for (const p of PRIORITIES) {
			if (map.has(p)) ordered.push({ key: p, tasks: map.get(p)! });
		}
		// Any custom priority values not in the canonical list
		for (const [key, tasks] of map) {
			if (!(PRIORITIES as readonly string[]).includes(key)) {
				ordered.push({ key, tasks });
			}
		}
		return ordered;
	}

	return [...map.entries()].map(([key, tasks]) => ({ key, tasks }));
}

/**
 * Rolling look-ahead (`within_days`) is a separate, first-class operator; these
 * buckets are real calendar weeks so "what's left this week?" has an answer.
 * When tomorrow already falls in next week, This Week is simply empty.
 */
function classifyAgendaBucketByDate(
	dueDate: string | null,
	current: string,
	weekStart: WeekStart,
): AgendaBucketKey {
	if (!dueDate) return 'no-date';
	if (dueDate < current) return 'overdue';
	if (dueDate === current) return 'today';
	if (dueDate === addDaysLocal(current, 1)) return 'tomorrow';
	const thisWeekEnd = endOfWeekLocal(current, weekStart);
	if (dueDate <= thisWeekEnd) return 'this-week';
	if (dueDate <= addDaysLocal(thisWeekEnd, 7)) return 'next-week';
	return 'later';
}

/**
 * An active-status task (e.g. "In Progress") always reads as "today" — work
 * underway belongs in today's view regardless of its due date — but an
 * already-overdue task keeps that more urgent signal instead.
 *
 * `schedule`, when given, lets a task with no explicit due date bucket by its
 * projected finish instead of always falling to "No Date". Parked work stays
 * there unless it has a check-back date (see `forecastDate`).
 */
function classifyAgendaBucket(
	task: Task,
	activeStatusBucket: string | null | undefined,
	ctx: QueryContext,
	schedule?: Map<string, ResolvedTaskDate>,
): AgendaBucketKey {
	const dateBucket = classifyAgendaBucketByDate(forecastDate(task, schedule?.get(task.path), ctx.today), ctx.today, ctx.weekStart ?? 0);
	if (activeStatusBucket && task.status === activeStatusBucket && dateBucket !== 'overdue') {
		return 'today';
	}
	return dateBucket;
}

function applyAgendaDateBuckets(
	tasks: Task[],
	activeStatusBucket: string | null | undefined,
	ctx: QueryContext,
	schedule?: Map<string, ResolvedTaskDate>,
): TaskGroup[] {
	const map = new Map<AgendaBucketKey, Task[]>();
	for (const key of AGENDA_BUCKET_ORDER) {
		map.set(key, []);
	}

	for (const task of tasks) {
		const key = classifyAgendaBucket(task, activeStatusBucket, ctx, schedule);
		map.get(key)!.push(task);
	}

	const bucketSort: SortSpec = [
		{ field: 'due_date', direction: 'asc' },
		{ field: 'priority', direction: 'asc' },
	];

	// Stable over `bucketSort`, so a check-back sits on its own day within the bucket.
	const dayOf = (task: Task) => forecastDate(task, schedule?.get(task.path), ctx.today) ?? '9999-12-31';
	const byDay = (a: Task, b: Task) => dayOf(a).localeCompare(dayOf(b));

	const groups: TaskGroup[] = [];
	for (const key of AGENDA_BUCKET_ORDER) {
		const bucketTasks = map.get(key) ?? [];
		if (bucketTasks.length > 0) {
			groups.push({ key, tasks: applySort(bucketTasks, bucketSort, schedule).sort(byDay) });
		}
	}

	return groups;
}

/** Recent work by day, older work by month (`2026-05`) — the Logbook also lists the archive. */
function classifyLogbookBucket(completedDate: string | null, current: string): string {
	if (!completedDate) return 'no-date';
	if (completedDate === current) return 'today';
	if (completedDate === addDaysLocal(current, -1)) return 'yesterday';
	// A look-back window, deliberately rolling — unlike the agenda's calendar weeks.
	if (completedDate > addDaysLocal(current, -7)) return 'last-7-days';
	return completedDate.slice(0, 7);
}

function applyLogbookDateBuckets(tasks: Task[], ctx: QueryContext): TaskGroup[] {
	const map = new Map<string, Task[]>();
	for (const task of tasks) {
		// Cancelled work has no completion date; it closed when its status changed.
		const key = classifyLogbookBucket(task.completed ?? (task.is_cancelled ? task.status_changed : null), ctx.today);
		const bucket = map.get(key);
		if (bucket) bucket.push(task);
		else map.set(key, [task]);
	}

	const recent = ['today', 'yesterday', 'last-7-days'];
	const months = [...map.keys()].filter((key) => /^\d{4}-\d{2}$/.test(key)).sort().reverse();

	const bucketSort: SortSpec = [
		{ field: 'completed', direction: 'desc' },
		{ field: 'priority', direction: 'asc' },
	];

	const groups: TaskGroup[] = [];
	for (const key of [...recent, ...months, 'no-date']) {
		const bucketTasks = map.get(key) ?? [];
		if (bucketTasks.length > 0) {
			groups.push({ key, tasks: applySort(bucketTasks, bucketSort) });
		}
	}

	return groups;
}

/**
 * Groups a task list according to the query grouping strategy.
 * Returns an array of TaskGroup objects in a stable, meaningful order.
 * `schedule`, when given, makes any `due_date`-keyed grouping (agenda buckets,
 * or a custom view field-grouped on "Due date") use the dependency-chain-
 * inferred date for tasks with no explicit due date.
 */
export function applyGroup(
	tasks: Task[],
	group: GroupSpec,
	activeStatusBucket?: string | null,
	schedule?: Map<string, ResolvedTaskDate>,
	ctx: QueryContext = defaultContext(),
): TaskGroup[] {
	if (group.kind === 'none') {
		return [{ key: 'all', tasks }];
	}

	if (group.kind === 'field') {
		return applyFieldGroup(tasks, group, schedule);
	}

	if (group.kind === 'date_buckets') {
		if (group.preset === 'logbook') {
			return applyLogbookDateBuckets(tasks, ctx);
		}
		return applyAgendaDateBuckets(tasks, activeStatusBucket, ctx, schedule);
	}

	return applyAgendaDateBuckets(tasks, activeStatusBucket, ctx, schedule);
}

/**
 * Caps grouped results: first each group to `limitPerGroup`, then (when `limit`
 * is given) the total task count across groups while preserving group order.
 * Either cap is skipped when its argument is null/undefined.
 */
function capGroups(groups: TaskGroup[], limitPerGroup: number | undefined, limit: number | undefined): TaskGroup[] {
	let result = limitPerGroup != null
		? groups.map(g => ({ key: g.key, tasks: g.tasks.slice(0, limitPerGroup) }))
		: groups;

	if (limit != null) {
		let remaining = limit;
		const capped: TaskGroup[] = [];
		for (const group of result) {
			if (remaining <= 0) break;
			if (group.tasks.length === 0) continue;
			const take = Math.min(remaining, group.tasks.length);
			capped.push({ key: group.key, tasks: group.tasks.slice(0, take) });
			remaining -= take;
		}
		result = capped;
	}

	return result;
}

/**
 * Applies the full QuerySpec: search → filter → sort → group → limit.
 * `schedule` (dependency-chain-resolved dates, see store/taskSchedule.ts) is
 * threaded through filter/sort/group so a `due_date`-keyed view reads the
 * inferred finish for a task with no explicit due date — the same computed
 * value its row badge already shows. Never mutates a task; the Detail pane
 * edits the raw field directly and is untouched by this.
 * `ctx.today` is the one clock read: pass it in to keep the result in step with
 * the `today` store across midnight.
 */
export function applyQuery(
	tasks: Task[],
	query: QuerySpec,
	schedule?: Map<string, ResolvedTaskDate>,
	ctx: QueryContext = defaultContext(),
): TaskGroup[] {
	const filtered = applyFilter(tasks, query.filter, query.search, schedule, ctx);
	const sortScope: SortScope = query.sortScope ?? (query.group.kind === 'none' ? 'global' : 'within_groups');

	// Global (and always-global ungrouped) mode: sort the flat list, apply the
	// total row limit, then group. Per-group capping happens after grouping;
	// the total limit was already applied pre-group, so it is not re-applied.
	if (query.group.kind === 'none' || sortScope === 'global') {
		const sorted0 = applySort(filtered, query.sort, schedule);
		const sorted = query.readyFirst ? sortReadyFirst(sorted0, tasks) : sorted0;
		const limited = query.limit != null ? sorted.slice(0, query.limit) : sorted;
		const groups = applyGroup(limited, query.group, query.activeStatusBucket, schedule, ctx);
		return capGroups(groups, query.limitPerGroup, undefined);
	}

	// Within-groups mode: group first, sort within each group, then cap.
	const groups = applyGroup(filtered, query.group, query.activeStatusBucket, schedule, ctx).map((group) => {
		const sorted = applySort(group.tasks, query.sort, schedule);
		return {
			key: group.key,
			tasks: query.readyFirst ? sortReadyFirst(sorted, tasks) : sorted,
		};
	});
	return capGroups(groups, query.limitPerGroup, query.limit);
}
