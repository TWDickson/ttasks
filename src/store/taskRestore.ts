import type { Task } from '../types';

/**
 * Build the update payload to reopen a completed or cancelled task.
 * Clears: is_complete, completed, blocked_reason
 * Sets: status to the first configured status (the user's "open" status).
 */
export function buildRestoreInput(firstStatus: string): Partial<Task> {
	return {
		status: firstStatus,
		is_complete: false,
		is_cancelled: false,
		completed: null,
		blocked_reason: '',
	};
}
