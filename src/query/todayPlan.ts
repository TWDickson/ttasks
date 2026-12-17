/**
 * The Today view's sections (feedback 2026-12-08, design decided 2026-12-09).
 *
 * Today answers "what do I work on now", so it is a fixed mashup rather than a
 * query with one grouping:
 *
 *   Open projects → In progress → Due (overdue, then due today) → Check back → Next up
 *
 * - **Open projects** are cards: progress, the next ready task, and counts of
 *   what needs attention (overdue, blocked, at risk, on hold, in progress).
 * - **In progress** is every task in the start status. A task listed here is
 *   never repeated under Due.
 * - **Due** is what the engine calls due (`dueState`): due dates you set, never
 *   projections, which would put most ready work here every day. Ready work is
 *   Next up's job.
 * - **Check back** is parked work whose check-back date has come. One that is
 *   also due is listed under Due only.
 * - **Next up** is ready work: not started, dependencies done, nothing Blocked /
 *   Hold / Future reaching it, and not scheduled to start later. Tasks with a
 *   date (explicit or projected) rank above undated ones (Taylor, 2026-12-09);
 *   within each, by priority, then by how much finishing it unblocks.
 *
 * Pure: no Obsidian or plugin dependencies. `today` is injected (DT-1).
 */
import type { Task, TaskPriority } from '../types';
import { normalizeTaskPath } from '../store/graph/taskGraph';
import { checkBackState, dueState, effectiveDueDate, resolveAtRiskFinish, slippedDate, type ResolvedTaskDate } from '../store/taskSchedule';
import type { ImpedimentKind, ImpedimentState } from './taskImpediment';
import { isTaskReady } from './taskReadiness';
import { isClosed } from '../utils/taskClosed';

/** What a project card counts. Display order is this order. */
export type TodayFlagKind = 'overdue' | 'blocked' | 'at-risk' | 'held' | 'in-progress';
export const TODAY_FLAG_ORDER: readonly TodayFlagKind[] = ['overdue', 'blocked', 'at-risk', 'held', 'in-progress'];

export interface TodayProjectFlag {
	kind: TodayFlagKind;
	tasks: Task[];
}

export interface TodayProject {
	project: Task;
	/** Completed child tasks. */
	done: number;
	/** All child tasks, open and completed. Cancelled ones don't count. */
	total: number;
	/** The child task Next up would pick first, or null when none is ready. */
	next: Task | null;
	/** Non-empty counts only, in `TODAY_FLAG_ORDER`. */
	flags: TodayProjectFlag[];
}

export interface TodayPlan {
	projects: TodayProject[];
	inProgress: Task[];
	/** Every overdue task not already in progress, most overdue first. The view caps what it shows. */
	overdue: Task[];
	/** Overdue tasks including in-progress ones: what the summary counts. */
	overdueCount: number;
	/**
	 * Overdue, or past the finish the original plan gave (`slippedDate`): what the
	 * catch-up button offers.
	 */
	slippedCount: number;
	dueToday: Task[];
	/** Parked work to look at again by now, oldest date first. */
	checkBack: Task[];
	/** Ranked ready tasks, capped at `nextUpLimit`. */
	nextUp: Task[];
	/** How many tasks were ready before the cap. */
	readyCount: number;
}

export interface TodayPlanInput {
	/** The tasks the view shows (the board's query result, filters applied). */
	tasks: Task[];
	/** The whole store: projects count children and blockers outside the filters. */
	allTasks: Task[];
	schedule: Map<string, ResolvedTaskDate>;
	impediments: Map<string, ImpedimentState>;
	/** `StatusPolicy.start`. */
	startStatus: string;
	today: string;
	/** `settings.reminders.staleThresholdDays`: how late a plan is before it counts as slipped. */
	slipThresholdDays: number;
	nextUpLimit?: number;
}

const PRIORITY_RANK: Record<TaskPriority, number> = { High: 0, Medium: 1, Low: 2, None: 3 };
const IMPEDIMENT_FLAG: Record<ImpedimentKind, TodayFlagKind | null> = {
	blocked: 'blocked',
	held: 'held',
	future: null,
};

export const DEFAULT_NEXT_UP_LIMIT = 5;

function byName(a: Task, b: Task): number {
	return a.name.localeCompare(b.name);
}

/**
 * Next up's order: dated before undated; then priority; then how many open
 * tasks finishing this one releases; then the earlier date; then name.
 */
export function compareNextUp(
	a: Task,
	b: Task,
	due: (task: Task) => string | null,
	unblocks: (task: Task) => number,
): number {
	const aDue = due(a);
	const bDue = due(b);
	if (!!aDue !== !!bDue) return aDue ? -1 : 1;
	const priority = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
	if (priority !== 0) return priority;
	const released = unblocks(b) - unblocks(a);
	if (released !== 0) return released;
	if (aDue && bDue && aDue !== bDue) return aDue < bDue ? -1 : 1;
	return byName(a, b);
}

