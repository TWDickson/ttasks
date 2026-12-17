import type { Task } from '../types';

/**
 * Closed work: complete, or in the configured Cancelled status. Closed tasks
 * are hidden by default, can be archived, never count as due, and hold nothing
 * up. `is_complete` still means "finished": use it where the difference
 * matters (a "Completed" label, progress counts, recurrence).
 */
export function isClosed(task: Pick<Task, 'is_complete' | 'is_cancelled'>): boolean {
	return task.is_complete || task.is_cancelled === true;
}

/** The flags a task's status sets. The one place they are derived. */
export function statusFlags(
	status: string,
	policy: { readonly completion: string; readonly cancelled: string | null },
): Pick<Task, 'is_complete' | 'is_cancelled'> {
	const is_complete = status === policy.completion;
	return { is_complete, is_cancelled: !is_complete && policy.cancelled !== null && status === policy.cancelled };
}
