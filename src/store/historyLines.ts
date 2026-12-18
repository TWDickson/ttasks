/**
 * The two history properties (`ttask_status_history`, `ttask_archive_history`):
 * plain lists of text lines, oldest first, each starting with a timestamp.
 *
 * Text, not objects: Obsidian's Properties panel and Bases can show and edit a
 * list of text, and show a nested object as an uneditable blob.
 *
 * Pure: no Obsidian dependency.
 */
import { minuteStamp } from '../utils/taskUpdates';

export const statusHistoryLine = (stamp: string, from: string | undefined, to: string): string =>
	from ? `${stamp} ${from} → ${to}` : `${stamp} ${to}`;

export const archiveHistoryLine = (stamp: string, action: string, reason: string): string =>
	`${stamp} ${action}${reason ? ` (${reason})` : ''}`;

/** One stored entry as a line. Archive entries were `{ action, date, reason }` objects until 0.2.18. */
function asLine(entry: unknown): string | null {
	if (entry === null || entry === undefined || entry === '') return null;
	if (typeof entry !== 'object') return String(entry);
	const { action, date, reason } = entry as Record<string, unknown>;
	const at = typeof date === 'string' || date instanceof Date ? new Date(date) : null;
	if (typeof action === 'string' && at && !Number.isNaN(at.getTime())) {
		return archiveHistoryLine(minuteStamp(at), action, typeof reason === 'string' ? reason : '');
	}
	return JSON.stringify(entry);
}

/** The stored list with `line` added, as text throughout, keeping the latest `max`. */
export function appendHistory(stored: unknown, line: string, max: number): string[] {
	const lines = (Array.isArray(stored) ? stored : [stored]).map(asLine).filter((entry): entry is string => entry !== null);
	return [...lines, line].slice(-max);
}
