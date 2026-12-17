import { createDeviceStore, type DeviceStore } from './utils/deviceStore';
import { repeatFromContract } from './integration/repeatContract';
import { getLanguage, MarkdownRenderer, Menu, normalizePath, Notice, Platform, Plugin, setIcon, setTooltip, TFile, type Component } from 'obsidian';
import { setLocale, t } from './i18n';
import { get, writable, type Writable } from 'svelte/store';
import {
	type QuickActionId,
	type TTasksSettings,
	DEFAULT_SETTINGS,
	TTasksSettingTab,
	buildStatusPolicy,
	type StatusPolicy,
	normalizeSettingsFromSources,
	migrateLegacyStatusColors,
} from './settings';
import {
	buildAutoDetectedSources,
	mergeAutoDetectedSources,
} from './settings/captureSourcesSettings';
import { TaskStore } from './store/TaskStore';
import { TaskBoardView, TASK_BOARD_VIEW_TYPE } from './views/TaskBoardView';
import { TaskRailView, TASK_RAIL_VIEW_TYPE } from './views/TaskRailView';
import { TaskDetailView, TASK_DETAIL_VIEW_TYPE } from './views/TaskDetailView';
import { PomodoroView, TASK_POMODORO_VIEW_TYPE } from './views/PomodoroView';
import { createBoardStateService, type BoardStateStores } from './store/BoardStateService';
import { resolveTaskViewId } from './views/viewRegistry';
import { bringPanesToFront } from './views/bringToFront';
import { repairPluginLeaves } from './views/leafHygiene';
import { CreateTaskModal, type CreateTaskOptions } from './modals/CreateTaskModal';
import type { BoardHost, CatchUpHost, CreateTaskHost, DetailHost, FocusUntilHost, ImportResult, ImportSelection, ShareSyncHost } from './components/hosts';
import { confirmModal, type ConfirmModalOptions } from './modals/confirmModal';
import { GraphExpandModal, type GraphExpandProps } from './modals/GraphExpandModal';
import { CatchUpModal } from './modals/CatchUpModal';
import { editSmartList } from './views/smartListActions';
import { promoteTaskToTTasks } from './integration/promoteTaskToTTasks';
import { FocusUntilModal } from './modals/FocusUntilModal';
import { ShareSyncModal } from './modals/ShareSyncModal';
import { ReminderService } from './store/ReminderService';
import type { Task, TaskCreateInput, TaskPriority, TaskRecordType, TaskStatus } from './types';
import type { ParsedImportTask } from './integration/taskJsonImport';
import { type ImportPlan, type LinkEndpoint, changesToPatch } from './integration/taskImportPlan';
import { addTaskContextMenuItems, type TaskContextMenuDeps } from './integration/contextMenu';
import { resolveQuickAction } from './integration/quickActions';
import { ArchiveService } from './store/ArchiveService';
import { type CompletedFocus, PomodoroService } from './store/PomodoroService';
import { type PomodoroSession, formatRemaining, phaseCueKey } from './integration/pomodoro';
import { startWorkerTicker } from './integration/workerTicker';
import { setBackgroundThrottling } from './integration/backgroundThrottling';
import { pomodoroQuitModal } from './modals/pomodoroQuitModal';
import { type PomodoroLogEntry, formatLogRow, formatNewLogFile, pomodoroLogPath } from './integration/pomodoroLog';
import { PhaseCueAudio, playAlertSound, showSystemNotification, vibrate } from './integration/pomodoroAlert';
import { pomodoroStatusBarView } from './integration/pomodoroStatusBar';
import { type NotesPolicy, type TaskJsonMode, type TaskJsonValidValues, serializeTasksToJson } from './integration/taskJsonExport';
import type { DerivedStateContext } from './integration/taskDerivedState';
import { splitHolidayCalendar } from './settings/holidays';
import { serializeTasksToToon } from './integration/taskToonExport';
import type { SharePayloadFormat } from './integration/sharePreamble';
import { dispatchProtocolAction, parseProtocolAction } from './integration/protocol';
import { buildStatusSummary } from './integration/statusSummary';
import { pathToLinktext } from './integration/hoverLink';
import { TaskLinkSuggestModal } from './editor/TaskLinkSuggestModal';
import { TaskJumpSuggestModal } from './editor/TaskJumpSuggestModal';
import { buildAliasedLink } from './integration/relationshipLink';
import { TaskLinkEditorSuggest } from './editor/TaskLinkEditorSuggest';
import { localDateString, localIsoTimestamp, resolveWeekStart } from './utils/dateUtils';
import { registerCliCommands, type CliHost } from './cli/registerCli';
import type { CliActions, CliContext } from './cli/cliCommands';
import { fmKey } from './schema/taskPersistence';
import { buildTaskSchedule, type ResolvedTaskDate } from './store/taskSchedule';
import { getRegisteredTaskViews } from './views/viewRegistry';
import { today as todayStore } from './utils/todayStore';
import { ensureFolderPath } from './utils/vaultSafe';
import { createTaskContextMenuDeps } from './integration/taskActionPorts';
import { ScanEngine } from './integration/ScanEngine';
import type { ExternalTask } from './integration/types';
import { AUTO_ARCHIVE_CHECK_INTERVAL_MS, METADATA_CACHE_TIMEOUT_MS, PRIORITIES } from './constants';
import type { ExtendedWorkspace, HoverLinkPayload, SidedockWithSize } from './types/obsidianExtended';
import type { SettingsHost } from './types/settingsHost';
import { isClosed } from './utils/taskClosed';

export type BoardViewMode = string;

export default class TTasksPlugin extends Plugin implements BoardHost, DetailHost, CreateTaskHost, FocusUntilHost, ShareSyncHost, CatchUpHost, CliHost {
	// `declare`: narrows the base Plugin's `settings?: unknown` (Obsidian 1.13 typings) without emitting a field.
	declare settings: TTasksSettings;
	taskStore!: TaskStore;
	archiveService!: ArchiveService;
	reminderService!: ReminderService;
	/** Per-device, per-vault state (PB-2). */
	deviceStore!: DeviceStore;
	pomodoroService!: PomodoroService;
	scanEngine!: ScanEngine;
	settingTab!: TTasksSettingTab;
	activeTaskPath: Writable<string | null> = writable(null);
	focusedTaskPath: Writable<string | null> = writable(null);
	activeViewMode: Writable<BoardViewMode | null> = writable(null);
	/** Bumped after every saveSettings() so open views re-derive settings-based state. */
	settingsRevision: Writable<number> = writable(0);
	/** Shared UI state for the board, rail, and detail leaves. */
	boardState!: BoardStateStores;
	private statusBarEl: HTMLElement | null = null;
	private pomodoroStatusBarEl: HTMLElement | null = null;
	private pomodoroStatusBarTextEl: HTMLElement | null = null;
	private pomodoroPhaseNotice: Notice | null = null;
	/** Phase-end chime queued on the audio clock, so it survives a backgrounded window. */
	private readonly pomodoroCue = new PhaseCueAudio();
	/** True while this window's background throttling is switched off for a running session. */
	private pomodoroThrottlingOff = false;
	/** Set once the user has answered the close prompt, so the re-issued close goes through. */
	private pomodoroCloseConfirmed = false;
	private pomodoroQuitPromptOpen = false;
	private isApplyingExternalSettings = false;
	private reminderStartTimeoutId: number | null = null;
	private cachedStatusPolicy: { source: TTasksSettings; policy: StatusPolicy } | null = null;

	/**
	 * The resolved status pointers — completion, quick-action start/block/hold,
	 * and the initial status. Read this instead of re-resolving from
	 * `settings.statuses` at the point of use. See settings/statusPolicy.
	 *
	 * Keyed on settings *identity*, which is sound because every assignment to
	 * `this.settings` goes through `normalizeSettingsFromSources`, and that
	 * returns a fresh object — so the cache invalidates itself on load, on every
	 * `saveSettings()`, and on external settings change.
	 */
	get statusPolicy(): StatusPolicy {
		if (this.cachedStatusPolicy?.source !== this.settings) {
			this.cachedStatusPolicy = { source: this.settings, policy: buildStatusPolicy(this.settings) };
		}
		return this.cachedStatusPolicy.policy;
	}

