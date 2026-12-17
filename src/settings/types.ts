import type { GroupField, QuerySpec, SortField } from '../query/types';
import type { Task } from '../types';
import type { WeekStartSetting } from '../utils/dateUtils';
import type { NotesPolicy, TaskJsonMode } from '../integration/taskJsonExport';
import type { PomodoroLogSplit } from '../integration/pomodoroLog';
import type { PomodoroAlertSound } from '../integration/pomodoroSounds';
import type { SharePayloadFormat, ShareOutputFormat, SharePreamblePreset, SharePreamblePresetId } from '../integration/sharePreamble';
export type FabPosition = 'right' | 'left' | 'hidden';
export type QuickActionId = 'none' | 'start' | 'complete' | 'block' | 'defer';
/**
 * How a view draws its tasks. `'today'` is built-in only: it isn't in the set a
 * stored custom view may hold (`TASK_VIEW_RENDERERS`), because its sections are
 * fixed rather than driven by the query's grouping.
 */
export type TaskViewRenderer = 'list' | 'kanban' | 'agenda' | 'graph' | 'today';
export type LogbookRendererMode = 'list' | 'kanban';
export type OverviewGraphGrouping = 'project' | 'dependency' | 'none';

export interface CaptureSourceDefaults {
	area: string | null;
	labels: string[];
	status: string | null;
	priority: Task['priority'] | null;
	assignedTo: string | null;
}

export interface HolidayEntry {
	/** Anchor date, YYYY-MM-DD. When repeatYearly is true only the MM-DD matters. */
	date: string;
	/** Human-readable label (e.g. "Christmas Day"). May be empty. */
	name: string;
	/** When true, the holiday applies to this MM-DD in every year. */
	repeatYearly: boolean;
}

export interface CaptureSourceConfig {
	path: string;
	includeSubdirectories: boolean;
	mode: 'auto-capture' | 'manual' | 'auto-promote';
	sectionFilter: string;
	inheritDateFromFilename: boolean;
	defaults: CaptureSourceDefaults;
}

export interface TaskViewPresentation {
	hierarchy: 'flat' | 'tree';
	graphMode: 'dependency' | 'overview';
}

export interface CustomTaskViewDefinition {
	id: string;
	name: string;
	icon: string | null;
	renderer: TaskViewRenderer;
	query: QuerySpec;
	presentation: TaskViewPresentation;
}

export const QUICK_ACTION_LABELS: Record<QuickActionId, string> = {
	none: 'None',
	start: 'Start',
	complete: 'Complete',
	block: 'Block',
	defer: 'Defer',
};

export const QUICK_ACTION_OPTIONS: Array<{ value: QuickActionId; label: string }> = [
	{ value: 'none', label: QUICK_ACTION_LABELS.none },
	{ value: 'start', label: QUICK_ACTION_LABELS.start },
	{ value: 'complete', label: QUICK_ACTION_LABELS.complete },
	{ value: 'block', label: QUICK_ACTION_LABELS.block },
	{ value: 'defer', label: QUICK_ACTION_LABELS.defer },
];

export interface QuickActionsSettings {
	startStatus: string;
	blockStatus: string;
	/**
	 * The "deliberate pause" status — awaiting delegated work, or bumped by
	 * another priority — as distinct from `blockStatus`'s external impediment.
	 * Not a quick action itself; it lives here so the two cascade statuses are
	 * configured side by side (see `computeImpediments`).
	 */
	holdStatus: string;
	deferDays: number;
}

export interface RemindersSettings {
	enabled: boolean;
	// Rule toggles
	ruleDueToday: boolean;
	ruleOverdue: boolean;
	ruleStaleInProgress: boolean;
	ruleLeadTime: boolean;
	// Rule parameters
	leadTimeDays: number;
	staleThresholdDays: number;
	// Quiet hours (0–23; if quietEnd < quietStart, wraps midnight)
	quietHoursEnabled: boolean;
	quietStart: number;
	quietEnd: number;
}

export type KanbanCardField = 'area' | 'dueDate' | 'labels' | 'depCount';

export type ArchiveMode = 'manual' | 'scheduled';

export interface ArchiveSettings {
	mode: ArchiveMode;
	daysAfterComplete: number;
}

export type StatusBarClickTarget = 'agenda' | 'board' | 'today';

export interface StatusBarSettings {
	/** Hide the desktop status-bar item entirely when nothing is overdue/blocked. */
	hideWhenZero: boolean;
	/** Which view the status-bar click opens. */
	clickTarget: StatusBarClickTarget;
}

/**
 * `digital` — plain MM:SS text (original behaviour).
 * `ring` — a radial progress ring around the MM:SS text.
 * `ring-plain` — the ring with no numbers at all, just the sweep ticking down
 * (ADHD-friendly: nothing to fixate on counting down second by second).
 */
export type PomodoroDialStyle = 'digital' | 'ring' | 'ring-plain';

