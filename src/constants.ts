/**
 * Shared constants for TTasks.
 *
 * Keep cross-cutting timing, renderer, and UI limits in one place so behavior
 * changes have a single source of truth.
 */

import type { Task, TaskPriority, TaskRecordType } from './types';
import type { TaskViewRenderer } from './settings/types';

/**
 * The canonical priority list, in display / sort order (highest first).
 * Single source of truth for the filter bar, engine ordering, schema options,
 * and detail-panel options. `satisfies` keeps it in lockstep with TaskPriority.
 */
export const PRIORITIES = ['High', 'Medium', 'Low', 'None'] as const satisfies readonly TaskPriority[];

/**
 * The two record kinds a TTasks note can be. Used to validate the `type`
 * frontmatter field at the read boundary.
 */
export const TASK_RECORD_TYPES = ['task', 'project'] as const satisfies readonly TaskRecordType[];

/**
 * The allowed values of the optional per-task `reminder_override` field.
 */
export const REMINDER_OVERRIDES = ['urgent', 'mute'] as const satisfies readonly NonNullable<Task['reminder_override']>[];

/**
 * Maps each TaskPriority to an Obsidian CSS variable string.
 * Import this in any component that needs to colour-code by priority.
 */
export const PRIORITY_COLORS: Record<TaskPriority, string> = {
	High:   'var(--color-red)',
	Medium: 'var(--color-orange)',
	Low:    'var(--color-blue)',
	None:   'var(--text-faint)',
};

/**
 * The colour for a priority — always a string, so call sites need no fallback.
 * `PRIORITIES` covers the whole `TaskPriority` union and `fileToTask` coerces
 * the frontmatter value through it, so the map is total by construction; the
 * `?? None` this replaced at five sites was unreachable at all five.
 */
export function priorityColor(priority: TaskPriority): string {
	return PRIORITY_COLORS[priority] ?? PRIORITY_COLORS.None;
}

export const REMINDER_POLL_INTERVAL_MS = 5 * 60 * 1_000;
export const NOTICE_DURATION_MS = 8_000;
export const AUTO_ARCHIVE_CHECK_INTERVAL_MS = 60 * 60 * 1_000;
export const VAULT_MODIFY_DEBOUNCE_MS = 300;
export const METADATA_CACHE_TIMEOUT_MS = 10_000;

export const MAX_REL_TREE_DEPTH = 5;
export const MAX_REL_TREE_NODES = 60;

export const RENDERER_LIST = 'list' as const;
export const RENDERER_KANBAN = 'kanban' as const;
export const RENDERER_AGENDA = 'agenda' as const;
export const RENDERER_GRAPH = 'graph' as const;
export const RENDERER_ARCHIVE = 'archive' as const;
export const RENDERER_TODAY = 'today' as const;

export type RendererType = TaskViewRenderer;

export const REMINDER_SNOOZE_HOURS = 4;
export const REMINDER_LEAD_DAYS = 7;
export const REMINDER_STALE_DAYS = 14;

export const ARCHIVE_HISTORY_MAX_ENTRIES = 50;
export const DEFAULT_ARCHIVE_DAYS_AFTER_COMPLETE = 45;