	private get extendedWorkspace(): ExtendedWorkspace {
		return this.app.workspace as ExtendedWorkspace;
	}

	async onload() {
		// Before anything renders: every UI string goes through t() (src/i18n).
		setLocale(getLanguage());
		this.deviceStore = createDeviceStore(this.app, (message) => this.logError(message));
		await this.loadSettings();

		this.boardState = createBoardStateService({
			defaultViewId: resolveTaskViewId(this.settings, null),
			activeTaskPath: this.activeTaskPath,
			focusedTaskPath: this.focusedTaskPath,
		});

		this.taskStore = new TaskStore(this);
		this.taskStore.register();
		this.archiveService = new ArchiveService(this);
		this.pomodoroService = new PomodoroService({
			getConfig: () => this.settings.pomodoro,
			logFocus: (focus) => this.logPomodoroFocus(focus),
			notify: (message) => { new Notice(message); },
			alert: (message, ended) => this.alertPomodoroPhase(message, ended),
			// Desktop: a worker-driven tick survives a backgrounded window far better.
			startTicker: Platform.isDesktopApp ? (onTick) => startWorkerTicker(onTick) : undefined,
		});
		this.register(() => this.pomodoroService.dispose());
		this.register(this.pomodoroService.session.subscribe(session => {
			this.syncPomodoroCue(session);
			this.syncPomodoroThrottling(session);
		}));
		this.register(() => this.pomodoroCue.close());
		this.register(() => this.syncPomodoroThrottling(null));
		this.registerPomodoroLifecycle();
		this.scanEngine = new ScanEngine();
		this.registerEditorSuggest(new TaskLinkEditorSuggest(this.app, this));

		this.registerView(
			TASK_BOARD_VIEW_TYPE,
			leaf => new TaskBoardView(leaf, this)
		);
		this.registerView(
			TASK_RAIL_VIEW_TYPE,
			leaf => new TaskRailView(leaf, this)
		);
		this.registerView(
			TASK_DETAIL_VIEW_TYPE,
			leaf => new TaskDetailView(leaf, this)
		);
		this.registerView(
			TASK_POMODORO_VIEW_TYPE,
			leaf => new PomodoroView(leaf, this)
		);
        this.registerHoverLinkSource('ttasks-board', { display: 'TTasks Board', defaultMod: true });

		this.addRibbonIcon('check-square', 'TTasks', () => this.openBoard());
		// #15: the pane is otherwise only reachable from the rail or the palette.
		this.addRibbonIcon('timer', 'TTasks Pomodoro', () => this.openPomodoroPane());

		this.addCommand({
			id: 'open-board',
			name: 'Open board',
			callback: () => this.openBoard(),
		});

		this.addCommand({
			id: 'bring-to-front',
			name: t('bringToFront.command'),
			callback: () => this.bringToFront(),
		});

		this.addCommand({
			id: 'catch-up',
			name: t('catchUp.command'),
			callback: () => this.openCatchUp(),
		});

		this.addCommand({
			id: 'new-task',
			name: 'New task',
			callback: () => new CreateTaskModal(this.app, this).open(),
		});

		this.addCommand({
			id: 'new-project',
			name: 'New project',
			callback: () => new CreateTaskModal(this.app, this, 'project').open(),
		});

		this.addCommand({
			id: 'jump-to-task',
			name: 'Jump to task…',
			callback: () => this.openJumpToTask(),
		});

		this.addCommand({
			id: 'insert-task-link',
			name: 'Insert task link',
			callback: () => this.openTaskLinkSuggest(),
		});

		this.addCommand({
			id: 'migrate-status-colors-to-theme',
			name: 'Migrate status colours to current theme defaults',
			callback: async () => {
				const { colors, converted } = migrateLegacyStatusColors(this.settings.statusColors);
				if (converted.length === 0) {
					new Notice('TTasks: status colours are already up to date — nothing to migrate.');
					return;
				}
				this.settings.statusColors = colors;
				await this.saveSettings();
				new Notice(`TTasks: moved ${converted.length} status colour(s) onto the current defaults — ${converted.join(', ')}.`);
			},
		});

		this.addCommand({
			id: 'archive-migrate-completed',
			name: 'Archive: move all completed tasks to archive folder',
			callback: async () => {
				const count = await this.archiveService.archiveAllCompleted();
				new Notice(`TTasks: archived ${count} completed task(s).`);
				await this.taskStore.load();
			},
		});

		this.addCommand({
			id: 'duplicate-task',
			name: 'Duplicate active task',
			checkCallback: (checking) => {
				const path = get(this.activeTaskPath);
				if (!path) return false;
				if (checking) return true;
				void this.taskStore.duplicate(path).then((task) => {
					if (task) {
						this.activeTaskPath.set(task.path);
						new Notice(`TTasks: duplicated as "${task.name}"`);
					}
				});
				return true;
			},
		});

		this.addCommand({
			id: 'start-pomodoro',
			name: 'Start Pomodoro on active task',
			checkCallback: (checking) => {
				const path = get(this.activeTaskPath);
				const task = path ? this.taskStore.getByPath(path) : undefined;
				if (!task) return false;
				if (checking) return true;
				this.pomodoroService.start(task.path, task.name);
				return true;
			},
		});

		this.addCommand({
			id: 'open-pomodoro-pane',
			name: 'Open Pomodoro pane',
			callback: () => this.openPomodoroPane(),
		});

		this.addCommand({
			id: 'start-pomodoro-untethered',
			name: 'Start Pomodoro (no task)',
			callback: () => this.pomodoroService.start(null, null),
		});

		this.addCommand({
			id: 'focus-until',
			name: 'Focus until a time…',
			callback: () => {
				const path = get(this.activeTaskPath);
				const task = path ? this.taskStore.getByPath(path) : undefined;
				new FocusUntilModal(this.app, this, task?.path ?? null, task?.name ?? null).open();
			},
		});

		this.addCommand({
			id: 'pomodoro-toggle',
			name: 'Pomodoro: pause / resume',
			checkCallback: (checking) => {
				if (!this.pomodoroService.isActive()) return false;
				if (checking) return true;
				this.pomodoroService.toggle();
				return true;
			},
		});

		this.addCommand({
			id: 'pomodoro-skip',
			name: 'Pomodoro: skip to next phase',
			checkCallback: (checking) => {
				if (!this.pomodoroService.isActive()) return false;
				if (checking) return true;
				this.pomodoroService.skip();
				return true;
			},
		});

		this.addCommand({
			id: 'pomodoro-stop',
			name: 'Pomodoro: stop',
			checkCallback: (checking) => {
				if (!this.pomodoroService.isActive()) return false;
				if (checking) return true;
				this.pomodoroService.stop();
				return true;
			},
		});

		this.addCommand({
			id: 'share-sync',
			name: 'Share / Sync (filtered export)…',
			callback: () => this.openShareSync(),
		});

		this.addCommand({
			id: 'export-tasks-json-ai',
			name: 'Export tasks to JSON (AI-friendly, for sharing)',
			callback: () => this.exportTasksToJson('ai'),
		});

		this.addCommand({
			id: 'export-tasks-json-full',
			name: 'Export tasks to JSON (full, round-trippable)',
			callback: () => this.exportTasksToJson('full'),
		});

		if (process.env.NODE_ENV !== 'production') {
			this.addCommand({
				id: 'seed-graph-test-data',
				name: 'Seed graph sandbox tasks',
				callback: () => this.taskStore.seedGraphTestData(),
			});
		}

		this.settingTab = new TTasksSettingTab(this.app, this);
		this.addSettingTab(this.settingTab);
		this.registerProtocolHandler();
		// `obsidian ttasks:*` — a no-op below Obsidian 1.12.2 and on mobile.
		registerCliCommands(this, this);
		this.registerNativeContextMenus();
		this.initializeStatusBar();
		this.initializePomodoroStatusBar();

		this.reminderService = new ReminderService(this);
		this.scanEngine.onload(this, this.app);

		this.app.workspace.onLayoutReady(() => {
			this.taskStore.load();
			// MetadataCache may not be fully resolved when layout is ready.
			// Re-sync once the cache finishes indexing to pick up any tasks
			// that were skipped due to missing frontmatter on first pass.
			const resolvedRef = this.app.metadataCache.on('resolved', () => {
				this.app.metadataCache.offref(resolvedRef);
				this.taskStore.load();
			});
			this.registerEvent(resolvedRef);
			// Start reminders when metadata is ready, with timeout fallback.
			this.startReminderServiceWhenReady();
			// Scheduled auto-archive: check once on load, then hourly.
			this.startAutoArchive();
			void this.repairLeaves();
		});
	}

