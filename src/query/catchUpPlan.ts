/**
 * Guided catch-up (feedback 2026-12-08, design decided 2026-12-09).
 *
 * A walk-through for bulk fixes, one task at a time. Which tasks:
 *
 * - **Slipped** — its due date has passed, or it has none and the finish its
 *   original plan gave is at least the stale threshold ago. The second applies
 *   to the first unfinished task of a chain only, and not to parked work
 *   (`slippedDate`).
 * - **Stale** — in the start status for at least the stale-reminder threshold.
 * - **Finished but never ticked** — every task that depended on it is done.
 *
 * Tasks with no project are walked like any other, but having no project is
 * not itself a reason to be in the queue (Taylor, 2026-12-09).
 *
 * The queue goes project by project, and within a project **upstream first**,
 * so a new date reaches the chain before its dependents come up.
 *
 * One decision can also go to several tasks at once. A shared date can't hold
 * along a chain (each task starts after the one it waits on), so
 * {@link chainConflicts} names the tasks the staged dates leave at risk.
 *
 * Decisions are **staged** and written together on Apply (Taylor,
 * 2026-12-09), so a whole pass can be abandoned without touching a note.
 *
 * Pure: no Obsidian or plugin dependencies. `today` is injected (DT-1).
 */
import type { Task } from '../types';
import { normalizeTaskPath } from '../store/graph/taskGraph';
import { effectiveDueDate, resolveAtRiskFinish, slippedDate, type ResolvedTaskDate } from '../store/taskSchedule';
import { addDaysLocal, daysBetweenLocal, weekdayOfLocal } from '../utils/dateUtils';
import { isClosed, statusFlags } from '../utils/taskClosed';

export type CatchUpReason = 'slipped' | 'stale' | 'finished';

export interface CatchUpItem {
	task: Task;
	reasons: CatchUpReason[];
	/** The date it slipped past, else the date it's planned for. */
	due: string | null;
	/** True when `due` was worked out from the schedule, not set. */
	projected: boolean;
	/** Open tasks that list this one in `depends_on`. */
	waitingCount: number;
	/** Days in the start status, for a stale task. */
	staleDays: number | null;
	project: Task | null;
}

export interface CatchUpInput {
	allTasks: Task[];
	schedule: Map<string, ResolvedTaskDate>;
	startStatus: string;
	today: string;
	/** `settings.reminders.staleThresholdDays`: for stale work and slipped plans alike. */
	staleThresholdDays: number;
	/** Narrow the queue to these tasks (a project card, Forecast's Overdue strip). */
	paths?: readonly string[];
}

function byName(a: Task, b: Task): number {
	return a.name.localeCompare(b.name);
}

export function buildCatchUpQueue(input: CatchUpInput): CatchUpItem[] {
	const { allTasks, schedule, startStatus, today, staleThresholdDays } = input;
	const only = input.paths ? new Set(input.paths) : null;
	const byPath = new Map(allTasks.map((task) => [task.path, task]));

	// Who depends on whom, from the whole store.
	const dependents = new Map<string, Task[]>();
	for (const task of allTasks) {
		for (const dep of task.depends_on) {
			const path = normalizeTaskPath(dep);
			if (!path) continue;
			const list = dependents.get(path) ?? [];
			list.push(task);
			dependents.set(path, list);
		}
	}

	const items: CatchUpItem[] = [];
	for (const task of allTasks) {
		if (task.type !== 'task' || isClosed(task)) continue;
		if (only && !only.has(task.path)) continue;
		const reasons: CatchUpReason[] = [];
		const resolved = schedule.get(task.path);
		const slipped = slippedDate(task, resolved, today, staleThresholdDays);
		const due = slipped ?? effectiveDueDate(task, resolved);
		if (slipped) reasons.push('slipped');

		let staleDays: number | null = null;
		if (task.status === startStatus && task.status_changed) {
			const days = daysBetweenLocal(task.status_changed, today);
			if (days >= staleThresholdDays) {
				reasons.push('stale');
				staleDays = days;
			}
		}

		const downstream = dependents.get(task.path) ?? [];
		if (downstream.length > 0 && downstream.every(isClosed)) reasons.push('finished');

		if (reasons.length === 0) continue;
		const parentPath = normalizeTaskPath(task.parent_task);
		const parent = parentPath ? byPath.get(parentPath) ?? null : null;
		items.push({
			task,
			reasons,
			due,
			projected: !!due && !task.due_date,
			waitingCount: downstream.filter((dep) => !isClosed(dep)).length,
			staleDays,
			project: parent?.type === 'project' ? parent : null,
		});
	}

	// Upstream first: depth = the longest chain of queued dependencies above a task.
	const queued = new Map(items.map((item) => [item.task.path, item]));
	const depth = new Map<string, number>();
	const visiting = new Set<string>();
	function depthOf(path: string): number {
		const known = depth.get(path);
		if (known !== undefined) return known;
		if (visiting.has(path)) return 0; // a cycle: break it here
		visiting.add(path);
		let d = 0;
		for (const dep of queued.get(path)?.task.depends_on ?? []) {
			const depPath = normalizeTaskPath(dep);
			if (depPath && queued.has(depPath)) d = Math.max(d, depthOf(depPath) + 1);
		}
		visiting.delete(path);
		depth.set(path, d);
		return d;
	}

	const projectKey = (item: CatchUpItem) => item.project?.name ?? null;
	return items.sort((a, b) => {
		const pa = projectKey(a);
		const pb = projectKey(b);
		if (pa !== pb) {
			if (pa === null) return 1; // no project last
			if (pb === null) return -1;
			return pa.localeCompare(pb);
		}
		return depthOf(a.task.path) - depthOf(b.task.path)
			|| (a.due ?? '9999').localeCompare(b.due ?? '9999')
			|| byName(a.task, b.task);
	});
}

