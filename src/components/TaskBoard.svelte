<script lang="ts">
	import { onDestroy } from 'svelte';
	import { derived, get, writable } from 'svelte/store';
	import { Notice } from 'obsidian';
	import type { BoardHost } from './hosts';
	import type { Task } from '../types';
	import type { ExternalTask } from '../integration/types';
	import TaskList from './TaskList.svelte';
	import TaskKanban from './TaskKanban.svelte';
	import TaskAgenda from './TaskAgenda.svelte';
	import TaskToday from './TaskToday.svelte';
	import TaskGraph from './TaskGraph.svelte';
	import { createTaskQuery } from '../query/useTaskQuery';
	import { buildTaskSchedule, type ResolvedTaskDate } from '../store/taskSchedule';
	import { splitHolidayCalendar } from '../settings/holidays';
	import { resolveManagedOptions } from '../settings/managedListUtils';
	import FilterDropdown from './FilterDropdown.svelte';
	import { canToggleBuiltinCompleted, defaultCompletedVisibility } from './builtinViewCompletionToggle';
	import { canToggleLogbookRenderer, resolveViewRenderer, toggleLogbookRendererMode, type LogbookRendererModeMap } from './logbookViewMode';
	import { isArchivedTask, withArchived, type ArchivedTask } from '../store/archivedTask';
	import { t } from '../i18n';
	import BatchActionBar from './BatchActionBar.svelte';
	import { batchEligibility, clearSelection, selectAll, toggleSelection } from '../store/taskSelection';
	import {
		type BoardStateStores,
		clearSelectionOnViewChange,
		combineBoardTasks,
		createBoardStateService,
	} from '../store/BoardStateService';