	/**
	 * One-time setup, run by Obsidian only when the user actually enables the
	 * plugin — never on a plain launch, and never on an update. Giving the
	 * Pomodoro pane a tab belongs here and nowhere else: it's what makes the
	 * feature discoverable without hunting through the command palette (#15),
	 * but done on every load it silently re-adds a sidebar tab the user closed,
	 * and re-adds it *beside* any dead tab left over from a session where the
	 * plugin wasn't loaded. See `views/leafHygiene.ts` for the cleanup half.
	 */
	onUserEnable(): void {
		void this.app.workspace.ensureSideLeaf(TASK_POMODORO_VIEW_TYPE, 'right', { reveal: false });
	}

	/**
	 * Revive the dead ("ghost") sidebar tabs Obsidian restores for our view types
	 * when the plugin wasn't loaded last session, and collapse any duplicates
	 * that produced. Failure here is cosmetic, so it never blocks startup.
	 */
	private async repairLeaves(): Promise<void> {
		try {
			const { rehydrated, detached } = await repairPluginLeaves(this.app.workspace, [
				TASK_BOARD_VIEW_TYPE,
				TASK_RAIL_VIEW_TYPE,
				TASK_DETAIL_VIEW_TYPE,
				TASK_POMODORO_VIEW_TYPE,
			]);
			if (rehydrated || detached) {
				this.log(`leaf repair: rehydrated ${rehydrated}, detached ${detached}`);
			}
		} catch (err: unknown) {
			this.logError(`leaf repair failed: ${String(err)}`);
		}
	}

	private startReminderServiceWhenReady(): void {
		let started = false;
		const start = () => {
			if (started) return;
			started = true;
			if (this.reminderStartTimeoutId !== null) {
				window.clearTimeout(this.reminderStartTimeoutId);
				this.reminderStartTimeoutId = null;
			}
			void this.reminderService.start().catch((err: unknown) => this.logError(`reminderService.start failed: ${String(err)}`));
		};

		const resolvedRef = this.app.metadataCache.on('resolved', start);
		this.registerEvent(resolvedRef);

		this.reminderStartTimeoutId = window.setTimeout(start, METADATA_CACHE_TIMEOUT_MS);
		this.register(() => {
			if (this.reminderStartTimeoutId !== null) {
				window.clearTimeout(this.reminderStartTimeoutId);
				this.reminderStartTimeoutId = null;
			}
		});
	}

	onunload() {
		if (this.reminderStartTimeoutId !== null) {
			window.clearTimeout(this.reminderStartTimeoutId);
			this.reminderStartTimeoutId = null;
		}
		// Leaves are intentionally NOT detached here: per the plugin guidelines,
		// detaching in onunload resets the user's layout on every plugin update.
	}

	openNewTask(): void {
		new CreateTaskModal(this.app, this).open();
	}

	/**
	 * One-shot workspace setup: board in the main area plus, on desktop, the
	 * rail and detail panes revealed alongside it. On mobile the sidebars are
	 * drawers that would cover the board, so only the rail leaf is ensured
	 * (reachable via the left drawer) and nothing is force-revealed.
	 */
	async openBoard(): Promise<void> {
		await this.revealBoardLeaf();
		if (Platform.isMobile) {
			await this.app.workspace.ensureSideLeaf(TASK_RAIL_VIEW_TYPE, 'left', { reveal: false });
			return;
		}
		await this.app.workspace.ensureSideLeaf(TASK_RAIL_VIEW_TYPE, 'left', { reveal: true, active: false });
		await this.openDetailPane();
	}

	/** Every TTasks pane to the front, opening any that are closed. See `views/bringToFront`. */
	async bringToFront(): Promise<void> {
		const { workspace } = this.app;
		await bringPanesToFront({
			isMobile: Platform.isMobile,
			boardActive: workspace.getActiveViewOfType(TaskBoardView) !== null,
			pomodoroActive: this.pomodoroService.isActive(),
			showBoard: async () => {
				await this.revealBoardLeaf();
				const board = workspace.getLeavesOfType(TASK_BOARD_VIEW_TYPE)[0];
				if (board) workspace.setActiveLeaf(board, { focus: true });
			},
			// A drawer only surfaces on mobile when its leaf is the active one.
			showRail: async () => {
				await workspace.ensureSideLeaf(TASK_RAIL_VIEW_TYPE, 'left', { reveal: true, active: Platform.isMobile });
			},
			showDetail: () => this.openDetailPane(),
			showPomodoro: () => this.openPomodoroPane(),
		});
	}

	/** Reveal (or create) just the board leaf, leaving the sidebars alone. */
	async revealBoardLeaf(): Promise<void> {
		const existing = this.app.workspace.getLeavesOfType(TASK_BOARD_VIEW_TYPE);
		if (existing.length > 0) {
			await this.app.workspace.revealLeaf(existing[0]);
			return;
		}
		const leaf = this.app.workspace.getLeaf('tab');
		await leaf.setViewState({ type: TASK_BOARD_VIEW_TYPE, active: true });
		await this.app.workspace.revealLeaf(leaf);
	}

	/**
	 * Open (or reveal) the task detail pane in the right sidebar. On mobile the
	 * right sidebar is a drawer, so this slides the detail over the main view.
	 */
	async openDetailPane(): Promise<void> {
		const hadLeaf = this.app.workspace.getLeavesOfType(TASK_DETAIL_VIEW_TYPE).length > 0;
		// On mobile the right sidebar is a slide-over drawer: unless the detail leaf
		// is made the active leaf it can reveal *underneath* the board and never
		// surface (GP1-follow). On desktop we keep `active: false` so opening a task
		// doesn't steal keyboard focus from the board list/kanban.
		await this.app.workspace.ensureSideLeaf(TASK_DETAIL_VIEW_TYPE, 'right', {
			reveal: true,
			active: Platform.isMobile,
		});
		if (!hadLeaf) this.applyDefaultDetailPaneWidth();
	}

	/**
	 * Open (or reveal) the dedicated Pomodoro pane in the right sidebar. Like the
	 * detail pane, on mobile it must be the active leaf to surface over the board
	 * rather than reveal underneath the drawer.
	 */
	async openPomodoroPane(): Promise<void> {
		await this.app.workspace.ensureSideLeaf(TASK_POMODORO_VIEW_TYPE, 'right', {
			reveal: true,
			active: true,
		});
	}

	/**
	 * Give the right sidebar a workable width the first time the detail leaf is
	 * created, clamped for laptop screens. Only runs on creation, so any manual
	 * resize the user makes afterwards is persisted by Obsidian and untouched.
	 */
	private applyDefaultDetailPaneWidth(): void {
		if (Platform.isMobile) return; // drawers are always full-width
		const rightSplit = this.app.workspace.rightSplit as SidedockWithSize | null;
		if (!rightSplit?.setSize) return;
		const width = Math.max(360, Math.min(480, Math.round(window.innerWidth * 0.3)));
		rightSplit.setSize(width);
	}