// ── Decisions ────────────────────────────────────────────────────────────────

export type CatchUpDecision =
	| { kind: 'done' }
	/** A new date. Which field it writes depends on the task: see `dateField`. */
	| { kind: 'date'; date: string }
	| { kind: 'clear-date' }
	| { kind: 'status'; status: string }
	| { kind: 'skip' };

export interface StagedDecision {
	path: string;
	decision: CatchUpDecision;
}

/** The status pointers a decision needs (`StatusPolicy`). */
export interface DecisionPolicy {
	readonly start: string;
	readonly completion: string;
	readonly cancelled: string | null;
}

/**
 * Which field a new date writes. A due date is kept for real deadlines, so work
 * that has none and hasn't started gets "not before" instead. Started work keeps
 * its real start, so there the date is when it should be done.
 */
export function dateField(task: Task, policy: Pick<DecisionPolicy, 'start'>): 'due_date' | 'start_date' {
	return task.due_date !== null || task.status === policy.start ? 'due_date' : 'start_date';
}

/** False when the decision would leave the task as it is (clearing a date it doesn't have, its own status). */
export function decisionChanges(task: Task, decision: CatchUpDecision): boolean {
	switch (decision.kind) {
		case 'clear-date': return task.due_date !== null;
		case 'status': return task.status !== decision.status;
		default: return true;
	}
}

/** The tasks as they'd be after Apply, for working out dates before anything is written. */
export function previewDecisions(allTasks: readonly Task[], staged: readonly StagedDecision[], today: string, policy: DecisionPolicy): Task[] {
	const byPath = new Map(staged.map((entry) => [entry.path, entry.decision]));
	return allTasks.map((task) => {
		const decision = byPath.get(task.path);
		switch (decision?.kind) {
			case 'done': return { ...task, is_complete: true, completed: today };
			case 'date': return { ...task, [dateField(task, policy)]: decision.date };
			case 'clear-date': return { ...task, due_date: null, due_time: null };
			case 'status': return { ...task, status: decision.status, status_changed: today, ...statusFlags(decision.status, policy) };
			default: return task;
		}
	});
}

export interface ChainConflictInput {
	allTasks: readonly Task[];
	staged: readonly StagedDecision[];
	/** Queued tasks with no decision yet: they still come up, so they aren't named. */
	undecided: ReadonlySet<string>;
	before: Map<string, ResolvedTaskDate>;
	/** The schedule of {@link previewDecisions}. */
	after: Map<string, ResolvedTaskDate>;
}

/**
 * Tasks whose due date their chain can't meet once the staged decisions are
 * written: one given a date in this pass, or one a decision upstream pushed
 * out. A task that was already at risk and wasn't touched is not news.
 */
export function chainConflicts({ allTasks, staged, undecided, before, after }: ChainConflictInput): Task[] {
	const decisions = new Map(staged.map((entry) => [entry.path, entry.decision.kind]));
	return allTasks.filter((task) => {
		if (undecided.has(task.path) || decisions.get(task.path) === 'done') return false;
		if (!resolveAtRiskFinish(task, after.get(task.path))) return false;
		return decisions.get(task.path) === 'date' || !resolveAtRiskFinish(task, before.get(task.path));
	});
}

/** The quick dates offered for a new date. */
export interface CatchUpDateChoices {
	tomorrow: string;
	/** The coming Monday (a week out when today is Monday). */
	nextMonday: string;
	inTwoWeeks: string;
}

export function catchUpDateChoices(today: string): CatchUpDateChoices {
	const toMonday = ((1 - weekdayOfLocal(today) + 7) % 7) || 7;
	return {
		tomorrow: addDaysLocal(today, 1),
		nextMonday: addDaysLocal(today, toMonday),
		inTwoWeeks: addDaysLocal(today, 14),
	};
}

export interface ApplyDeps {
	policy: Pick<DecisionPolicy, 'start'>;
	getTask: (path: string) => Task | undefined;
	complete: (task: Task) => Promise<unknown>;
	update: (path: string, updates: Partial<Task>) => Promise<void>;
	setStatus: (task: Task, status: string) => Promise<void>;
}

export interface ApplyResult {
	applied: number;
	failed: number;
}

/**
 * Write the staged decisions, in the order they were made. A task that has
 * gone away, or a write that throws, is counted as failed and the rest still
 * run. Skips write nothing.
 */
export async function applyCatchUpDecisions(staged: readonly StagedDecision[], deps: ApplyDeps): Promise<ApplyResult> {
	let applied = 0;
	let failed = 0;
	for (const { path, decision } of staged) {
		if (decision.kind === 'skip') continue;
		const task = deps.getTask(path);
		if (!task) { failed++; continue; }
		try {
			switch (decision.kind) {
				case 'done': await deps.complete(task); break;
				case 'date': await deps.update(path, { [dateField(task, deps.policy)]: decision.date }); break;
				case 'clear-date': await deps.update(path, { due_date: null, due_time: null }); break;
				case 'status': await deps.setStatus(task, decision.status); break;
			}
			applied++;
		} catch {
			failed++;
		}
	}
	return { applied, failed };
}

/** How many staged decisions will write something. */
export function countWrites(staged: readonly StagedDecision[]): number {
	return staged.filter((entry) => entry.decision.kind !== 'skip').length;
}
