<script lang="ts">
	import TaskRow from './TaskRow.svelte';
	import type { Readable, Writable } from 'svelte/store';
	import type { Task } from '../types';
	import type { ExternalTask } from '../integration/types';
	import type { TaskGroup } from '../query/types';
	import type { ResolvedTaskDate } from '../store/taskSchedule';
	import type { ImpedimentBadge } from '../query/taskImpediment';
	import type { BadgePalette } from '../utils/badgePalette';
	import { t } from '../i18n';
	import {
		buildListRows, labelForGroup, labelForLogbookGroup, limitSectionRows,
		type ListHierarchyMode, type ListSection,
	} from './viewAdapters';

	export let viewId = '';
	export let groups: Readable<TaskGroup[]>;
	export let schedule: Map<string, ResolvedTaskDate> | undefined = undefined;
	export let impedimentBadges: Map<string, ImpedimentBadge> | undefined = undefined;
	export let statuses: readonly string[];
	export let hierarchy: ListHierarchyMode = 'tree';
	/** Resolved area/label/status colours. See utils/badgePalette. */
	export let palette: BadgePalette;
	export let activeTaskPath: Writable<string | null>;
	export let onOpen: (path: string) => void;
	export let onContextMenu: ((task: Task, event: MouseEvent) => void) | undefined = undefined;
	export let onRestore: ((path: string) => Promise<void>) | undefined = undefined;
	export let onNewTask: (() => void) | undefined = undefined;
	export let selectable = false;
	export let selectedPaths: Set<string> = new Set();
	export let onSelect: ((path: string) => void) | undefined = undefined;
	export let focusedTaskPath: string | null = null;
	export let onPromote: ((task: ExternalTask) => void) | undefined = undefined;
	export let onOpenCaptured: ((task: ExternalTask) => void) | undefined = undefined;
	export let onHoverPreview: ((path: string, event: MouseEvent) => void) | undefined = undefined;

	/** Shown instead of the "create your first task" prompt when the list is empty. */
	export let emptyMessage: string | undefined = undefined;
	/** Rows to start with; the rest are behind "Show more". For lists that only grow. */
	export let pageSize = Infinity;

	let collapsedPaths = new Set<string>();
	let pages = 1;
	$: labelFor = viewId === 'logbook' ? labelForLogbookGroup : labelForGroup;

	function buildSections(groups: TaskGroup[], configuredStatuses: readonly string[], label: (key: string) => string): ListSection[] {
		const statusTasks = new Map<string, Task[]>();
		const projectTasks: Task[] = [];

		for (const group of groups) {
			for (const task of group.tasks) {
				if (task.type === 'project') {
					projectTasks.push(task);
				} else {
					const current = statusTasks.get(group.key) ?? [];
					statusTasks.set(group.key, [...current, task]);
				}
			}
		}

		const sections: ListSection[] = [];
		for (const status of configuredStatuses) {
			const tasks = statusTasks.get(status);
			if (tasks && tasks.length > 0) {
				sections.push({ key: status, label: label(status), tasks });
				statusTasks.delete(status);
			}
		}
		for (const [key, tasks] of statusTasks.entries()) {
			sections.push({ key, label: label(key), tasks });
		}
		if (projectTasks.length > 0) {
			sections.push({ key: 'project', label: 'Projects', tasks: projectTasks });
		}
		return sections;
	}

	$: sections = buildSections($groups, statuses ?? [], labelFor);
	$: page = limitSectionRows(
		sections.map((section) => ({ ...section, rows: buildListRows(section.tasks, collapsedPaths, hierarchy) })),
		pageSize * pages,
	);

	function toggleExpanded(path: string): void {
		const next = new Set(collapsedPaths);
		if (next.has(path)) {
			next.delete(path);
		} else {
			next.add(path);
		}
		collapsedPaths = next;
	}
</script>

<div class="tt-list">
	{#if sections.length === 0}
		<div class="tt-empty">
			{#if emptyMessage}
			<p>{emptyMessage}</p>
			{:else}
			<p>No tasks yet.</p>
			<p class="tt-empty-hint">Create your first task to get started.</p>
			{#if onNewTask}
				<button class="tt-btn tt-btn-primary tt-empty-cta" on:click={onNewTask}>+ New task</button>
			{/if}
			{/if}
		</div>
	{:else}
		{#each page.sections as section (section.key)}
				<section class="tt-group">
					<h3 class="tt-group-heading">
						{section.label}
						<span class="tt-count">{section.tasks.length}</span>
					</h3>
					<ul class="tt-task-list">
						{#each section.rows as row (row.task.path)}
							<TaskRow
								{onOpenCaptured}
								{onHoverPreview}
								{viewId}
								task={row.task}
								{schedule}
								impediment={impedimentBadges?.get(row.task.path)}
								active={$activeTaskPath === row.task.path}
								{palette}
								{onOpen}
								indent={row.depth}
								expandable={row.expandable}
								expanded={row.expanded}
								onExpand={() => toggleExpanded(row.task.path)}
								onContextMenu={onContextMenu}
								onRestore={onRestore}
								{selectable}
								selected={selectedPaths.has(row.task.path)}
								keyboardFocused={focusedTaskPath === row.task.path}
								{onSelect}
								{onPromote}
							/>
						{/each}
					</ul>
				</section>
		{/each}
		{#if page.hidden > 0}
			<button type="button" class="tt-btn tt-list-more" on:click={() => { pages += 1; }}>{t('list.showMore', { count: page.hidden })}</button>
		{/if}
	{/if}
</div>

<style>
	.tt-list {
		/* Bottom room so the floating + button never covers the last row's button. */
		padding: var(--size-4-2, 8px) var(--size-4-1, 4px) calc(88px + env(safe-area-inset-bottom, 0px));
		display: flex;
		flex-direction: column;
		gap: var(--size-4-4, 16px);
		max-width: 660px;
		overflow-y: auto;
		flex: 1;
	}

	/* .tt-empty, .tt-group-heading, .tt-count, .tt-btn are plugin-global (styles.css). */

	.tt-list .tt-list-more {
		align-self: center;
		flex: none;
		min-height: 40px;
	}

	.tt-empty-cta {
		margin-top: var(--tt-space-3, 12px);
	}

	/* .tt-task-list (incl. row separators) is plugin-global (styles.css). */
</style>