	/** Collapse the right sidebar drawer/dock that hosts the detail pane. */
	closeDetailPane(): void {
		this.app.workspace.rightSplit?.collapse();
	}

	/**
	 * Persist a completed Pomodoro focus session. Always appends to the CSV session
	 * log (when logging is enabled); additionally, when a task is attached, bumps
	 * that task's `pomodoro_count` and adds the focus minutes to `focused_minutes`.
	 * Wired into PomodoroService via its `logFocus` dep.
	 */
	/**
	 * A phase boundary is the one moment the user may be looking elsewhere, so it
	 * must not be missable: a Notice that stays until clicked (replacing the
	 * previous phase's, so an unattended cycle doesn't stack them), a sound (one
	 * for focus ending, another for a break ending; volume 0 silences it), a
	 * vibration where supported (Android), and on desktop an OS notification whose click brings Obsidian forward on the Pomodoro pane.
	 */
	/** The configured end-of-phase sound for a phase of this mode. */
	private pomodoroEndSound(mode: PomodoroSession['mode']) {
		const { focusEndSound, breakEndSound } = this.settings.pomodoro;
		return mode === 'focus' ? focusEndSound : breakEndSound;
	}

	/**
	 * Keep the pre-scheduled phase-end chime in step with the session: queue it
	 * for a running phase, drop it on pause, release the audio context when the
	 * session ends. Runs on every store update; `schedule` ignores a key it
	 * already holds, so the per-second ticks are free.
	 */
	private syncPomodoroCue(session: PomodoroSession | null): void {
		if (!session) {
			this.pomodoroCue.release();
			return;
		}
		if (!session.running || session.phaseEndsAtMs === null) {
			this.pomodoroCue.cancel();
			return;
		}
		const delaySec = (session.phaseEndsAtMs - Date.now()) / 1000;
		this.pomodoroCue.schedule(phaseCueKey(session), this.pomodoroEndSound(session.mode), this.settings.pomodoro.alertVolume, delaySec);
	}

	/**
	 * Desktop: while a session runs, ask Electron not to throttle this window at
	 * all; restore it when the session ends. Best effort — a no-op where Obsidian
	 * doesn't expose the route (see `backgroundThrottling.ts`).
	 */
	private syncPomodoroThrottling(session: PomodoroSession | null): void {
		if (!Platform.isDesktopApp) return;
		const wantOff = session !== null;
		if (wantOff === this.pomodoroThrottlingOff) return;
		this.pomodoroThrottlingOff = wantOff;
		setBackgroundThrottling(!wantOff);
	}

	/**
	 * Session lifecycle around the window: catch the countdown up when the window
	 * comes back, and (desktop) treat closing Obsidian mid-session like closing an
	 * unsaved document. If the prompt is off, quitting still logs partial focus.
	 */
	private registerPomodoroLifecycle(): void {
		this.registerDomEvent(document, 'visibilitychange', () => {
			if (document.visibilityState === 'visible') this.pomodoroService.catchUp();
		});
		this.registerDomEvent(window, 'focus', () => this.pomodoroService.catchUp());

		this.registerEvent(this.app.workspace.on('quit', (tasks) => {
			if (this.pomodoroService.isActive() && !this.pomodoroCloseGuarded()) {
				tasks.add(() => this.pomodoroService.stopAndFlush());
			}
		}));

		if (!Platform.isDesktopApp) return;
		this.registerDomEvent(window, 'beforeunload', (evt: BeforeUnloadEvent) => {
			if (!this.pomodoroCloseGuarded() || !this.pomodoroService.isActive()) return;
			// Electron cancels the close outright (it shows no dialog of its own),
			// so cancel and ask with our own modal.
			evt.preventDefault();
			evt.returnValue = 'pomodoro';
			if (!this.pomodoroQuitPromptOpen) void this.promptPomodoroClose();
		});
	}

	/** True when closing the main window should stop and ask first. */
	private pomodoroCloseGuarded(): boolean {
		return Platform.isDesktopApp && this.settings.pomodoro.confirmQuitWhileRunning && !this.pomodoroCloseConfirmed;
	}

	private async promptPomodoroClose(): Promise<void> {
		const session = get(this.pomodoroService.session);
		if (!session) return;
		const what = session.mode === 'focus' ? 'focus session' : 'break';
		const task = session.taskName ? ` on “${session.taskName}”` : '';
		this.pomodoroQuitPromptOpen = true;
		const choice = await pomodoroQuitModal(this.app, `${formatRemaining(session)} left in this ${what}${task}.`);
		this.pomodoroQuitPromptOpen = false;
		if (choice === 'keep') return;
		if (choice === 'stop') await this.pomodoroService.stopAndFlush();
		else this.pomodoroService.discard();
		this.pomodoroCloseConfirmed = true;
		window.close();
	}

	private alertPomodoroPhase(message: string, ended: PomodoroSession): void {
		const { alertVolume, systemNotification } = this.settings.pomodoro;
		this.pomodoroPhaseNotice?.hide();
		this.pomodoroPhaseNotice = new Notice(`Pomodoro — ${message}`, 0);
		// The scheduled cue normally sounded on time already; chime here only if it didn't.
		const chimed = this.pomodoroCue.hasPlayed(phaseCueKey(ended));
		if (!chimed) playAlertSound(this.pomodoroEndSound(ended.mode), alertVolume);
		vibrate();
		if (systemNotification && Platform.isDesktop) {
			// Unconfirmed chime (e.g. audio blocked while hidden): let the OS play its
			// own notification sound rather than risk a silent phase end.
			const silent = chimed || alertVolume === 0;
			void showSystemNotification('TTasks Pomodoro', message, () => {
				window.focus();
				void this.openPomodoroPane();
			}, silent);
		}
	}

	private async logPomodoroFocus(focus: CompletedFocus): Promise<void> {
		await this.appendPomodoroLog({
			endedAt: localIsoTimestamp(),
			mode: focus.mode,
			minutes: focus.minutes,
			taskPath: focus.taskPath,
			taskName: focus.taskName,
			note: focus.partial ? 'partial (stopped)' : null,
		});

		if (!focus.taskPath) return;
		const task = this.taskStore.getByPath(focus.taskPath);
		if (!task) return; // task deleted mid-session — CSV row already captured it
		// A partial (stopped mid-focus) session logs its minutes but is not a
		// completed pomodoro, so it doesn't bump the count.
		await this.taskStore.update(focus.taskPath, {
			pomodoro_count: (task.pomodoro_count ?? 0) + (focus.partial ? 0 : 1),
			focused_minutes: (task.focused_minutes ?? 0) + focus.minutes,
		});
	}

	/**
	 * Append one session row to the CSV log, creating the folder and file (with
	 * header) on first use. The log sits in the tasks folder unless a log folder
	 * is set, split per year/month by setting. No-op when logging is disabled.
	 * Failures surface a Notice but never throw — a log-write hiccup must not
	 * break the timer.
	 */
	private async appendPomodoroLog(entry: PomodoroLogEntry): Promise<void> {
		const { logEnabled, logFolder, logSplit } = this.settings.pomodoro;
		if (!logEnabled) return;
		const folder = logFolder || this.settings.tasksFolder;
		const path = pomodoroLogPath(folder, logSplit, entry.endedAt.slice(0, 10));
		try {
			await ensureFolderPath(this.app.vault, folder);
			const existing = this.app.vault.getAbstractFileByPath(path);
			if (existing instanceof TFile) {
				await this.app.vault.append(existing, `${formatLogRow(entry)}\n`);
			} else if (existing) {
				new Notice(`TTasks: Pomodoro log path "${path}" is a folder — session not logged.`);
			} else {
				await this.app.vault.create(path, formatNewLogFile(entry));
			}
		} catch (error) {
			new Notice(`TTasks: could not write Pomodoro log: ${error instanceof Error ? error.message : String(error)}`);
		}
	}

