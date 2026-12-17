import type { Task } from '../types';
import { isClosed } from '../utils/taskClosed';

export function canShowInlineReopen(viewId: string, task: Pick<Task, 'is_complete' | 'is_cancelled'>): boolean {
	return viewId === 'logbook' && isClosed(task);
}