import { localDateString, resolveWeekStart, type WeekStart } from '../utils/dateUtils';
	import { runBatchArchive, runBatchComplete, runBatchDelete } from './taskBoardBatchActions';
	import { buildBoardQuery, type ListGroupOverride, type ListSortOverride } from './boardQuery';
	import { buildToolbarFilterConditions, hasActiveToolbarFilters, supportsDateRangeFilter } from './boardFilters';
	import { buildImpedimentBadges, computeImpediments } from '../query/taskImpediment';
	import { buildTaskRefIndex } from '../utils/taskRef';
	import { buildBadgePalette } from '../utils/badgePalette';
	import type { FilterCondition, GroupField, SortField } from '../query/types';
	import { GROUP_FIELDS, SORT_FIELDS } from '../query/queryEditor';
	import {
		getRegisteredTaskViews,
		resolveTaskViewDefinition,
		resolveTaskViewId,
	} from '../views/viewRegistry';
	import { icon } from '../utils/icon';
	import {
		PRIORITIES,
		RENDERER_AGENDA,
		RENDERER_GRAPH,
		RENDERER_KANBAN,
		RENDERER_LIST,
		RENDERER_TODAY,
		type RendererType,
	} from '../constants';

	// "Project" reads better than the underlying field name for a task's parent.
	const GROUP_OVERRIDE_LABELS: Record<GroupField, string> = {
		status: 'Status', area: 'Area', priority: 'Priority', type: 'Type',
		due_date: 'Due date', parent_task: 'Project',
	};
	const SORT_OVERRIDE_LABELS: Record<SortField, string> = {
		name: 'Name', due_date: 'Due date', due_time: 'Due time', start_date: 'Start date',
		created: 'Created', completed: 'Completed date', priority: 'Priority', status: 'Status', area: 'Area', type: 'Type',
	};

	/** Everything the board may ask of the plugin (AR-8). */
	export let host: BoardHost;
	export let boardState: BoardStateStores | undefined = undefined;

	// Destructure stores for Svelte reactivity
	const resolvedBoardState = boardState ?? createBoardStateService({
		defaultViewId: resolveTaskViewId(host.settings, null),
		activeTaskPath: host.activeTaskPath,
		focusedTaskPath: host.focusedTaskPath,
	});
	const activeTaskPath = resolvedBoardState.activeTaskPath;
	const focusedTaskPath = resolvedBoardState.focusedTaskPath;
	const currentViewId = resolvedBoardState.currentViewId;
	const searchQuery = resolvedBoardState.searchQuery;
	const selectedPaths = resolvedBoardState.selectedPaths;
	const tasks = combineBoardTasks(host.taskStore.tasks, host.scanEngine.tasks);

	// Re-derive settings-based state whenever any leaf saves settings (e.g. the
	// rail adds a Smart List, or a Smart List query is edited in place).
	const settingsRevision = host.settingsRevision;
	let registeredViews = getRegisteredTaskViews(host.settings);
	let currentView = resolveTaskViewDefinition(host.settings, $currentViewId) ?? registeredViews[0];
	$: { void $settingsRevision; registeredViews = getRegisteredTaskViews(host.settings); }
	$: { void $settingsRevision; currentViewId.set(resolveTaskViewId(host.settings, $currentViewId)); }
	$: { void $settingsRevision; currentView = resolveTaskViewDefinition(host.settings, $currentViewId) ?? registeredViews[0]; }

	// Allow external callers (e.g. ReminderService) to switch the active view.
	const unsubscribeActiveViewMode = host.activeViewMode.subscribe(mode => {
		if (mode !== null) {
			currentViewId.set(resolveTaskViewId(host.settings, mode));
			host.activeViewMode.set(null);
		}
	});
	onDestroy(unsubscribeActiveViewMode);

	const unsubscribeSelectionReset = clearSelectionOnViewChange(currentViewId, selectedPaths);
	onDestroy(unsubscribeSelectionReset);

	// ── Multi-select ──────────────────────────────────────────────────────────
	$: eligibility = batchEligibility($selectedPaths, $tasks);

	function handleSelect(path: string): void {
		selectedPaths.update((current) => toggleSelection(current, path));
	}

	async function batchComplete(): Promise<void> {
		const nextSelection = await runBatchComplete({
			selectedPaths: $selectedPaths,
			completionStatus: host.statusPolicy.completion,
			today: localDateString(),
			updateTask: (path, updates) => host.taskStore.update(path, updates),
			clearSelection,
		});
		selectedPaths.set(nextSelection);
	}

	async function batchArchive(): Promise<void> {
		const nextSelection = await runBatchArchive({
			selectedPaths: $selectedPaths,
			archiveTask: (path) => host.archiveService.archiveTask(path),
			clearSelection,
		});
		selectedPaths.set(nextSelection);
	}

	async function batchDelete(): Promise<void> {
		const nextSelection = await runBatchDelete({
			selectedPaths: $selectedPaths,
			confirmDelete: (count) => host.confirm({
				title: 'Delete tasks',
				body: `Delete ${count} task${count === 1 ? '' : 's'}? This cannot be undone.`,
				ctaLabel: 'Delete',
			}),
			deleteTask: (path) => host.taskStore.delete(path),
			clearSelection,
		});
		selectedPaths.set(nextSelection);
	}

	// ── Archived tasks in the Logbook ─────────────────────────────────────────
	// They aren't in the store (the archive can be years of work), so they're
	// read when the Logbook opens and again shortly after the store changes,
	// which covers archiving from here. List only: a board card can be dragged
	// to a new status, and an archived note isn't one the store can write.
	const ARCHIVE_RELOAD_MS = 400;
	const LOGBOOK_PAGE_ROWS = 200;
	const archivedTasks = writable<ArchivedTask[]>([]);
	const includeArchived = writable(false);
	const listedTasks = derived([tasks, archivedTasks, includeArchived], ([$live, $archived, $include]) =>
		$include ? withArchived($live, $archived) : $live);
	let archiveTimer: ReturnType<typeof setTimeout> | undefined;
	let archiveRequest = 0;
	$: includeArchived.set(currentView.id === 'logbook' && currentRenderer === RENDERER_LIST);
	$: queueArchiveLoad($includeArchived, $tasks);

	function queueArchiveLoad(include: boolean, _changed: Task[]): void {
		clearTimeout(archiveTimer);
		if (!include) {
			archiveRequest += 1;
			// Only when there's something to drop: setting it re-runs the board's query.
			if (get(archivedTasks).length > 0) archivedTasks.set([]);
			return;
		}
		archiveTimer = setTimeout(() => void loadArchive(), get(archivedTasks).length === 0 ? 0 : ARCHIVE_RELOAD_MS);
	}

	async function loadArchive(): Promise<void> {
		const request = ++archiveRequest;
		try {
			const loaded = await host.archiveService.loadArchivedTasks();
			if (request === archiveRequest) archivedTasks.set(loaded);
		} catch {
			host.notify(t('logbook.loadFailed'));
		}
	}
	onDestroy(() => { clearTimeout(archiveTimer); archiveRequest += 1; });

	const isArchivedPath = (path: string) => get(archivedTasks).some((task) => task.path === path);

	function openFromList(path: string): void {
		// The detail pane edits through the store, so an archived note opens as itself.
		if (isArchivedPath(path)) { void host.taskStore.openFile(path); return; }
		focusedTaskPath.set(path);
		void host.taskStore.openDetail(path);
	}

	async function restoreFinished(path: string): Promise<void> {
		if (!isArchivedPath(path)) return host.taskStore.restore(path);
		await host.archiveService.restoreTask(path);
		await loadArchive();
	}

	// ── Filter state (routed through the query engine) ────────────────────────
	// Multi-select: each holds the values a user ticked in its dropdown, ORed
	// within a field and ANDed across fields (see boardFilters.ts).
	let filterStatus: string[]   = [];
	let filterPriority: string[] = [];
	let filterArea: string[]     = [];
	let filterLabels: string[]   = [];
	// Date-range filter — only surfaced for the Agenda view, on top of its
	// existing date-bucket grouping (backlog: "Agenda: date-range filter").
	let filterDateFrom = '';
	let filterDateTo   = '';
	let showCompletedByViewId: Record<string, boolean> = { ...(host.settings.showCompletedByViewId ?? {}) };
	let logbookRendererModeByViewId: LogbookRendererModeMap = {
		logbook: host.settings.logbookRendererMode,
	};
	let listGroupOverrideByViewId: Record<string, ListGroupOverride> = { ...(host.settings.listGroupOverrideByViewId ?? {}) };
	let listSortOverrideByViewId: Record<string, ListSortOverride> = { ...(host.settings.listSortOverrideByViewId ?? {}) };

	$: observedAreas = [...new Set(
		$listedTasks.map(t => t.area).filter((a): a is string => !!a)
	)];
	// Settings is the source of truth; stray/legacy frontmatter areas appear
	// below a divider as a safety net.
	$: areaOptions = resolveManagedOptions(host.settings.areas ?? [], observedAreas);
	$: hasAreaOptions = areaOptions.managed.length > 0 || areaOptions.unmanaged.length > 0;

	$: dateRangeSupported = supportsDateRangeFilter(currentRenderer);
	$: toolbarFilters = {
		status: filterStatus,
		priority: filterPriority,
		area: filterArea,
		labels: filterLabels,
		dateFrom: filterDateFrom,
		dateTo: filterDateTo,
	};
	$: hasActiveFilters = hasActiveToolbarFilters(toolbarFilters, currentRenderer, $searchQuery);
	// Settings first, then anything only the vault knows about — a task filed
	// under a since-deleted label still has to be findable.
	$: observedLabels = [...new Set($listedTasks.flatMap(t => t.labels ?? []))];
	$: labelOptions = resolveManagedOptions(host.settings.labelValues ?? [], observedLabels);
	$: canToggleCompletedForCurrentView = canToggleBuiltinCompleted(currentView);
	$: showCompleted = showCompletedByViewId[currentView.id] ?? defaultCompletedVisibility(currentView);
	$: currentRenderer = resolveViewRenderer(currentView.id, currentView.renderer, logbookRendererModeByViewId) as RendererType;
	$: currentGroupOverride = listGroupOverrideByViewId[currentView.id] ?? null;
	$: currentSortOverride = listSortOverrideByViewId[currentView.id] ?? null;

	function effectiveQuery(
		view: typeof currentView,
		renderer: typeof currentRenderer,
		showCompletedForView: boolean,
		groupOverride: ListGroupOverride | null,
		sortOverride: ListSortOverride | null,
	) {
		return buildBoardQuery(view, renderer, showCompletedForView, groupOverride, sortOverride);
	}

	async function setGroupOverride(viewId: string, next: ListGroupOverride | ''): Promise<void> {
		listGroupOverrideByViewId = { ...listGroupOverrideByViewId };
		if (next === '') delete listGroupOverrideByViewId[viewId];
		else listGroupOverrideByViewId[viewId] = next;
		await host.updateSettings({ listGroupOverrideByViewId });
	}

	async function setSortOverride(viewId: string, field: SortField | '', direction: 'asc' | 'desc'): Promise<void> {
		listSortOverrideByViewId = { ...listSortOverrideByViewId };
		if (field === '') delete listSortOverrideByViewId[viewId];
		else listSortOverrideByViewId[viewId] = { field, direction };
		await host.updateSettings({ listSortOverrideByViewId });
	}

	// Kept as plain functions (not inline template casts) — Svelte's template
	// expression parser chokes on TS union-type "as" casts written inline.
	function onGroupOverrideSelectChange(event: Event): void {
		const value = (event.currentTarget as HTMLSelectElement).value;
		void setGroupOverride(currentView.id, value === '' ? '' : (value as ListGroupOverride));
	}

	function onSortOverrideFieldSelectChange(event: Event): void {
		const value = (event.currentTarget as HTMLSelectElement).value;
		void setSortOverride(currentView.id, value === '' ? '' : (value as SortField), currentSortOverride?.direction ?? 'asc');
	}

	function onSortOverrideDirectionToggle(): void {
		if (!currentSortOverride) return;
		void setSortOverride(currentView.id, currentSortOverride.field, currentSortOverride.direction === 'asc' ? 'desc' : 'asc');
	}

	let currentBoardQuery = effectiveQuery(currentView, currentRenderer, showCompleted, currentGroupOverride, currentSortOverride);
	$: currentBoardQuery = effectiveQuery(currentView, currentRenderer, showCompleted, currentGroupOverride, currentSortOverride);

	// Resolve dependency-chain schedules once for the whole board; passed to list
	// rows so tasks whose finish is implied by their chain show a projected badge.
	$: holidayCalendar = splitHolidayCalendar(host.settings.holidays);
	$: calendarConfig = {
		holidays: holidayCalendar.holidays,
		recurringHolidays: holidayCalendar.recurringHolidays,
		areaWorkweek: host.settings.areaWorkweek,
	};
	$: schedule = buildTaskSchedule($tasks, { calendarConfig });
	// `createTaskQuery` needs a store, not a plain reactive value, so its
	// derived pipeline recomputes whenever the resolved schedule changes —
	// keeping any due_date-keyed filter/sort/group in sync with the same
	// computed dates the row badges already show.
	const scheduleStore = writable<Map<string, ResolvedTaskDate>>(new Map());
	$: scheduleStore.set(schedule);

	const weekStartStore = writable<WeekStart>(0);
	$: { void $settingsRevision; weekStartStore.set(resolveWeekStart(host.settings.weekStartsOn)); }

	const { result: groupedTasks, query } = createTaskQuery(listedTasks, {
		filter: currentBoardQuery.filter,
		sort: currentBoardQuery.sort,
		group: currentBoardQuery.group,
		limit: currentBoardQuery.limit,
		limitPerGroup: currentBoardQuery.limitPerGroup,
		search: currentBoardQuery.search,
		activeStatusBucket: currentBoardQuery.activeStatusBucket,
		readyFirst: currentBoardQuery.readyFirst,
	}, scheduleStore, undefined, weekStartStore);

	// Rebuild the filter spec whenever any filter control changes
	$: {
		const conditions = [
			...currentBoardQuery.filter.conditions,
			...buildToolbarFilterConditions(toolbarFilters, currentRenderer),
		];
		query.update(q => ({
			...q,
			filter: { logic: currentBoardQuery.filter.logic, conditions },
			search: $searchQuery || currentBoardQuery.search || undefined,
			sort: currentBoardQuery.sort,
			group: currentBoardQuery.group,
			limit: currentBoardQuery.limit,
			limitPerGroup: currentBoardQuery.limitPerGroup,
			activeStatusBucket: currentBoardQuery.activeStatusBucket,
			readyFirst: currentBoardQuery.readyFirst,
		}));
	}

	function clearFilters() {
		searchQuery.set('');
		filterStatus   = [];
		filterPriority = [];
		filterArea     = [];
		filterLabels   = [];
		filterDateFrom = '';
		filterDateTo   = '';
	}

	async function toggleCompletedVisibility(view: typeof currentView) {
		const current = showCompletedByViewId[view.id] ?? defaultCompletedVisibility(view);
		showCompletedByViewId = {
			...showCompletedByViewId,
			[view.id]: !current,
		};
		await host.updateSettings({ showCompletedByViewId });
	}

	async function toggleLogbookRenderer(viewId: string) {
		const nextModes = toggleLogbookRendererMode(viewId, logbookRendererModeByViewId);
		logbookRendererModeByViewId = nextModes;
		const nextMode = nextModes.logbook ?? 'list';
		if (host.settings.logbookRendererMode === nextMode) return;
		await host.updateSettings({ logbookRendererMode: nextMode });
	}

	// ──────────────────────────────────────────────────────────────────────────

	// The resolved status pointers. See settings/statusPolicy.
	$: statusPolicy = host.statusPolicy;
	$: configuredStatuses = statusPolicy.all;
	// One palette for every renderer, rebuilt only when the colour maps change —
	// so a row, its kanban card and its graph node can't resolve a colour
	// differently. See utils/badgePalette.
	$: palette = buildBadgePalette(host.settings);

	// Derived Blocked/Hold cascade (#8) — computed from the full task list so a
	// blocker outside the current filter still impedes, and recomputed rather than
	// stored so clearing a blocker restores its dependents with no bookkeeping.
	$: impedimentStatuses = {
		blockStatus: statusPolicy.block,
		holdStatus: statusPolicy.hold,
		futureStatus: statusPolicy.future,
	};
	$: impediments = computeImpediments($tasks, impedimentStatuses);
	$: impedimentBadges = buildImpedimentBadges(
		impediments,
		impedimentStatuses,
		buildTaskRefIndex($tasks),
		palette,
	);

	$: if ($focusedTaskPath && !$tasks.some((task) => task.path === $focusedTaskPath)) {
		focusedTaskPath.set(null);
	}

	function openNewTask()    { host.openCreateTask('task'); }
	function openContextMenu(task: Task, event: MouseEvent) {
		if ((task as ExternalTask).external || isArchivedTask(task)) return;
		host.showTaskContextMenu(task, event);
	}

	function openGraphFullscreen(mode: 'dependency' | 'overview') {
		host.openGraphFullscreen({
			groups: groupedTasks,
			palette,
			activeTaskPath,
			defaultGraphMode: mode,
			onOpen: (path) => {
				focusedTaskPath.set(path);
				host.taskStore.openDetail(path);
			},
			onContextMenu: openContextMenu,
		});
	}

	async function promoteCapturedTask(external: ExternalTask): Promise<void> {
		try {
			const created = await host.promoteCapturedTask(external);
			await host.taskStore.openDetail(created.path);
			new Notice(`Promoted: ${created.name}`);
		} catch (error) {
			new Notice(error instanceof Error ? error.message : 'Unable to promote captured task.');
		}
	}

	// Row-level plugin calls, handed down as callbacks so TaskList / TaskAgenda /
	// TaskRow stay plugin-free (AR-1).
	function openCapturedTask(task: ExternalTask): void {
		void host.openCapturedTask(task);
	}

	function triggerHoverPreview(path: string, event: MouseEvent): void {
		host.triggerTaskHoverPreview(path, event);
	}
