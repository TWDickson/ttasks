import type { RepeatRule } from './repeat/types';
export type TaskStatus = string;
export type TaskPriority = 'High' | 'Medium' | 'Low' | 'None';
export type TaskRecordType = 'task' | 'project';

export interface Task {
	// File metadata
	id: string;        // 6hex portion of filename
	slug: string;      // slug portion of filename
	path: string;      // full vault path

	// Core fields
	type: TaskRecordType;
	name: string;
	// Area = line of work (Database, General, Work, Home). null = unclassified / inbox.
	area: string | null;
	status: TaskStatus;
	priority: TaskPriority;
	// Multi-value cross-cutting labels (feature, bug, research, etc.). User-configurable.
	labels: string[];

	// Relationships, as vault paths. In memory they carry `.md` (TaskStore resolves
	// each link through the metadata cache); the writer API takes them without.
	parent_task: string | null;
	depends_on: string[];
	blocks: string[];
	blocked_reason: string;
	// When to look at parked work again ("ask them next week"). Only Blocked, Hold
	// and Future tasks carry one; leaving those clears it. Never read by the schedule.
	check_back?: string | null;

	// Assignment
	assigned_to: string;
	source: string;

	// Dates (YYYY-MM-DD strings) and optional time (HH:MM)
	start_date: string | null;
	due_date: string | null;
	due_time: string | null;
	estimated_days: number | null;
	// Project-only scheduling controls. When enabled, inferred scheduling uses
	// working days (Mon-Fri) and skips project holiday dates.
	workweek_only?: boolean;
	holiday_dates?: string[];
	created: string | null;
	completed: string | null;
	// Set whenever status changes; used by stale-in-progress reminder (more reliable than start_date proxy)
	status_changed: string | null;
	// One text line per status change, oldest first (`store/historyLines.ts`). Written by `TaskWriter` only.
	status_history?: string[];

	// Pomodoro time tracking, accumulated across focus sessions. Optional/absent
	// until the first session is logged; the reader defaults missing values to null.
	pomodoro_count?: number | null;   // completed focus sessions
	focused_minutes?: number | null;  // total focused minutes

	// Repeat rule (RP). Stored as the flat `ttask_repeat_*` keys and normalized by
	// `src/repeat/normalize.ts`; null = doesn't repeat. A fixed monthly/yearly
	// rule pins its `monthday`, so a month-end schedule keeps its day (RP-1).
	repeat: RepeatRule | null;
	// Why a hand-edited repeat rule couldn't be read — derived, never stored. The
	// rule is then null (the task doesn't repeat) rather than a silent guess.
	repeat_warning?: string | null;

	// Free-form body content (everything after frontmatter)
	notes: string;

	// Optional per-task reminder behaviour override
	// 'urgent': bypass quiet hours; 'mute': suppress all reminders for this task
	reminder_override?: 'urgent' | 'mute' | null;

	// The instance this one was spawned from (RP-3), as a path. Stable series
	// identity: the duplicate-spawn guard matches on it, so renaming a repeating
	// task can't make it spawn twice. Set only on spawned instances.
	repeat_of?: string | null;

	// Derived flags — computed at load time, not stored in frontmatter
	is_complete: boolean;
	// True in the configured Cancelled status. Absent reads as false; see `isClosed`.
	is_cancelled?: boolean;
	is_inbox: boolean;  // true when area is null (task hasn't been classified into a line of work)
}

export type TaskCreateInput = Omit<Task, 'id' | 'slug' | 'path' | 'blocks' | 'is_complete' | 'is_cancelled' | 'is_inbox' | 'status_changed' | 'status_history'>;