	/**
	 * Serialize the current task set to a JSON file at the vault root (and copy to
	 * the clipboard when available) so it can be shared with an external tool. The
	 * 'ai' mode is clean + self-contained (names, no vault paths); 'full' is
	 * round-trippable. Read-only over the vault apart from the one export file.
	 */
	/** Open the Share/Sync modal (filtered JSON export + paste-back import). */
	openShareSync(): void {
		new ShareSyncModal(this.app, this).open();
	}

	/**
	 * Apply a planned import to the vault. Order matters: field updates, then create
	 * the new tasks (recording their fresh paths), then wire dependency links (which
	 * may point at tasks just created), then removals, then deletes last. Note-body
	 * replacements ride alongside the field updates but have their own toggle, since
	 * they overwrite the whole body. Returns the counts actually applied.
	 */
	async applyImportPlan(
		plan: ImportPlan,
		selection: ImportSelection = {},
	): Promise<ImportResult> {
		const doUpdates = selection.updates ?? true;
		const doCreates = selection.creates ?? true;
		const doDeletes = selection.deletes ?? true;
		const doLinks = selection.links ?? true;
		const doLinkRemovals = selection.linkRemovals ?? true;
		const doParents = selection.parents ?? true;
		const doNotes = selection.notes ?? true;
		let updated = 0;
		let created = 0;
		let deleted = 0;
		let linked = 0;
		let unlinked = 0;
		let reparented = 0;
		let renoted = 0;

		if (doUpdates) {
			for (const update of plan.updates) {
				try {
					await this.taskStore.update(update.path, changesToPatch(update.changes, this.taskStore.getByPath(update.path)));
					updated++;
				} catch (error) {
					this.logError(`import update failed for ${update.path}: ${String(error)}`);
				}
			}
		}

		if (doNotes) {
			for (const change of plan.notesChanges) {
				try {
					await this.taskStore.updateNotes(change.path, change.to);
					renoted++;
				} catch (error) {
					this.logError(`import notes failed for ${change.path}: ${String(error)}`);
				}
			}
		}

		// Create new tasks first, mapping (type, name) → the fresh vault path so links
		// resolving to a just-created task can find it below.
		const createdPath = new Map<string, string>();
		const key = (type: string, name: string): string => `${type} ${name.trim().toLowerCase()}`;
		if (doCreates) {
			for (const entry of plan.creates) {
				try {
					const task = await this.taskStore.create(this.buildCreateInputFromParsed(entry.parsed));
					createdPath.set(key(entry.parsed.type, entry.parsed.name), task.path);
					created++;
				} catch (error) {
					this.logError(`import create failed for ${entry.parsed.name}: ${String(error)}`);
				}
			}
		}

		const resolveEndpoint = (ep: LinkEndpoint): string | null =>
			ep.kind === 'existing' ? ep.path : createdPath.get(key(ep.type, ep.name)) ?? null;
		const withoutExt = (path: string): string => path.replace(/\.md$/, '');

		if (doLinks) {
			for (const link of plan.linkAdds) {
				const fromPath = resolveEndpoint(link.from);
				const toPath = resolveEndpoint(link.to);
				if (!fromPath || !toPath) continue; // a needed task wasn't created (its category was skipped)
				try {
					await this.taskStore.addDependency(fromPath, withoutExt(toPath));
					linked++;
				} catch (error) {
					this.logError(`import link failed ${fromPath} → ${toPath}: ${String(error)}`);
				}
			}
		}

		if (doLinkRemovals) {
			for (const link of plan.linkRemovals) {
				const fromPath = resolveEndpoint(link.from);
				const toPath = resolveEndpoint(link.to);
				if (!fromPath || !toPath) continue;
				try {
					await this.taskStore.removeDependency(fromPath, withoutExt(toPath));
					unlinked++;
				} catch (error) {
					this.logError(`import unlink failed ${fromPath} → ${toPath}: ${String(error)}`);
				}
			}
		}

		if (doParents) {
			for (const change of plan.parentChanges) {
				const fromPath = resolveEndpoint(change.from);
				if (!fromPath) continue;
				const toPath = change.to ? resolveEndpoint(change.to) : null;
				if (change.to && !toPath) continue; // the target project wasn't created
				try {
					await this.taskStore.updateParentTask(fromPath, toPath ? withoutExt(toPath) : null);
					reparented++;
				} catch (error) {
					this.logError(`import reparent failed for ${fromPath}: ${String(error)}`);
				}
			}
		}

		if (doDeletes) {
			// Already confirmed via the import preview, so skip the per-file prompt.
			for (const del of plan.deletes) {
				try {
					await this.taskStore.delete(del.path, { prompt: false });
					deleted++;
				} catch (error) {
					this.logError(`import delete failed for ${del.path}: ${String(error)}`);
				}
			}
		}

		return { created, updated, deleted, linked, unlinked, reparented, renoted };
	}

	/** Build a create input from a parsed import record; relationships are dropped. */
	private buildCreateInputFromParsed(parsed: ParsedImportTask): TaskCreateInput {
		const defaultStatus = this.statusPolicy.initial;
		const priorities: TaskPriority[] = ['High', 'Medium', 'Low', 'None'];
		const priority = priorities.includes(parsed.priority as TaskPriority) ? (parsed.priority as TaskPriority) : 'None';
		return {
			type: parsed.type === 'project' ? 'project' : 'task',
			name: parsed.name,
			area: parsed.area,
			status: (parsed.status ?? defaultStatus) as TaskStatus,
			priority,
			labels: [...parsed.labels],
			parent_task: null,
			depends_on: [],
			blocked_reason: parsed.blocked_reason,
			check_back: parsed.check_back,
			assigned_to: parsed.assigned_to,
			source: parsed.source,
			start_date: parsed.start_date,
			due_date: parsed.due_date,
			due_time: parsed.due_time,
			estimated_days: parsed.estimated_days,
			workweek_only: false,
			holiday_dates: [],
			created: parsed.created,
			completed: parsed.completed,
			repeat: repeatFromContract(parsed.recurrence, parsed.recurrence_type, parsed.due_date, null) ?? null,
			notes: parsed.notes,
			reminder_override: null,
			pomodoro_count: parsed.pomodoro_count,
			focused_minutes: parsed.focused_minutes,
		};
	}

	async exportTasksToJson(mode: TaskJsonMode): Promise<void> {
		await this.exportTasksToJsonFrom(get(this.taskStore.tasks), mode);
	}

	/**
	 * Write a JSON export of the given tasks to a vault file (and copy to the
	 * clipboard when available). Shared by the two whole-set export commands and
	 * the Share/Sync modal's filtered "Save file" action.
	 */
	/**
	 * The context an 'ai'-mode export needs to materialize its graph-derived fields.
	 *
	 * `allTasks` is deliberately the whole store, not the caller's selection: a
	 * filtered export still has to be told about a blocker outside the filter.
	 */
	taskDerivedStateContext(): DerivedStateContext {
		const holidayCalendar = splitHolidayCalendar(this.settings.holidays);
		return {
			allTasks: get(this.taskStore.tasks),
			today: localDateString(),
			statuses: {
				startStatus: this.statusPolicy.start,
				blockStatus: this.statusPolicy.block,
				holdStatus: this.statusPolicy.hold,
				futureStatus: this.statusPolicy.future,
			},
			calendarConfig: {
				holidays: holidayCalendar.holidays,
				recurringHolidays: holidayCalendar.recurringHolidays,
				areaWorkweek: this.settings.areaWorkweek,
			},
		};
	}

	/**
	 * The schedule for the whole store: the one every view, count and command
	 * reads. Memoized on the task array, the date and the settings it depends on,
	 * so callers can ask freely. `tasks` is a preview of the whole store, never a
	 * filtered list.
	 */
	taskSchedule(tasks?: Task[]): Map<string, ResolvedTaskDate> {
		const context = this.taskDerivedStateContext();
		return buildTaskSchedule(tasks ?? context.allTasks, context);
	}