</script>

<div class="tt-board">

	<!-- Column: filter + content. The nav rail and detail pane live in their
		own sidebar leaves (TaskRailView / TaskDetailView). -->
	<div class="tt-board-main">

			<!-- Filter bar -->
			<div class="tt-filter-bar">
				<div class="tt-search-wrap">
					<span class="tt-search-icon" use:icon={'search'}></span>
					<input
						class="tt-search-input"
						type="text"
						placeholder="Search tasks…"
						title="Search name and notes. Type a task's hash (a1b2c3), or #a1b2 to match the hash only."
						bind:value={$searchQuery}
					/>
					{#if $searchQuery}
						<button class="tt-search-clear" on:click={() => searchQuery.set('')} aria-label="Clear search">
							<span use:icon={'x'}></span>
						</button>
					{/if}
				</div>

				<FilterDropdown
					label="Status"
					options={configuredStatuses}
					selected={filterStatus}
					on:change={(e) => { filterStatus = e.detail; }}
				/>

				<FilterDropdown
					label="Priority"
					options={PRIORITIES}
					selected={filterPriority}
					on:change={(e) => { filterPriority = e.detail; }}
				/>

				<FilterDropdown
					label="Area"
					options={areaOptions.managed}
					secondaryOptions={areaOptions.unmanaged}
					selected={filterArea}
					on:change={(e) => { filterArea = e.detail; }}
				/>

				<FilterDropdown
					label="Labels"
					options={labelOptions.managed}
					secondaryOptions={labelOptions.unmanaged}
					selected={filterLabels}
					on:change={(e) => { filterLabels = e.detail; }}
				/>

				{#if dateRangeSupported}
					<!-- Behind a dropdown like the rest: two bare date inputs cost ~300px
						of the bar, which pushed it onto a second row and broke the
						44px header alignment with the detail pane's topbar. -->
					<FilterDropdown label="Due" active={!!(filterDateFrom || filterDateTo)}>
						<div class="tt-filter-date-range" aria-label="Filter by due-date range">
							<input
								class="tt-filter-select tt-filter-date"
								type="date"
								bind:value={filterDateFrom}
								aria-label="Due on or after"
								max={filterDateTo || undefined}
							/>
							<span class="tt-filter-date-sep">–</span>
							<input
								class="tt-filter-select tt-filter-date"
								type="date"
								bind:value={filterDateTo}
								aria-label="Due on or before"
								min={filterDateFrom || undefined}
							/>
						</div>
						{#if filterDateFrom || filterDateTo}
							<hr class="tt-divider" />
							<button
								type="button"
								class="tt-btn tt-btn-sm tt-filter-date-clear"
								on:click={() => { filterDateFrom = ''; filterDateTo = ''; }}
							>Clear due range</button>
						{/if}
					</FilterDropdown>
				{/if}

				{#if currentRenderer === RENDERER_LIST}
					<select
						class="tt-filter-select"
						value={currentGroupOverride ?? ''}
						on:change={onGroupOverrideSelectChange}
						aria-label="Group by"
					>
						<option value="">Group: Default</option>
						<option value="none">Group: None</option>
						{#each GROUP_FIELDS as f}
							<option value={f}>Group: {GROUP_OVERRIDE_LABELS[f] ?? f}</option>
						{/each}
					</select>

					<select
						class="tt-filter-select"
						value={currentSortOverride?.field ?? ''}
						on:change={onSortOverrideFieldSelectChange}
						aria-label="Sort by"
					>
						<option value="">Sort: Default</option>
						{#each SORT_FIELDS as f}
							<option value={f}>Sort: {SORT_OVERRIDE_LABELS[f] ?? f}</option>
						{/each}
					</select>

					{#if currentSortOverride}
						<button
							type="button"
							class="tt-filter-select tt-filter-sort-direction"
							on:click={onSortOverrideDirectionToggle}
							aria-label={currentSortOverride.direction === 'asc' ? 'Ascending — click for descending' : 'Descending — click for ascending'}
						>
							<span use:icon={currentSortOverride.direction === 'asc' ? 'arrow-up' : 'arrow-down'}></span>
						</button>
					{/if}
				{/if}

				{#if hasActiveFilters}
					<button class="tt-filter-clear" on:click={clearFilters}>Clear</button>
				{/if}

				{#if canToggleCompletedForCurrentView}
					<button class="tt-filter-toggle-completed" on:click={() => toggleCompletedVisibility(currentView)}>
						{showCompleted ? 'Hide Completed' : 'Show Completed'}
					</button>
				{/if}

				{#if canToggleLogbookRenderer(currentView.id)}
					<button class="tt-filter-toggle-completed" title={t('logbook.toggleTitle')} on:click={() => void toggleLogbookRenderer(currentView.id)}>
						{currentRenderer === RENDERER_KANBAN ? t('logbook.showList') : t('logbook.showBoard')}
					</button>
				{/if}

				{#if currentView.source === 'custom'}
					<button
						class="tt-filter-edit-view"
						on:click={() => host.editSmartList(currentView.id)}
						aria-label="Edit current Smart List"
					>
						<span use:icon={'sliders-horizontal'}></span>
						<span>Edit View</span>
					</button>
				{/if}
			</div>

			<!-- View content -->
			<div class="tt-board-content">
				{#if currentRenderer === RENDERER_LIST}
					<TaskList
						onOpenCaptured={openCapturedTask}
						onHoverPreview={triggerHoverPreview}
						viewId={currentView.id}
						groups={groupedTasks}
						{schedule}
						{impedimentBadges}
						statuses={configuredStatuses}
						hierarchy={currentView.presentation.hierarchy}
						{palette}
						{activeTaskPath}
						focusedTaskPath={$focusedTaskPath}
						onOpen={openFromList}
						onRestore={currentView.id === 'logbook' ? restoreFinished : undefined}
						emptyMessage={currentView.id === 'logbook' ? t('logbook.empty') : undefined}
						pageSize={currentView.id === 'logbook' ? LOGBOOK_PAGE_ROWS : undefined}
						onContextMenu={openContextMenu}
						onPromote={promoteCapturedTask}
						onNewTask={openNewTask}
						selectable={true}
						selectedPaths={$selectedPaths}
						onSelect={handleSelect}
					/>
				{:else if currentRenderer === RENDERER_KANBAN}
					<TaskKanban
						getTaskByPath={(path) => host.taskStore.getByPath(path)}
						onSetStatus={(task, status) => { void host.taskStore.setStatus(task, status); }}
						collapsedColumnIds={host.settings.kanbanCollapsedColumns}
						onCollapsedColumnsChange={(ids) => host.updateSettings({ kanbanCollapsedColumns: ids })}
						onHoverPreview={triggerHoverPreview}
						groups={groupedTasks}
						{schedule}
						statuses={configuredStatuses}
						{palette}
						blockStatus={statusPolicy.block}
						holdStatus={statusPolicy.hold}
						{impedimentBadges}
						kanbanCardFields={host.settings.kanbanCardFields}
						{activeTaskPath}
						onOpen={(path) => {
							focusedTaskPath.set(path);
							host.taskStore.openDetail(path);
						}}
						onContextMenu={openContextMenu}
					/>
				{:else if currentRenderer === RENDERER_GRAPH}
					<TaskGraph
						{host}
						groups={groupedTasks}
						defaultGraphMode={currentView.presentation.graphMode}
						{palette}
						{activeTaskPath}
						onOpen={(path) => {
							focusedTaskPath.set(path);
							host.taskStore.openDetail(path);
						}}
						onContextMenu={openContextMenu}
						onToggleFullscreen={() => openGraphFullscreen(currentView.presentation.graphMode)}
					/>
				{:else if currentRenderer === RENDERER_TODAY}
					<TaskToday
						onOpenCaptured={openCapturedTask}
						onHoverPreview={triggerHoverPreview}
						groups={groupedTasks}
						allTasks={$tasks}
						{schedule}
						{impediments}
						{impedimentBadges}
						startStatus={statusPolicy.start}
						onStart={(path) => void host.runQuickAction('start', path)}
						onCatchUp={(paths) => host.openCatchUp(paths)}
						{palette}
						{activeTaskPath}
						onOpen={(path) => {
							focusedTaskPath.set(path);
							host.taskStore.openDetail(path);
						}}
						onContextMenu={openContextMenu}
						selectable={true}
						selectedPaths={$selectedPaths}
						onSelect={handleSelect}
					/>
				{:else if currentRenderer === RENDERER_AGENDA}
					<TaskAgenda
						forecast={currentView.source === 'builtin' && currentView.id === 'agenda'}
						onOpenToday={() => currentViewId.set(resolveTaskViewId(host.settings, 'today'))}
						onCatchUp={(paths) => host.openCatchUp(paths)}
						onOpenCaptured={openCapturedTask}
						onHoverPreview={triggerHoverPreview}
						groups={groupedTasks}
						{schedule}
						{impedimentBadges}
						{palette}
						{activeTaskPath}
						onOpen={(path) => {
							focusedTaskPath.set(path);
							host.taskStore.openDetail(path);
						}}
						onContextMenu={openContextMenu}
						selectable={true}
						selectedPaths={$selectedPaths}
						onSelect={handleSelect}
					/>
				{/if}
				{#if (currentRenderer === RENDERER_LIST || currentRenderer === RENDERER_AGENDA || currentRenderer === RENDERER_TODAY) && $selectedPaths.size > 0}
					<BatchActionBar
						selectedCount={$selectedPaths.size}
						{eligibility}
						onArchive={batchArchive}
						onComplete={batchComplete}
						onDelete={batchDelete}
						onClear={() => { selectedPaths.set(clearSelection()); }}
					/>
				{/if}
			</div>

	</div>

	<!-- ── FAB ───────────────────────────────────────────────────────────────── -->
	{#if host.settings.fabPosition !== 'hidden'}
		<button
			class="tt-fab"
			class:tt-fab-left={host.settings.fabPosition === 'left'}
			on:click={openNewTask}
			aria-label="New task"
		>
			<span use:icon={'plus'}></span>
		</button>
	{/if}

</div>

<style>
	/* Design tokens (--tt-space-*, --tt-*-radius) are defined once in styles.css */
	/* on .tt-board and inherit to every descendant component. */

	/* ── Root ──────────────────────────────────────────────────────────────────── */
	/* The board leaf is a single column: filter bar + view content. The nav
		rail and detail pane live in their own sidebar leaves. */
	.tt-board {
		display: flex;
		flex-direction: column;
		height: 100%;
		overflow: hidden;
		position: relative; /* anchor for the FAB */
	}

	.tt-board-main {
		flex: 1;
		display: flex;
		flex-direction: column;
		overflow: hidden;
		min-width: 0;
	}

	/* ── Filter bar ────────────────────────────────────────────────────────────── */
	.tt-filter-bar {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		row-gap: 4px;
		gap: 6px;
		padding: 6px 10px;
		/* Shared header height so the main-view header border-bottom lines up */
		/* pixel-for-pixel with the detail pane's topbar (BUGFIX #7). */
		min-height: 44px;
		box-sizing: border-box;
		border-bottom: 1px solid var(--background-modifier-border);
		flex-shrink: 0;
		background: var(--background-primary);
	}

	.tt-search-wrap {
		display: flex;
		align-items: center;
		flex: 1;
		background: var(--background-modifier-form-field);
		border: var(--input-border-width, var(--border-width, 1px)) solid var(--background-modifier-border);
		border-radius: var(--tt-control-radius);
		padding: 0 8px;
		gap: 6px;
		/* Enough to stay a usable search box once four filter dropdowns share the
			bar; `min-width: 0` let flex collapse it to the icon alone. The bar wraps
			before the search does. */
		min-width: 148px;
		transition: border-color 0.12s;
	}

	/* The input's own outline is suppressed, so the wrapper must carry focus. */
	.tt-search-wrap:focus-within {
		border-color: var(--background-modifier-border-focus);
	}

	.tt-search-icon {
		width: 14px;
		height: 14px;
		flex-shrink: 0;
		color: var(--text-muted);
		display: flex;
		align-items: center;
	}

	.tt-search-input {
		flex: 1;
		border: none;
		background: transparent;
		color: var(--text-normal);
		font-size: 0.88rem;
		padding: 5px 0;
		outline: none;
		min-width: 0;
	}
	.tt-search-input::placeholder { color: var(--text-faint); }

	.tt-search-clear {
		display: flex;
		align-items: center;
		padding: 2px;
		border: none;
		background: transparent;
		color: var(--text-muted);
		cursor: pointer;
		border-radius: var(--radius-s, 4px);
		flex-shrink: 0;
	}
	.tt-search-clear:hover { color: var(--text-normal); }

	.tt-filter-date-range {
		display: flex;
		align-items: center;
		gap: 4px;
		flex-shrink: 0;
		padding: 2px;
	}

	.tt-filter-date-clear {
		width: 100%;
	}

	.tt-filter-date {
		cursor: text;
		color-scheme: light dark;
	}

	.tt-filter-date-sep {
		color: var(--text-faint);
		font-size: 0.8rem;
	}

	.tt-filter-sort-direction {
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 4px 6px;
	}

	.tt-filter-clear {
		font-size: 0.8rem;
		padding: 4px 10px;
		border: var(--border-width, 1px) solid var(--background-modifier-border);
		border-radius: var(--tt-button-radius);
		background: transparent;
		color: var(--text-muted);
		cursor: pointer;
		white-space: nowrap;
		flex-shrink: 0;
	}
	.tt-filter-clear:hover {
		color: var(--text-normal);
		background: var(--interactive-hover, var(--background-modifier-hover));
	}

	.tt-filter-edit-view,
	.tt-filter-toggle-completed {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		font-size: 0.8rem;
		font-weight: 600;
		padding: 4px 10px;
		border: var(--border-width, 1px) solid var(--background-modifier-border);
		border-radius: var(--tt-button-radius);
		background: transparent;
		color: var(--text-muted);
		cursor: pointer;
		white-space: nowrap;
		flex-shrink: 0;
	}

	.tt-filter-edit-view:hover,
	.tt-filter-toggle-completed:hover {
		color: var(--text-normal);
		background: var(--interactive-hover, var(--background-modifier-hover));
	}

	/* ── View content ──────────────────────────────────────────────────────────── */
	.tt-board-content {
		flex: 1;
		overflow: hidden; /* each view manages its own scroll */
		display: flex;
		flex-direction: column;
	}

	/* ── FAB ───────────────────────────────────────────────────────────────────── */
	.tt-fab {
		position: absolute;
		bottom: calc(16px + env(safe-area-inset-bottom, 0px));
		right: 16px;
		width: 52px;
		height: 52px;
		border-radius: 50%;
		border: none;
		background: var(--interactive-accent);
		color: var(--text-on-accent);
		font-size: 1.4rem;
		cursor: pointer;
		box-shadow: 0 2px 10px rgba(var(--mono-rgb-100), 0.25);
		display: flex;
		align-items: center;
		justify-content: center;
		transition: background 0.12s;
		z-index: 10;
	}
	.tt-fab:hover { background: var(--interactive-accent-hover); }
	.tt-fab-left  { right: unset; left: 16px; }

	/* ── Mobile ────────────────────────────────────────────────────────────────── */
	@media (max-width: 768px) {
		/* FAB above safe area */
		.tt-fab {
			bottom: calc(20px + env(safe-area-inset-bottom, 0px));
		}
	}
</style>
