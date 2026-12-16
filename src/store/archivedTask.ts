/**
 * A task note in the archive folder, as the Logbook lists it beside live
 * completed tasks (feedback 2026-12-08).
 *
 * It's a whole `Task`, so the board's search, filters, sorting and grouping
 * treat both alike, with two differences: the body isn't read, so `notes` is
 * empty and search can't match it; and it's not in `TaskStore`, so nothing
 * that works on a store path (detail pane, context menu, multi-select) applies.
 *
 * Pure module — no Obsidian imports.
 */
import type { Task } from '../types';

export interface ArchivedTask extends Task {
	archived: true;
}

export function isArchivedTask(task: Task): task is ArchivedTask {
	return (task as Partial<ArchivedTask>).archived === true;
}

/**
 * Live tasks plus the archived ones. The archive is re-read a moment after the
 * store changes, so a task just restored can be in both; the live one wins.
 */
export function withArchived(live: Task[], archived: readonly ArchivedTask[]): Task[] {
	if (archived.length === 0) return live;
	const liveIds = new Set(live.map((task) => task.id));
	return [...live, ...archived.filter((task) => !liveIds.has(task.id))];
}
