/* Fixture data + a live in-memory plugin/store mock for the visual test rig.
   The store actually mutates its writable, so drag-drop, status changes, and
   detail edits update the UI just like the real plugin. */

import { createMemoryDeviceStore, type DeviceStore } from '../src/utils/deviceStore';
import { get, writable, type Writable } from 'svelte/store';
import type { Task, TaskPriority, TaskStatus } from '../src/types';
import type { ExternalTask } from '../src/integration/types';
import type { ArchivedTask } from '../src/store/archivedTask';
import { PomodoroService } from '../src/store/PomodoroService';
import { DEFAULT_POMODORO_CONFIG } from '../src/integration/pomodoro';
import type { PomodoroSettings } from '../src/settings/types';
import { normalizeColorMap } from '../src/settings/defaults';
import type { BoardHost, BoardSettings, CatchUpHost, CreateTaskHost, DetailHost, DetailSettings, FocusUntilHost, ShareSyncHost, ShareSyncSettings } from '../src/components/hosts';
import { MarkdownRenderer } from './obsidian-shim';
import type { TaskRecordType } from '../src/types';
import type { CreateTaskOptions } from '../src/modals/CreateTaskModal';
import { buildStatusPolicy, type StatusPolicy, type StatusPolicySettings } from '../src/settings/statusPolicy';
import type { BadgeColorSettings } from '../src/utils/badgePalette';
import { SHARE_PREAMBLE_PRESETS } from '../src/integration/sharePreamble';
import { buildTaskRefIndex, resolveTaskRef } from '../src/utils/taskRef';
import { buildTaskSchedule } from '../src/store/taskSchedule';
import { statusFlags } from '../src/utils/taskClosed';
import { localDateString } from '../src/utils/dateUtils';
import { addTaskUpdate, minuteStamp } from '../src/utils/taskUpdates';
import type { DerivedStateContext } from '../src/integration/taskDerivedState';

const COMPLETION_STATUS = 'Done';

/* The rig runs its own fictional status set rather than DEFAULT_STATUSES. Colours go
   through normalizeColorMap — the same call the plugin makes on load — so the rig
   renders the real resolved palette instead of a hand-written map that silently
   dropped statuses onto the --interactive-accent fallback. */
const RIG_STATUSES = ['Active', 'Future', 'In Progress', 'Blocked', 'Hold', 'Cancelled', 'Done'];

function isoDaysFromToday(days: number): string {
	const d = new Date();
	d.setDate(d.getDate() + days);
	return d.toISOString().slice(0, 10);
}

let seq = 0;
export function makeTask(overrides: Partial<Task> & { name: string }): Task {
	seq += 1;
	const id = seq.toString(16).padStart(6, '0');
	const slug = overrides.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 24);
	const status = (overrides.status ?? 'Active') as TaskStatus;
	return {
		id,
		slug,
		path: `Planner/Tasks/${id}-${slug}.md`,
		type: 'task',
		area: null,
		priority: 'None' as TaskPriority,
		labels: [],
		parent_task: null,
		depends_on: [],
		blocks: [],
		blocked_reason: '',
		assigned_to: '',
		source: '',
		start_date: null,
		due_date: null,
		due_time: null,
		estimated_days: null,
		created: isoDaysFromToday(-14),
		completed: null,
		status_changed: isoDaysFromToday(-3),
		repeat: null,
		notes: '',
		reminder_override: null,
		is_inbox: overrides.area == null,
		is_complete: status === COMPLETION_STATUS,
		is_cancelled: status === 'Cancelled',
		...overrides,
		status,
	};
}

function stripMd(path: string): string {
	return path.replace(/\.md$/, '');
}

/* Fixture content is deliberately fictional (Bikini Bottom) so screenshots and
   shared rig output can never contain anything from a real vault. Keep it that
   way: the *shape* of each task below is what matters — overdue, long-name wrap,
   the three-label stress row, the cross-project dependency, the Hold cascade —
   so rename freely but don't drop a role. */