	/** A snapshot of the store for one `obsidian ttasks:*` invocation (CliHost). */
	cliContext(): CliContext {
		const derivedContext = this.taskDerivedStateContext();
		return {
			tasks: derivedContext.allTasks,
			views: getRegisteredTaskViews(this.settings),
			validValues: this.taskJsonValidValues(),
			derivedContext,
			schedule: this.taskSchedule(),
			today: localDateString(),
			weekStart: resolveWeekStart(this.settings.weekStartsOn),
			now: new Date().toISOString(),
			presets: this.settings.shareSync.preamblePresets,
			statusPolicy: {
				initial: this.statusPolicy.initial,
				completion: this.statusPolicy.completion,
				start: this.statusPolicy.start,
				block: this.statusPolicy.block,
				hold: this.statusPolicy.hold,
				future: this.statusPolicy.future,
				cancelled: this.statusPolicy.cancelled,
			},
			...this.cliFolderNotes(),
		};
	}

	/**
	 * The raw notes `ttasks:lint` reads: every markdown file directly in the tasks
	 * folder (what the store loads from, refused notes included), and the task
	 * notes anywhere under the archive folder, so a link to archived work resolves.
	 */
	private cliFolderNotes(): Pick<CliContext, 'folderNotes' | 'archived'> {
		const tasksFolder = this.taskStore.folderPath;
		const archivePrefix = `${this.archiveService.archiveFolder}/`;
		const nameKey = fmKey('name');
		const folderNotes: CliContext['folderNotes'] = [];
		const archived: CliContext['archived'] = [];
		for (const file of this.app.vault.getMarkdownFiles()) {
			const frontmatter = (this.app.metadataCache.getFileCache(file)?.frontmatter ?? null) as Record<string, unknown> | null;
			if (file.parent?.path === tasksFolder) {
				folderNotes.push({ path: file.path, frontmatter });
			} else if (file.path.startsWith(archivePrefix)) {
				const name = frontmatter?.[nameKey];
				if (typeof name === 'string' && name.trim()) archived.push({ path: file.path, name });
			}
		}
		return { folderNotes, archived };
	}