export function buildTodayPlan(input: TodayPlanInput): TodayPlan {
	const { allTasks, schedule, impediments, startStatus, today } = input;
	const limit = input.nextUpLimit ?? DEFAULT_NEXT_UP_LIMIT;
	const byPath = new Map(allTasks.map((task) => [task.path, task]));
	const due = (task: Task) => effectiveDueDate(task, schedule.get(task.path));

	// Open dependents per task, for "how much does finishing this unblock".
	const openDependents = new Map<string, number>();
	for (const task of allTasks) {
		if (isClosed(task)) continue;
		for (const dep of task.depends_on) {
			const path = normalizeTaskPath(dep);
			if (path) openDependents.set(path, (openDependents.get(path) ?? 0) + 1);
		}
	}
	const unblocks = (task: Task) => openDependents.get(task.path) ?? 0;

	const isReady = (task: Task): boolean =>
		task.type === 'task'
		&& !isClosed(task)
		&& task.status !== startStatus
		&& !impediments.has(task.path)
		&& !(task.start_date && task.start_date > today)
		&& isTaskReady(task, byPath);
	const rank = (tasks: Task[]) => [...tasks].sort((a, b) => compareNextUp(a, b, due, unblocks));

	const open = input.tasks.filter((task) => !isClosed(task));
	const openTasks = open.filter((task) => task.type === 'task');

	const inProgress = openTasks.filter((task) => task.status === startStatus);
	const notStarted = openTasks.filter((task) => task.status !== startStatus);
	const overdue = notStarted
		.filter((task) => dueState(task, today) === 'overdue')
		.sort((a, b) => (a.due_date ?? '').localeCompare(b.due_date ?? '')
			|| PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]
			|| byName(a, b));
	const dueToday = notStarted
		.filter((task) => dueState(task, today) === 'today')
		.sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]
			|| (a.due_time ?? '99:99').localeCompare(b.due_time ?? '99:99')
			|| byName(a, b));
	const listed = new Set([...overdue, ...dueToday].map((task) => task.path));
	const checkBack = open
		.filter((task) => task.status !== startStatus && !listed.has(task.path) && checkBackState(task, today) === 'due')
		.sort((a, b) => (a.check_back ?? '').localeCompare(b.check_back ?? '')
			|| PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]
			|| byName(a, b));
	const ready = rank(notStarted.filter((task) => !listed.has(task.path) && isReady(task)));

	// Children per project, from the whole store so the counts don't move with
	// the toolbar filters.
	const children = new Map<string, Task[]>();
	for (const task of allTasks) {
		if (task.type !== 'task') continue;
		const parent = normalizeTaskPath(task.parent_task);
		if (!parent) continue;
		const list = children.get(parent) ?? [];
		list.push(task);
		children.set(parent, list);
	}

	const projects: TodayProject[] = open
		.filter((task) => task.type === 'project')
		.map((project) => {
			const kids = children.get(project.path) ?? [];
			const openKids = kids.filter((task) => !isClosed(task));
			const done = kids.filter((task) => task.is_complete).length;
			const buckets = new Map<TodayFlagKind, Task[]>();
			const add = (kind: TodayFlagKind, task: Task) => {
				const list = buckets.get(kind) ?? [];
				list.push(task);
				buckets.set(kind, list);
			};
			for (const task of openKids) {
				if (dueState(task, today) === 'overdue') add('overdue', task);
				const impeded = impediments.get(task.path);
				const impededFlag = impeded ? IMPEDIMENT_FLAG[impeded.kind] : null;
				if (impededFlag) add(impededFlag, task);
				if (resolveAtRiskFinish(task, schedule.get(task.path))) add('at-risk', task);
				if (task.status === startStatus) add('in-progress', task);
			}
			const flags = TODAY_FLAG_ORDER
				.filter((kind) => buckets.has(kind))
				.map((kind) => ({ kind, tasks: rank(buckets.get(kind)!) }));
			return {
				project,
				done,
				total: done + openKids.length,
				next: rank(openKids.filter(isReady))[0] ?? null,
				flags,
			};
		})
		.sort((a, b) => {
			const overdueA = a.flags.find((f) => f.kind === 'overdue')?.tasks.length ?? 0;
			const overdueB = b.flags.find((f) => f.kind === 'overdue')?.tasks.length ?? 0;
			return overdueB - overdueA
				|| PRIORITY_RANK[a.project.priority] - PRIORITY_RANK[b.project.priority]
				|| byName(a.project, b.project);
		});

	return {
		projects,
		inProgress: rank(inProgress),
		overdue,
		overdueCount: openTasks.filter((task) => dueState(task, today) === 'overdue').length,
		slippedCount: openTasks.filter((task) => slippedDate(task, schedule.get(task.path), today, input.slipThresholdDays) !== null).length,
		dueToday,
		checkBack,
		nextUp: ready.slice(0, limit),
		readyCount: ready.length,
	};
}