export function buildFixtureTasks(): Task[] {
	const project = makeTask({
		name: 'Krusty Krab Menu Relaunch',
		type: 'project',
		area: 'Krusty Krab',
		priority: 'High',
		start_date: isoDaysFromToday(-10),
		due_date: isoDaysFromToday(20),
		estimated_days: 30,
		notes: 'Summer flagship. New wrapper design plus a `Krabby Patty` deluxe tier.\n\nMr. Krabs wants costs down and prices up.',
	});

	const wireframes = makeTask({
		name: 'Finish the new Krabby Patty wrapper design',
		area: 'Krusty Krab',
		priority: 'High',
		labels: ['feature'],
		parent_task: stripMd(project.path),
		start_date: isoDaysFromToday(-6),
		due_date: isoDaysFromToday(-2), // overdue
		estimated_days: 4,
		status: 'In Progress',
		// The detail scene opens this one: an Updates section, older `##` dated headings, and more than fit.
		notes: [
			'Overdue on purpose — exercises the red badge + name treatment.',
			`## Updates\n\n### ${isoDaysFromToday(-1)}T16:20-05:00 Second draft\nSent to Squidward. He sighed, which counts as **approval**.`,
			`## ${isoDaysFromToday(-5)}T09:10\nSponge-proof paper ordered.`,
			`## ${isoDaysFromToday(-4)}: samples\n- Wax: too shiny\n- Kelp: just right`,
			`## ${isoDaysFromToday(-3)}\nWaiting on the printer.`,
		].join('\n\n'),
		status_history: [`${isoDaysFromToday(-9)}T08:00-05:00 Active`, `${isoDaysFromToday(-6)}T09:05-05:00 Active → In Progress`],
	});

	const implement = makeTask({
		name: 'Install the deluxe self-flipping spatula rig above the grill without alerting Plankton',
		area: 'Krusty Krab',
		priority: 'Medium',
		labels: ['feature'],
		parent_task: stripMd(project.path),
		depends_on: [stripMd(wireframes.path)],
		due_date: isoDaysFromToday(6),
		estimated_days: 3,
	});

	const review = makeTask({
		name: 'Taste test with Mr. Krabs',
		area: 'Krusty Krab',
		priority: 'Low',
		labels: ['research'],
		parent_task: stripMd(project.path),
		depends_on: [stripMd(implement.path)],
		estimated_days: 1,
	});

	// P2 stress row: overdue + three labels + a child (chevron) to rag the meta strip
	const stress = makeTask({
		name: 'Repaint the Krusty Krab sign before the health inspection',
		area: 'Krusty Krab',
		priority: 'High',
		labels: ['feature', 'bug', 'research'],
		parent_task: stripMd(project.path),
		due_date: isoDaysFromToday(-3),
		status: 'In Progress',
	});

	const stressChild = makeTask({
		name: 'Scrape the barnacles off first',
		labels: ['bug'],
		parent_task: stripMd(stress.path),
	});

	// Second project — gives the graph a second swim lane so the lane tints and the
	// project filter have something to act on.
	const apiProject = makeTask({
		name: 'Jellyfishing Season Prep',
		type: 'project',
		area: 'Jellyfish Fields',
		priority: 'Medium',
		start_date: isoDaysFromToday(-4),
		due_date: isoDaysFromToday(25),
		estimated_days: 20,
	});

	const blocked = makeTask({
		name: 'Repair the good jellyfishing net',
		area: 'Jellyfish Fields',
		priority: 'High',
		labels: ['bug'],
		status: 'Blocked',
		parent_task: stripMd(apiProject.path),
		blocked_reason: 'Patrick borrowed it and will not admit where it went',
		due_date: isoDaysFromToday(1),
	});

	const apiEndpoints = makeTask({
		name: 'Catch a jellyfish for the county fair',
		area: 'Jellyfish Fields',
		priority: 'Medium',
		labels: ['feature'],
		parent_task: stripMd(apiProject.path),
		// Cross-project dependency: also waits on the menu-relaunch taste test, so
		// focusing one lane pulls the connected task in the other into focus and
		// soft-tints that lane (exercises the lane-focus spillover).
		depends_on: [stripMd(blocked.path), stripMd(review.path)],
		due_date: isoDaysFromToday(10),
		estimated_days: 4,
	});

	// Hold cascade pair: the delegated task is on Hold, so the task waiting on it
	// inherits a "Hold upstream" badge while its own status stays Active. Held is
	// the weaker signal, so a task reaching both this and `blocked` reads Blocked.
	const delegated = makeTask({
		name: 'Get Squidward to approve the new uniforms',
		area: 'Krusty Krab',
		status: 'Hold',
		blocked_reason: 'Delegated to Squidward; he is on his break',
		check_back: isoDaysFromToday(0), // Today's Check back section
		due_date: isoDaysFromToday(6),
	});

	const awaitingDelegate = makeTask({
		name: 'Print the updated employee handbook',
		area: 'Krusty Krab',
		priority: 'Medium',
		labels: ['docs'],
		// The second dep points at a note that isn't in the store — a link left
		// dangling by a delete or a move out of the tasks folder. It must render
		// as `Missing task (a1b2c3)` with the warning chip treatment, never as the
		// slug `deleted-supplier-quote` dressed up as a real title.
		depends_on: [stripMd(delegated.path), 'Tasks/a1b2c3-deleted-supplier-quote'],
		due_date: isoDaysFromToday(12),
	});

	// Two causes at the same strength: the graph's "Hold upstream" badge steps
	// through both (`delegated` is in another lane).
	const heldToo = makeTask({
		name: 'Order the new uniform fabric',
		area: 'Krusty Krab',
		status: 'Hold',
		parent_task: stripMd(project.path),
	});
	const awaitingBoth = makeTask({
		name: 'Hand out the new uniforms',
		area: 'Krusty Krab',
		parent_task: stripMd(project.path),
		depends_on: [stripMd(delegated.path), stripMd(heldToo.path)],
	});

	// Undated, unlinked Future work: shares one row of its lane on the graph.
	const somedays = ['Neon sign for the drive-through', 'Pretty Patties revival', 'Second register', 'Patio umbrellas']
		.map((name) => makeTask({ name, area: 'Krusty Krab', status: 'Future', parent_task: stripMd(project.path) }));

	const today = makeTask({
		name: 'Walk Gary',
		area: 'Pineapple',
		due_date: isoDaysFromToday(0),
		repeat: { every: 1, unit: 'week' },
	});

	const inbox = makeTask({
		name: 'Read that book about mayonnaise being an instrument',
		priority: 'Low',
	});

	const done = makeTask({
		name: 'Buy a spare spatula',
		area: 'Pineapple',
		status: 'Done',
		completed: isoDaysFromToday(-1),
		due_date: isoDaysFromToday(-1),
	});

	// Finished chain (#16): two completed, linked tasks in the menu project, dated
	// earlier than everything open. The graph must sink them below the lane's open
	// work rather than float them to the top by date.
	const recipeDraft = makeTask({
		name: 'Draft the deluxe patty recipe',
		area: 'Krusty Krab',
		priority: 'High',
		parent_task: stripMd(project.path),
		start_date: isoDaysFromToday(-12),
		status: 'Done',
		completed: isoDaysFromToday(-11),
	});

	const recipeLock = makeTask({
		name: 'Lock the recipe in the safe',
		area: 'Krusty Krab',
		parent_task: stripMd(project.path),
		depends_on: [stripMd(recipeDraft.path)],
		status: 'Done',
		completed: isoDaysFromToday(-10),
	});

	const doneOld = makeTask({
		name: 'Renew boating school licence',
		area: 'Pineapple',
		status: 'Done',
		completed: isoDaysFromToday(-40),
	});

	// Reverse-index blocks
	wireframes.blocks = [stripMd(implement.path)];
	implement.blocks = [stripMd(review.path)];
	review.blocks = [stripMd(apiEndpoints.path)];
	blocked.blocks = [stripMd(apiEndpoints.path)];
	recipeDraft.blocks = [stripMd(recipeLock.path)];

	return [project, wireframes, implement, review, stress, stressChild, apiProject, blocked, apiEndpoints, delegated, awaitingDelegate, heldToo, awaitingBoth, ...somedays, today, inbox, done, recipeDraft, recipeLock, doneOld];
}

