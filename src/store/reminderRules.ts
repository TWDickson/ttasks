import type { Task } from '../types';
import { daysBetweenLocal } from '../utils/dateUtils';
import { resolveStaleDate } from './statusChanged';

export type ReminderRuleId = 'due-today' | 'due-time-passed' | 'overdue' | 'lead-time' | 'stale';

export interface FiredReminder {
	ruleId: ReminderRuleId;
	taskPath: string;
	taskName: string;
	message: string;
}

export function formatDueTodayMessage(name: string): string {
	return `Due today: ${name}`;
}

export function formatDueTimePassedMessage(name: string, dueTime: string): string {
	return `Due now: ${name} (was ${dueTime})`;
}

export function formatOverdueMessage(name: string): string {
	return `Overdue: ${name}`;
}

export function formatLeadTimeMessage(name: string, daysUntilDue: number): string {
	return `Coming up: ${name} (in ${daysUntilDue} day${daysUntilDue === 1 ? '' : 's'})`;
}

export function formatStaleMessage(name: string, daysInProgress: number): string {
	return `Stale in-progress: ${name} (${daysInProgress} day${daysInProgress === 1 ? '' : 's'})`;
}

export function evaluateReminders(
	task: Task,
	today: string,
	leadDays: number,
	staleDays: number,
	startStatus: string,
	nowTime: string,
	/** The effective due date (`effectiveDueDate`, store/taskSchedule.ts): the
	 *  explicit one, else the dependency-chain projection. Defaults to the
	 *  explicit one. A projected date carries no due time. */
	dueDate: string | null = task.due_date,
): FiredReminder[] {
	if (task.is_complete) return [];
	if (dueDate !== task.due_date) task = { ...task, due_date: dueDate, due_time: null };

	const fired: FiredReminder[] = [];

	const dueToday = checkDueToday(task, today);
	if (dueToday) {
		fired.push(dueToday);
		// A timed task gets a second, later nudge once its time arrives.
		const timePassed = checkDueTimePassed(task, today, nowTime);
		if (timePassed) fired.push(timePassed);
		return fired;
	}

	const overdue = checkOverdue(task, today);
	if (overdue) fired.push(overdue);

	const leadTime = checkLeadTime(task, today, leadDays);
	if (leadTime) fired.push(leadTime);

	const stale = checkStaleInProgress(task, today, staleDays, startStatus);
	if (stale) fired.push(stale);

	return fired;
}

export function checkDueToday(task: Task, today: string): FiredReminder | null {
	if (task.due_date !== today) return null;
	return {
		ruleId: 'due-today',
		taskPath: task.path,
		taskName: task.name,
		message: formatDueTodayMessage(task.name),
	};
}

/**
 * Reminder only — deliberately not an overdue signal. A 09:00 task is not
 * overdue-red at 09:01; overdue styling stays date-based (DT-2).
 */
export function checkDueTimePassed(task: Task, today: string, nowTime: string): FiredReminder | null {
	if (task.is_complete || task.due_date !== today || !task.due_time || task.due_time > nowTime) return null;
	return {
		ruleId: 'due-time-passed',
		taskPath: task.path,
		taskName: task.name,
		message: formatDueTimePassedMessage(task.name, task.due_time),
	};
}

export function checkOverdue(task: Task, today: string): FiredReminder | null {
	if (task.due_date === null || task.due_date >= today || task.is_complete) return null;
	return {
		ruleId: 'overdue',
		taskPath: task.path,
		taskName: task.name,
		message: formatOverdueMessage(task.name),
	};
}

export function checkLeadTime(task: Task, today: string, leadDays: number): FiredReminder | null {
	if (task.due_date === null || task.due_date <= today) return null;
	const daysUntilDue = daysBetweenLocal(today, task.due_date);
	if (daysUntilDue > leadDays) return null;
	return {
		ruleId: 'lead-time',
		taskPath: task.path,
		taskName: task.name,
		message: formatLeadTimeMessage(task.name, daysUntilDue),
	};
}

export function checkStaleInProgress(
	task: Task,
	today: string,
	staleDays: number,
	startStatus: string,
): FiredReminder | null {
	if (task.status !== startStatus) return null;
	const staleAnchor = resolveStaleDate(task.status_changed, task.start_date);
	if (staleAnchor === null) return null;
	const daysInProgress = daysBetweenLocal(staleAnchor, today);
	if (daysInProgress < staleDays) return null;
	return {
		ruleId: 'stale',
		taskPath: task.path,
		taskName: task.name,
		message: formatStaleMessage(task.name, daysInProgress),
	};
}