export interface PomodoroSettings {
	focusMinutes: number;
	shortBreakMinutes: number;
	longBreakMinutes: number;
	/** Take a long break after this many completed focus phases. */
	longBreakInterval: number;
	/** How the running timer is drawn in the Pomodoro pane. */
	dialStyle: PomodoroDialStyle;
	/** Auto-start the next phase when one completes, vs. waiting for the user. */
	autoStartNext: boolean;
	/** Append each completed focus session to a CSV log file. */
	logEnabled: boolean;
	/** Folder for the CSV session log; '' = the tasks folder. */
	logFolder: string;
	/** Split the log into one file per year / month, or keep one file. */
	logSplit: PomodoroLogSplit;
	/** Alert loudness, 0–100; 0 turns the sound off. */
	alertVolume: number;
	/** Sound played when a focus session ends (rest is next). */
	focusEndSound: PomodoroAlertSound;
	/** Sound played when a break ends (work is next). */
	breakEndSound: PomodoroAlertSound;
	/** Desktop: also raise an OS notification when a phase ends. */
	systemNotification: boolean;
	/**
	 * When you Stop mid-focus, log the elapsed minutes (as a partial session)
	 * instead of discarding them. Partial sessions add to `focused_minutes` but do
	 * not increment `pomodoro_count`.
	 */
	logPartialOnStop: boolean;
	/**
	 * Desktop: closing Obsidian while a session runs asks first — stop and log,
	 * discard, or keep running — like closing an unsaved document.
	 */
	confirmQuitWhileRunning: boolean;
}

export interface TTasksSettings {
	tasksFolder: string;
	editorSuggestTrigger: string;
	captureSources: CaptureSourceConfig[];
	captureSourceDefaultMode: CaptureSourceConfig['mode'];
	captureSourceDefaultDefaults: CaptureSourceDefaults;
	fabPosition: FabPosition;
	logbookRendererMode: LogbookRendererMode;
	/** First day of the calendar week (agenda This Week / Next Week buckets).
	 *  `system` follows the device locale. */
	weekStartsOn: WeekStartSetting;
	overviewGraphGrouping: OverviewGraphGrouping;
	overviewGraphShowCompleted: boolean;
	/** Project note paths the user has hidden from the dependency graph via the
	 *  project filter (GP3). Stale entries (deleted projects) are ignored. */
	graphHiddenProjects: string[];
	graphDiagnosticsEnabled: boolean;
	customViews: CustomTaskViewDefinition[];
	/** Built-in view ids the user has hidden from the board rail. Hidden views
	 *  stay resolvable by id (protocol / jump), they just don't show in the rail. */
	hiddenBuiltinViews: string[];
	statuses: string[];
	completionStatus: string;
	/**
	 * The status meaning "not near-term yet". Like `quickActions.holdStatus` it
	 * can be `''` — a vault with no such status must not fall back to one, or
	 * every task would read Future-upstream. See `StatusPolicy.future`.
	 */
	futureStatus: string;
	/**
	 * The status meaning "won't be done". Tasks in it are closed without being
	 * complete. `''` when the vault has none. See `StatusPolicy.cancelled`.
	 */
	cancelledStatus: string;
	statusColors: Record<string, string>;
	areas: string[];
	areaColors: Record<string, string>;
	/** Per-area "skip weekends & holidays" toggle. Areas present here drive their
	 *  tasks' working calendar; areas absent fall back to legacy per-task
	 *  workweek_only. Personal areas leave this off (weekend scheduling allowed);
	 *  work areas turn it on. */
	areaWorkweek: Record<string, boolean>;
	/** Universal holidays skipped by any area whose workweek toggle is on.
	 *  Replaces per-task holiday_dates as the source of truth. Each entry has a
	 *  date, an optional name, and a yearly-repeat flag. */
	holidays: HolidayEntry[];
	labelValues: string[];
	labelColors: Record<string, string>;
	quickActions: QuickActionsSettings;
	reminders: RemindersSettings;
	archive: ArchiveSettings;
	statusBar: StatusBarSettings;
	pomodoro: PomodoroSettings;
	kanbanCardFields: KanbanCardField[];
	kanbanCollapsedColumns: string[];
	/** Per-view "Show completed" choice, keyed by view id. Unset views fall back
	 *  to defaultCompletedVisibility. */
	showCompletedByViewId: Record<string, boolean>;
	/** Per-view "Group by" override for list-rendered views, keyed by view id.
	 *  Unset views use the view's own default grouping. */
	listGroupOverrideByViewId: Record<string, GroupField | 'none'>;
	/** Per-view "Sort by" override for list-rendered views, keyed by view id.
	 *  Unset views use the view's own default sort. */
	listSortOverrideByViewId: Record<string, { field: SortField; direction: 'asc' | 'desc' }>;
	/** Last-used state of the Share/Sync export tab, so reopening the modal picks
	 *  up where the previous share left off instead of resetting to defaults. */
	shareSync: ShareSyncSettings;
}

/**
 * Remembered Share/Sync export choices. Filter facets are stored as the raw
 * values the user selected; entries naming an area/label/status/project that no
 * longer exists are simply inert (they match nothing), so no pruning is needed.
 */
export interface ShareSyncSettings {
	mode: TaskJsonMode;
	outputFormat: ShareOutputFormat;
	/** Wire format of the data block — JSON, or the denser export-only TOON. */
	payloadFormat: SharePayloadFormat;
	/** How much of each note body ships (the dominant lever on export size). */
	notesPolicy: NotesPolicy;
	preamblePreset: SharePreamblePresetId;
	/** User-edited preamble body. Empty means "use the preset's own text". */
	customPreamble: string;
	/**
	 * The live preamble preset library. Seeded from the bundled presets and then
	 * owned by the user — they tune the wording, add their own, and restore a
	 * bundled one they've edited. `mergePresetLibrary` reconciles this against the
	 * bundle on load so a preset added in a later release still appears.
	 */
	preamblePresets: SharePreamblePreset[];
	areas: string[];
	projects: string[];
	statuses: string[];
	labels: string[];
	includeCompleted: boolean;
	/** Completed-work window in days; null = all completed work. */
	completedWithinDays: number | null;
}
