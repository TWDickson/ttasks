import type { Task } from '../types';
import { localDateString } from '../utils/dateUtils';
import { effectiveDueDate, resolveAtRiskFinish, type ResolvedTaskDate } from '../store/taskSchedule';

export interface StatusSummary {
	dueToday: number;
	overdue: number;
	inProgress: number;
	blocked: number;
	/** Explicit due date the dependency chain can't meet. */
	atRisk: number;
	/** Compact status-bar text — urgency only (overdue + blocked). */
	label: string;
	/** Multi-line hover breakdown of all four counts. */
	tooltip: string;
}

export interface StatusSummaryOptions {
	today?: string;
	blockStatus: string;
	inProgressStatus: string;
	/** Dependency-chain schedule: a task with no due date counts by its
	 *  projected finish, and an unmeetable due date counts as at risk. */
	schedule?: Map<string, ResolvedTaskDate>;
}

function todayString(): string {
	return localDateString();
}

export function buildStatusSummary(tasks: Task[], options: StatusSummaryOptions): StatusSummary {
	const today = options.today ?? todayString();
	let dueToday = 0;
	let overdue = 0;
	let inProgress = 0;
	let blocked = 0;
	let atRisk = 0;

	for (const task of tasks) {
		if (task.is_complete) continue;
		if (task.status === options.blockStatus) blocked += 1;
		if (task.status === options.inProgressStatus) inProgress += 1;
		const resolved = options.schedule?.get(task.path);
		const due = effectiveDueDate(task, resolved);
		if (due !== null) {
			if (due < today) overdue += 1;
			else if (due === today) dueToday += 1;
		}
		if (resolveAtRiskFinish(task, resolved)) atRisk += 1;
	}

	const parts: string[] = [];
	if (overdue > 0) parts.push(`${overdue} overdue`);
	if (blocked > 0) parts.push(`${blocked} blocked`);
	const label = parts.length === 0 ? 'TTasks: all clear' : `TTasks: ${parts.join(' · ')}`;

	const tooltip = [
		`Due today: ${dueToday}`,
		`Overdue: ${overdue}`,
		`In progress: ${inProgress}`,
		`Blocked: ${blocked}`,
		...(atRisk > 0 ? [`At risk: ${atRisk}`] : []),
	].join('\n');

	return { dueToday, overdue, inProgress, blocked, atRisk, label, tooltip };
}