/**
 * The rig's settings blob. Mostly opaque — it merges whatever `data.json`
 * carries — but every field the rig or the components read back is typed against
 * the plugin's own definitions, so drift fails the type-check here instead of
 * surfacing as an `unknown` at the use site or a blank page in the browser.
 */
export type RigSettings = Record<string, unknown>
	& StatusPolicySettings
	& BadgeColorSettings
	& BoardSettings
	& DetailSettings
	& ShareSyncSettings
	& { pomodoro: PomodoroSettings; reminders: { staleThresholdDays: number } };

export interface RigPlugin {
	app: Record<string, unknown>;
	manifest: { id: string };
	settings: RigSettings;
	/** Mirrors TTasksPlugin.statusPolicy — the views read status pointers off this. */
	statusPolicy: StatusPolicy;
	deviceStore: DeviceStore;
	/** Typed against every host's slice, so a signature drift is a compile error. */
	taskStore: BoardHost['taskStore'] & DetailHost['taskStore'] & CreateTaskHost['taskStore'];
	/** Captured (non-TTasks) tasks. Empty in the rig, but must match the real type. */
	scanEngine: { tasks: Writable<ExternalTask[]> };
	archiveService: BoardHost['archiveService'];
	pomodoroService: PomodoroService;
	activeTaskPath: Writable<string | null>;
	focusedTaskPath: Writable<string | null>;
	activeViewMode: Writable<string | null>;
	saveSettings: () => Promise<void>;
	settingsRevision: Writable<number>;
	promoteCapturedTask: BoardHost['promoteCapturedTask'];
	confirm: BoardHost['confirm'];
	openGraphFullscreen: BoardHost['openGraphFullscreen'];
	openCatchUp: BoardHost['openCatchUp'];
	runQuickAction: BoardHost['runQuickAction'];
	taskSchedule: CatchUpHost['taskSchedule'];
	editSmartList: BoardHost['editSmartList'];
	renderMarkdown: DetailHost['renderMarkdown'];
	openFocusUntil: DetailHost['openFocusUntil'];
	updateSettings: (patch: Partial<RigSettings>) => Promise<void>;
	openCreateTask: (type: TaskRecordType, options?: CreateTaskOptions) => void;
	notify: BoardHost['notify'];
	taskJsonValidValues: ShareSyncHost['taskJsonValidValues'];
	taskDerivedStateContext: ShareSyncHost['taskDerivedStateContext'];
	exportTasksToJsonFrom: ShareSyncHost['exportTasksToJsonFrom'];
	applyImportPlan: ShareSyncHost['applyImportPlan'];
	openPluginSettings: () => void;
	showTaskContextMenu: (task: Task, event: MouseEvent) => void;
	triggerTaskHoverPreview: (path: string, event: MouseEvent) => void;
	openCapturedTask: (task: Task) => Promise<void>;
}