	/**
	 * What `ttasks:open` / `new` and the CLI-3 writes do (CliHost). Every write
	 * is the TaskStore call the UI makes, so it is guarded, stamped and recurs
	 * the same way.
	 */
	cliActions(): CliActions {
		return {
			openBoard: () => this.openBoard(),
			openTask: (path) => this.taskStore.openDetail(path),
			openCreate: (type, prefill) => { new CreateTaskModal(this.app, this, type, { prefill }).open(); },
			create: async (input) => {
				const task = await this.taskStore.create(input);
				await this.taskStore.whenLoaded(task.path);
				return task;
			},
			readFile: (path) => this.readCliFile(path),
			complete: (task, completedOn) => this.taskStore.completeAndRecur(task, completedOn),
			update: (path, updates) => this.taskStore.update(path, updates),
			addDependency: (taskPath, dependency) => this.taskStore.addDependency(taskPath, dependency),
			removeDependency: (taskPath, dependency) => this.taskStore.removeDependency(taskPath, dependency),
			setParent: (taskPath, parent) => this.taskStore.updateParentTask(taskPath, parent),
			updateNotes: async (taskPath, notes) => { await this.taskStore.updateNotes(taskPath, notes); },
			replaceFrontmatterLinks: async (path, changes) => {
				const file = this.app.vault.getFileByPath(path);
				if (!file) throw new Error(`${path} doesn't exist`);
				await this.app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => {
					for (const { key, from, to } of changes) {
						const value = fm[key];
						if (value === from) fm[key] = to;
						else if (Array.isArray(value)) fm[key] = value.map((entry) => (entry === from ? to : entry));
					}
				});
			},
			snapshot: () => this.cliContext(),
		};
	}

	/** A full path is read from disk (the CLI is desktop-only); anything else is a vault path. */
	private async readCliFile(path: string): Promise<ArrayBuffer | Uint8Array> {
		if (!/^(?:[/\\]|[A-Za-z]:[/\\])/.test(path)) return this.app.vault.adapter.readBinary(normalizePath(path));
		const load = (window as unknown as { require?: (id: string) => typeof import('fs') }).require;
		if (!Platform.isDesktopApp || !load) throw new Error('only files in the vault can be read here');
		return load('fs').promises.readFile(path);
	}

	cliUnavailableReason(): string | null {
		return this.taskStore.writesBlocked
			? 'This vault still uses the pre-0.2.1 properties, so TTasks reads no tasks from it. See the README: "Migrating to ttask_* properties".'
			: null;
	}

	/** This vault's configured enum values, embedded in 'ai'-mode export meta. */
	taskJsonValidValues(): TaskJsonValidValues {
		return {
			statuses: [...this.settings.statuses],
			priorities: [...PRIORITIES],
			areas: [...this.settings.areas],
			labels: [...this.settings.labelValues],
		};
	}

	async exportTasksToJsonFrom(
		tasks: Task[],
		mode: TaskJsonMode,
		options: { payloadFormat?: SharePayloadFormat; notesPolicy?: NotesPolicy } = {},
	): Promise<void> {
		// TOON is 'ai'-only — its flattening is lossy for the vault paths a 'full'
		// export exists to round-trip.
		const payloadFormat = mode === 'ai' && options.payloadFormat === 'toon' ? 'toon' : 'json';
		const notesPolicy = options.notesPolicy ?? 'full';
		const now = new Date().toISOString();
		const derivedContext = this.taskDerivedStateContext();
		const payload = payloadFormat === 'toon'
			? serializeTasksToToon(tasks, now, this.taskJsonValidValues(), notesPolicy, derivedContext)
			: serializeTasksToJson(tasks, mode, now, this.taskJsonValidValues(), notesPolicy, derivedContext);
		const stamp = new Date().toISOString().replace(/[:.]/g, '-');
		const path = `ttasks-export-${mode}-${stamp}.${payloadFormat}`;
		try {
			await this.app.vault.create(path, payload);
		} catch (error) {
			new Notice(`TTasks: could not write export file: ${error instanceof Error ? error.message : String(error)}`);
			return;
		}
		let copied = false;
		try {
			await navigator.clipboard.writeText(payload);
			copied = true;
		} catch {
			// Clipboard can be unavailable (mobile / permissions); the file is the fallback.
		}
		new Notice(`TTasks: exported ${tasks.length} task(s) → ${path}${copied ? ' (also copied to clipboard)' : ''}.`);
	}

	async loadSettings() {
		const persisted = await this.loadData();
		this.settings = normalizeSettingsFromSources([DEFAULT_SETTINGS, persisted]);
		const detectedSources = buildAutoDetectedSources(this.app);
		const mergedSources = mergeAutoDetectedSources(this.settings.captureSources, detectedSources);
		if (JSON.stringify(mergedSources) !== JSON.stringify(this.settings.captureSources)) {
			this.settings.captureSources = mergedSources;
			await this.saveData(this.settings);
		}
	}

	/** Merge a settings patch and persist it — the write path host interfaces expose (AR-8). */
	async updateSettings(patch: Partial<TTasksSettings>): Promise<void> {
		Object.assign(this.settings, patch);
		await this.saveSettings();
	}

	openCreateTask(type: TaskRecordType = 'task', options?: CreateTaskOptions): void {
		new CreateTaskModal(this.app, this, type, options).open();
	}

	promoteCapturedTask(task: ExternalTask): Promise<Task> {
		return promoteTaskToTTasks(task, this);
	}

	confirm(options: ConfirmModalOptions): Promise<boolean> {
		return confirmModal(this.app, options);
	}

	openGraphFullscreen(props: Omit<GraphExpandProps, 'host'>): void {
		new GraphExpandModal(this.app, { ...props, host: this }).open();
	}

	openCatchUp(paths?: string[]): void {
		new CatchUpModal(this.app, this, paths).open();
	}

	editSmartList(viewId: string): void {
		editSmartList(this, viewId);
	}

	renderMarkdown(markdown: string, el: HTMLElement, sourcePath: string, component: Component): Promise<void> {
		return MarkdownRenderer.render(this.app, markdown, el, sourcePath, component);
	}

	openFocusUntil(taskPath: string, taskName: string): void {
		new FocusUntilModal(this.app, this, taskPath, taskName).open();
	}

	async saveSettings() {
		this.settings = normalizeSettingsFromSources([DEFAULT_SETTINGS, this.settings]);
		await this.saveData(this.settings);
		this.settingsRevision.update((n) => n + 1);
	}

	async onExternalSettingsChange() {
		if (this.isApplyingExternalSettings) return;
		this.isApplyingExternalSettings = true;
		try {
			const previous = this.settings;
			const persisted = await this.loadData();
			const merged = normalizeSettingsFromSources([DEFAULT_SETTINGS, previous, persisted]);
			const changed = JSON.stringify(previous) !== JSON.stringify(merged);
			this.settings = merged;

			if (this.taskStore && changed) {
				await this.taskStore.load();
			}

			if (this.statusBarEl) {
				this.updateStatusBar();
			}

			// Canonicalize persisted settings to remove legacy keys and stale fields.
			await this.saveData(this.settings);
			if (changed) this.settingsRevision.update((n) => n + 1);
		} finally {
			this.isApplyingExternalSettings = false;
		}
	}

	/**
	 * Dev-only breadcrumb — scan counts, migration tallies, timings. Silent in a
	 * production build: Obsidian's review guidelines treat unconditional console
	 * chatter as noise, and none of this is actionable for a user. Real failures
	 * go to `logError`, which always reports.
	 */
	log(msg: string) {
		if (process.env.NODE_ENV !== 'production') {
			console.log(`[TTasks] ${msg}`);
		}
	}

	/** A failure a user might have to report. Always reaches the console. */
	logError(msg: string) {
		console.error(`[TTasks] ${msg}`);
	}

	notify(message: string): void {
		new Notice(message);
	}

	showTaskContextMenu(task: Task, event: MouseEvent): void {
		event.preventDefault();
		const menu = new Menu();
		addTaskContextMenuItems(menu, task, this.buildContextCallbacks());
		menu.showAtMouseEvent(event);
	}

	private buildContextCallbacks(): TaskContextMenuDeps {
		return createTaskContextMenuDeps({
			openTaskNote: (path) => this.taskStore.openFile(path),
			runQuickAction: (action, path) => this.runQuickAction(action, path),
			convertToProject: (path) => this.taskStore.convertToProject(path),
			duplicateTask: (path) => this.taskStore.duplicate(path),
			deleteTask: (path, options) => this.taskStore.delete(path, options),
			restoreTask: (path) => this.taskStore.restore(path),
			archiveTask: (path) => this.archiveService.archiveTask(path),
			setActiveTaskPath: (path) => this.activeTaskPath.set(path),
			notice: (message) => { new Notice(message); },
			createDependentTask: (path) => this.openLinkedCreateTask(path, 'after'),
			createBlockerTask: (path) => this.openLinkedCreateTask(path, 'before'),
			copyToClipboard: (text) => navigator.clipboard.writeText(text),
		});
	}

	/**
	 * The context menu's "New task before/after this": a new task linked into the
	 * source's chain, inheriting its project/area/labels/priority so it lands in
	 * the same context. "After" waits on the source; "before" is one the source
	 * waits on. Same flows as the graph's `+` handles.
	 */
	private openLinkedCreateTask(path: string, side: 'before' | 'after'): void {
		const source = this.taskStore.getByPath(path);
		const link = path.replace(/\.md$/, '');
		new CreateTaskModal(this.app, this, 'task', {
			...(side === 'after' ? { initialDependsOn: [link] } : { initialBlocks: [path] }),
			prefill: source
				? { parent_task: source.parent_task, area: source.area, labels: source.labels, priority: source.priority }
				: undefined,
		}).open();
	}

	private startAutoArchive(): void {
		if (this.settings.archive.mode !== 'scheduled') return;
		const run = () => {
			void this.archiveService.archiveEligibleTasks(this.settings.archive.daysAfterComplete).catch((err: unknown) => this.logError(`auto-archive failed: ${String(err)}`));
		};
		run(); // check on startup
		// Check hourly — registered interval cleaned up automatically on plugin unload
		this.registerInterval(window.setInterval(run, AUTO_ARCHIVE_CHECK_INTERVAL_MS));
	}

	taskStoreTasksSnapshot(): Task[] {
		return get(this.taskStore.tasks);
	}

	triggerTaskHoverPreview(pathLike: string, event: MouseEvent): void {
		const linktext = pathToLinktext(pathLike);
		const sourcePath = this.app.workspace.getActiveFile()?.path ?? `${linktext}.md`;
		const payload: HoverLinkPayload = {
			event,
			source: 'ttasks-board',
			hoverParent: this,
			targetEl: event.currentTarget as HTMLElement | null,
			linktext,
			sourcePath,
		};
		this.extendedWorkspace.trigger('hover-link', payload);
	}

	/** Open the plugin's settings tab, optionally jumping straight to one group (e.g. 'pomodoro'). */
	openPluginSettings(groupId?: string): void {
		const host = this.app as SettingsHost;
		if (host.setting?.open && host.setting.openTabById) {
			host.setting.open();
			host.setting.openTabById(this.manifest.id);
			// `display()` (re)populates containerEl as part of openTabById; defer a
			// tick so the group elements exist before we try to scroll to one.
			if (groupId) window.setTimeout(() => this.settingTab.openGroup(groupId), 0);
			return;
		}
		host.commands?.executeCommandById?.('app:open-settings');
	}

	async openCapturedTask(task: ExternalTask): Promise<void> {
		const file = this.app.vault.getFileByPath(task.location.filePath);
		if (!file) {
			new Notice(`Could not open source note: ${task.location.filePath}`);
			return;
		}

		const leaf = this.app.workspace.getLeaf('tab');
		await leaf.openFile(file);
		const editor = this.extractEditor(leaf.view);
		if (editor?.setCursor) {
			editor.setCursor({ line: Math.max(0, task.location.line - 1), ch: 0 });
		}
	}

	private extractEditor(view: unknown): { setCursor?: (pos: { line: number; ch: number }) => void } | null {
		if (!view || typeof view !== 'object') return null;
		const maybeEditor = (view as { editor?: unknown }).editor;
		if (!maybeEditor || typeof maybeEditor !== 'object') return null;
		const setCursor = (maybeEditor as { setCursor?: unknown }).setCursor;
		if (typeof setCursor !== 'function') return null;
		return { setCursor: setCursor as (pos: { line: number; ch: number }) => void };
	}

	private getTaskByPath(path: string): Task | null {
		return this.taskStore.getByPath(path) ?? null;
	}

	private registerProtocolHandler(): void {
		this.registerObsidianProtocolHandler('ttasks', (params) => {
			const parsed = parseProtocolAction(params as Record<string, unknown>);
			void dispatchProtocolAction(parsed, {
				openBoard: () => this.openBoard(),
				openTask: (path) => this.taskStore.openDetail(path),
				createTask: async (prefill) => { new CreateTaskModal(this.app, this, 'task', prefill ? { prefill } : undefined).open(); },
				createProject: async () => { new CreateTaskModal(this.app, this, 'project').open(); },
				runQuickAction: (action, path) => this.runQuickAction(action, path),
				openJump: async (query) => { this.openJumpToTask(query); },
				notice: (message) => { new Notice(message); },
			});
		});
	}

	private registerNativeContextMenus(): void {
		const addForTask = (menu: Menu, task: Task): void => {
			addTaskContextMenuItems(menu, task, this.buildContextCallbacks());
		};

		this.registerEvent(this.app.workspace.on('file-menu', (menu, file) => {
			if (!(file instanceof TFile)) return;
			const task = this.getTaskByPath(file.path);
			if (!task) return;
			addForTask(menu, task);
		}));

		this.registerEvent(this.extendedWorkspace.on('editor-menu', (menu: Menu, _editor, view) => {
			const file = view?.file;
			if (!(file instanceof TFile)) return;
			const task = this.getTaskByPath(file.path);
			if (!task) return;
			addForTask(menu, task);
		}));

		this.registerEvent(this.extendedWorkspace.on('files-menu', (menu: Menu, files) => {
			const taskFiles = files
				.filter((file): file is TFile => file instanceof TFile)
				.map((file) => this.getTaskByPath(file.path))
				.filter((task): task is Task => task !== null);

			if (taskFiles.length === 1) {
				addForTask(menu, taskFiles[0]);
				return;
			}

			if (taskFiles.length > 1) {
				menu.addSeparator();
				menu.addItem((item) => {
					item.setTitle('Open TTasks board');
					item.setIcon('check-square');
					item.onClick(() => {
						void this.openBoard();
					});
				});
			}
		}));
	}

	private initializeStatusBar(): void {
		if (Platform.isMobile) return;
		this.statusBarEl = this.addStatusBarItem();
		this.statusBarEl.addClass('ttasks-statusbar');
		this.statusBarEl.addEventListener('click', () => {
			const target = this.settings.statusBar.clickTarget;
			void this.openBoard().then(() => {
				// 'board' keeps whatever view is current; the others switch to it.
				if (target !== 'board') this.activeViewMode.set(target);
			});
		});

		const unsubscribeTasks = this.taskStore.tasks.subscribe(() => {
			this.updateStatusBar();
		});
		this.register(() => unsubscribeTasks());
		// Settings changes (hide-when-zero, block/start status) re-render the item.
		const unsubscribeSettings = this.settingsRevision.subscribe(() => {
			this.updateStatusBar();
		});
		this.register(() => unsubscribeSettings());
		// "Overdue" / "due today" counts are date-relative, so re-render at midnight.
		// The store fires once on subscribe, which doubles as the initial render.
		const unsubscribeToday = todayStore.subscribe(() => {
			this.updateStatusBar();
		});
		this.register(() => unsubscribeToday());
	}

	/**
	 * Open the "Jump to task" fuzzy switcher. Open (non-complete) tasks only —
	 * archived tasks never reach the store, so no extra filtering is needed.
	 */
	openJumpToTask(initialQuery?: string): void {
		const tasks = get(this.taskStore.tasks).filter((task) => !isClosed(task));
		if (tasks.length === 0) {
			new Notice('TTasks: no open tasks to jump to.');
			return;
		}
		new TaskJumpSuggestModal(this.app, tasks, (task) => {
			void this.taskStore.openDetail(task.path);
		}, initialQuery ?? '').open();
	}

	private openTaskLinkSuggest(): void {
		const editor = this.app.workspace.activeEditor?.editor;
		if (!editor) {
			new Notice('TTasks: open a markdown editor to insert a task link.');
			return;
		}

		const sourcePath = this.app.workspace.getActiveFile()?.path ?? '';
		const tasks = get(this.taskStore.tasks);
		if (tasks.length === 0) {
			new Notice('TTasks: no tasks available to link.');
			return;
		}

		new TaskLinkSuggestModal(this.app, tasks, (task) => {
			const pathWithoutExt = task.path.replace(/\.md$/, '');
			const link = buildAliasedLink({
				targetPathWithoutExt: pathWithoutExt,
				alias: task.name,
				sourcePath,
				resolveFile: (path) => {
					const resolved = this.app.vault.getAbstractFileByPath(path);
					return resolved instanceof TFile ? resolved : null;
				},
				generateMarkdownLink: (file, src, subpath, alias) => this.app.fileManager.generateMarkdownLink(file, src, subpath, alias),
			});
			editor.replaceSelection(link);
		}).open();
	}

	private updateStatusBar(): void {
		if (!this.statusBarEl) return;
		const summary = buildStatusSummary(get(this.taskStore.tasks), {
			blockStatus: this.statusPolicy.block,
			inProgressStatus: this.statusPolicy.start,
			schedule: this.taskSchedule(),
		});
		const attentionZero = summary.overdue === 0 && summary.blocked === 0;
		this.statusBarEl.toggleClass('ttasks-statusbar-hidden', attentionZero && this.settings.statusBar.hideWhenZero);
		this.statusBarEl.toggleClass('ttasks-statusbar-warning', summary.overdue > 0);
		this.statusBarEl.setText(summary.label);
		setTooltip(this.statusBarEl, summary.tooltip, { placement: 'top' });
	}

	/**
	 * Desktop-only Pomodoro countdown in the status bar so the running timer stays
	 * visible while working elsewhere. Hidden when idle; click toggles pause/resume.
	 * The session store already ticks once a second, so subscribing keeps the
	 * readout live without a second interval.
	 */
	private initializePomodoroStatusBar(): void {
		if (Platform.isMobile) return;
		this.pomodoroStatusBarEl = this.addStatusBarItem();
		this.pomodoroStatusBarEl.addClass('ttasks-pomo-statusbar');
		const iconEl = this.pomodoroStatusBarEl.createSpan({ cls: 'ttasks-pomo-statusbar-icon' });
		setIcon(iconEl, 'timer');
		this.pomodoroStatusBarTextEl = this.pomodoroStatusBarEl.createSpan({ cls: 'ttasks-pomo-statusbar-text' });
		this.pomodoroStatusBarEl.addEventListener('click', () => {
			if (this.pomodoroService.isActive()) this.pomodoroService.toggle();
		});

		const unsubscribe = this.pomodoroService.session.subscribe(() => this.updatePomodoroStatusBar());
		this.register(() => unsubscribe());
	}

	private updatePomodoroStatusBar(): void {
		if (!this.pomodoroStatusBarEl || !this.pomodoroStatusBarTextEl) return;
		const view = pomodoroStatusBarView(get(this.pomodoroService.session));
		this.pomodoroStatusBarEl.toggleClass('ttasks-statusbar-hidden', view === null);
		if (!view) return;
		this.pomodoroStatusBarTextEl.setText(view.text);
		this.pomodoroStatusBarEl.toggleClass('is-break', view.mode !== 'focus');
		this.pomodoroStatusBarEl.toggleClass('is-paused', !view.running);
		setTooltip(this.pomodoroStatusBarEl, view.tooltip, { placement: 'top' });
	}

	async runQuickAction(action: QuickActionId, path?: string, options?: { showNotice?: boolean }): Promise<boolean> {
		const showNotice = options?.showNotice ?? true;
		if (action === 'none') return false;

		const resolvedPath = path ?? get(this.activeTaskPath);
		if (!resolvedPath) {
			if (showNotice) new Notice('TTasks: no task selected - open a task in the detail panel first.');
			return false;
		}

		const task = this.taskStore.getByPath(resolvedPath);
		if (!task) {
			if (showNotice) new Notice('TTasks: selected task not found.');
			return false;
		}

		const result = resolveQuickAction(action, task, {
			today: localDateString(),
			completionStatus: this.statusPolicy.completion,
			startStatus: this.statusPolicy.start,
			blockStatus: this.statusPolicy.block,
			statuses: this.settings.statuses,
			deferDays: this.settings.quickActions.deferDays,
		});

		if (result.kind === 'error') {
			if (showNotice) new Notice(`TTasks: ${result.reason}`);
			return false;
		}

		// The 'complete' action routes through the shared completion helper so
		// recurring tasks spawn their next instance (guarded) from this path too.
		if (action === 'complete') {
			await this.taskStore.completeAndRecur(task);
		} else {
			await this.taskStore.update(resolvedPath, result.updates);
		}
		if (showNotice) new Notice(`TTasks: ${result.noticeLabel}`);
		return true;
	}
}