export interface RigPluginOptions {
	tasks?: Task[];
	/** Real plugin settings (e.g. from the vault's data.json) — merged over rig defaults. */
	settings?: Record<string, unknown>;
}

export function buildRigPlugin(options: RigPluginOptions = {}): RigPlugin {
	const tasks = writable<Task[]>(options.tasks ?? buildFixtureTasks());
	const activeTaskPath = writable<string | null>(null);
	const focusedTaskPath = writable<string | null>(null);
	const activeViewMode = writable<string | null>(null);
	const settingsRevision = writable(0);
	// The Logbook lists archived notes beside live completed tasks.
	const archivedTask = (path: string, name: string, extra: Partial<Task>): ArchivedTask => ({
		...buildFixtureTasks()[0],
		id: path.split('/').pop()!.slice(0, 6), slug: '', path, name,
		type: 'task', status: COMPLETION_STATUS, priority: 'None', labels: [],
		parent_task: null, depends_on: [], blocks: [], notes: '',
		start_date: null, due_date: null, due_time: null, repeat: null,
		is_complete: extra.status !== 'Cancelled', is_cancelled: extra.status === 'Cancelled', is_inbox: false, archived: true,
		...extra,
	});
	let archived: ArchivedTask[] = [
		archivedTask('Planner/Archive/2026/09/a1b2c3-fry-the-first-patty.md', 'Fry the first Krabby Patty', { completed: '2026-09-14', area: 'Krusty Krab', labels: ['feature'] }),
		archivedTask('Planner/Archive/2026/09/d4e5f6-polish-the-boat.md', 'Polish the boatmobile', { completed: '2026-09-03', area: null }),
		archivedTask('Planner/Archive/2026/08/0a1b2c-jellyfish-permit.md', 'Renew the jellyfishing permit', { completed: null, status: 'Cancelled', area: 'Jellyfish Fields' }),
	];
	const completionStatus = (options.settings?.completionStatus as string) ?? COMPLETION_STATUS;

	const findByPath = (pathLike: string): Task | null => {
		const normalized = stripMd(pathLike);
		return get(tasks).find((t) => stripMd(t.path) === normalized) ?? null;
	};

	const patchTask = (pathLike: string, updates: Partial<Task>): void => {
		const normalized = stripMd(pathLike);
		tasks.update((all) => all.map((t) => {
			if (stripMd(t.path) !== normalized) return t;
			const next = { ...t, ...updates };
			Object.assign(next, statusFlags(next.status, buildStatusPolicy(settings)));
			return next;
		}));
	};

	const taskStore: RigPlugin['taskStore'] = {
		tasks,
		resolveRef: (pathLike) => resolveTaskRef(pathLike, buildTaskRefIndex(get(tasks))),
		getByPath: (path: string) => findByPath(path) ?? undefined,
		openDetail: async (path: string) => activeTaskPath.set(path),
		openFile: async (path: string) => console.info('[rig] openFile', path),
		restore: async (path: string) => patchTask(path, { status: 'Active', completed: null }),
		update: async (path: string, updates: Partial<Task>) => patchTask(path, updates),
		updateNotes: async (path: string, notes: string) => { patchTask(path, { notes }); return notes; },
		addTaskUpdate: async (path: string, text: string) => {
			const notes = addTaskUpdate(findByPath(path)?.notes ?? '', text, minuteStamp());
			patchTask(path, { notes });
			return notes;
		},
		delete: async (path: string) => tasks.update((all) => all.filter((t) => stripMd(t.path) !== stripMd(path))),
		updateParentTask: async (path: string, parent: string | null) => patchTask(path, { parent_task: parent }),
		completeAndRecur: async () => null,
		addDependency: async (path: string, dep: string) => {
			const task = findByPath(path);
			if (task) patchTask(path, { depends_on: [...task.depends_on, dep] });
		},
		removeDependency: async (path: string, dep: string) => {
			const task = findByPath(path);
			if (task) patchTask(path, { depends_on: task.depends_on.filter((d) => stripMd(d) !== stripMd(dep)) });
		},
		setStatus: async (task: Task, status: string) => {
			patchTask(task.path, {
				status,
				completed: status === completionStatus ? new Date().toISOString().slice(0, 10) : null,
			});
		},
		create: async (input: { name?: string } & Partial<Task>) => {
			const created = makeTask({ name: input.name ?? 'Untitled', ...input });
			tasks.update((all) => [...all, created]);
			return created;
		},
	};

	const defaultSettings: Record<string, unknown> = {
			taskFolder: 'Planner/Tasks',
			customViews: [
				{
					id: 'rig-smart',
					name: 'High Priority',
					source: 'custom',
					renderer: 'list',
					query: {
						filter: { logic: 'and', conditions: [{ field: 'priority', operator: 'is', value: 'High' }] },
						sort: [],
						group: { kind: 'none' },
					},
					presentation: { hierarchy: 'flat', graphMode: 'dependency' },
				},
			],
			statuses: RIG_STATUSES,
			statusColors: normalizeColorMap(RIG_STATUSES, {
				Active: 'var(--color-cyan)',
				'In Progress': 'var(--color-blue)',
				Blocked: 'var(--color-red)',
				Hold: 'var(--color-yellow)',
				Done: 'var(--color-green)',
			}),
			areaColors: { 'Krusty Krab': '#f59e0b', Pineapple: '#10b981', 'Jellyfish Fields': '#ec4899' },
			labelColors: { bug: '#ef4444', feature: '#8b5cf6', research: '#06b6d4' },
			areas: ['Krusty Krab', 'Pineapple', 'Jellyfish Fields'],
			labelValues: ['feature', 'bug', 'research'],
			completionStatus: COMPLETION_STATUS,
			cancelledStatus: 'Cancelled',
			logbookRendererMode: 'list',
			weekStartsOn: 'system',
			kanbanCardFields: ['area', 'dueDate', 'labels', 'depCount'],
			kanbanCollapsedColumns: '',
			showCompletedByViewId: {},
			shareSync: {
				mode: 'ai',
				outputFormat: 'fenced',
				payloadFormat: 'json',
				notesPolicy: 'full',
				preamblePreset: 'review',
				customPreamble: '',
				// Seeded from the real bundle, not a hand-written stub — the modal
				// reads this to populate its prompt dropdown, and a stub here would
				// drift silently the next time a preset is added.
				preamblePresets: SHARE_PREAMBLE_PRESETS.map((preset) => ({ ...preset })),
				areas: [],
				projects: [],
				statuses: [],
				labels: [],
				includeCompleted: true,
				completedWithinDays: null,
			},
			quickActions: { blockStatus: 'Blocked', holdStatus: 'Hold' },
			fabPosition: 'right',
			holidays: [],
			areaWorkweek: {},
			graphDiagnosticsEnabled: false,
			overviewGraphShowCompleted: false,
			overviewGraphGrouping: 'none',
			graphHiddenProjects: [],
			pomodoro: {
				...DEFAULT_POMODORO_CONFIG,
				autoStartNext: true,
				logPartialOnStop: true,
				logEnabled: true,
				logFolder: '',
				logSplit: 'none',
				alertVolume: 0,
				focusEndSound: 'chime',
				breakEndSound: 'marimba',
				systemNotification: false,
				confirmQuitWhileRunning: true,
			},
			reminders: { staleThresholdDays: 7 },
	};

	// Real vault settings win over rig defaults; defaults backfill anything
	// data.json doesn't carry. The assertion holds because `defaultSettings`
	// supplies a complete `pomodoro` block and data.json is already normalised by
	// the plugin before it is ever written.
	const settings = { ...defaultSettings, ...(options.settings ?? {}) } as RigSettings;

	const rigDerivedContext = (): DerivedStateContext => {
		const policy = buildStatusPolicy(settings);
		return {
			allTasks: get(tasks),
			today: localDateString(),
			statuses: { startStatus: policy.start, blockStatus: policy.block, holdStatus: policy.hold, futureStatus: policy.future },
		};
	};

	return {
		app: {},
		manifest: { id: 'ttasks' },
		settings,
		// Mirrors TTasksPlugin.statusPolicy — the views read the resolved status
		// pointers off this rather than re-deriving them from `settings.statuses`.
		statusPolicy: buildStatusPolicy(settings),
		deviceStore: createMemoryDeviceStore(),
		taskStore,
		scanEngine: { tasks: writable<ExternalTask[]>([]) },
		archiveService: {
			archiveTask: async (path: string) => {
				tasks.update((all) => all.filter((t) => stripMd(t.path) !== stripMd(path)));
				return true;
			},
			loadArchivedTasks: async () => archived.slice(),
			restoreTask: async (path: string) => {
				archived = archived.filter((t) => t.path !== path);
				console.info('[rig] restoreArchived', path);
			},
		},
		pomodoroService: new PomodoroService({
			// Reads the rig's own settings, so the service and the settings blob can't
			// drift apart the way they had (logPartialOnStop was missing here).
			getConfig: () => settings.pomodoro,
			logFocus: (focus) => console.info('[rig] pomodoro log', focus),
			notify: (message: string) => console.info('[rig] pomodoro', message),
		}),
		activeTaskPath,
		focusedTaskPath,
		activeViewMode,
		saveSettings: async () => {},
		settingsRevision,
		promoteCapturedTask: async (task: ExternalTask) => {
			console.info('[rig] promoteCapturedTask', task.name);
			return task;
		},
		confirm: async (options) => {
			console.info('[rig] confirm', options.title);
			return true;
		},
		openGraphFullscreen: () => console.info('[rig] openGraphFullscreen'),
		// test-rig/main.ts swaps in the real CatchUpModal.
		openCatchUp: (paths?: string[]) => console.info('[rig] openCatchUp', paths),
		runQuickAction: async (_action: 'start', path: string) => {
			const task = taskStore.getByPath(path);
			if (!task) return false;
			await taskStore.setStatus(task, buildStatusPolicy(settings).start);
			return true;
		},
		taskSchedule: (preview) => buildTaskSchedule(preview ?? get(tasks), rigDerivedContext()),
		editSmartList: (viewId: string) => console.info('[rig] editSmartList', viewId),
		renderMarkdown: (markdown, el, sourcePath, component) => MarkdownRenderer.render({}, markdown, el, sourcePath, component),
		openFocusUntil: (taskPath: string, taskName: string) => console.info('[rig] openFocusUntil', taskPath, taskName),
		updateSettings: async (patch: Partial<RigSettings>) => {
			Object.assign(settings, patch);
			console.info('[rig] updateSettings', patch);
		},
		openCreateTask: (type: TaskRecordType, options?: CreateTaskOptions) => console.info('[rig] openCreateTask', type, options),
		notify: (message: string) => console.info('[rig] notice', message),
		taskJsonValidValues: () => ({
			statuses: [...(settings.statuses as string[])],
			priorities: ['High', 'Medium', 'Low', 'None'],
			areas: [...(settings.areas as string[])],
			labels: [...(settings.labelValues as string[])],
		}),
		taskDerivedStateContext: rigDerivedContext,
		exportTasksToJsonFrom: async (exported, mode) => console.info('[rig] export', mode, exported.length),
		applyImportPlan: async (plan) => {
			console.info('[rig] applyImportPlan', plan);
			return { created: 0, updated: 0, deleted: 0, linked: 0, unlinked: 0, reparented: 0, renoted: 0 };
		},
		openPluginSettings: () => console.info('[rig] openPluginSettings'),
		showTaskContextMenu: (task: Task, event: MouseEvent) => {
			console.info('[rig] context menu', task.name, event.type);
		},
		triggerTaskHoverPreview: () => {},
		openCapturedTask: async (task: Task) => console.info('[rig] openCapturedTask', task.name),
	};
}

/**
 * Compile-time: the rig mock must satisfy every host interface (AR-8), so a
 * component can't read a plugin member the rig doesn't provide. Add each new
 * host here as it lands.
 */
export const rigPluginIsBoardHost = (plugin: RigPlugin): BoardHost => plugin;
export const rigPluginIsDetailHost = (plugin: RigPlugin): DetailHost => plugin;
export const rigPluginIsCreateTaskHost = (plugin: RigPlugin): CreateTaskHost => plugin;
export const rigPluginIsFocusUntilHost = (plugin: RigPlugin): FocusUntilHost => plugin;
export const rigPluginIsShareSyncHost = (plugin: RigPlugin): ShareSyncHost => plugin;
export const rigPluginIsCatchUpHost = (plugin: RigPlugin): CatchUpHost => plugin;
