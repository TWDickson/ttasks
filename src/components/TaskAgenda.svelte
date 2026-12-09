<script lang="ts">
	import TaskRow from './TaskRow.svelte';
	import type { Readable, Writable } from 'svelte/store';
	import type { Task } from '../types';
	import type { ExternalTask } from '../integration/types';
	import type { TaskGroup } from '../query/types';
	import type { ResolvedTaskDate } from '../store/taskSchedule';
	import type { ImpedimentBadge } from '../query/taskImpediment';
	import type { BadgePalette } from '../utils/badgePalette';
	import { AGENDA_BUCKET_LABELS, AGENDA_BUCKET_COLORS, isAgendaBucketKey } from '../query/agendaBuckets';
	import { t } from '../i18n';

	export let groups: Readable<TaskGroup[]>;
	export let schedule: Map<string, ResolvedTaskDate> | undefined = undefined;
	export let impedimentBadges: Map<string, ImpedimentBadge> | undefined = undefined;
	/** Resolved area/label/status colours. See utils/badgePalette. */
	export let palette: BadgePalette;
	export let activeTaskPath: Writable<string | null>;
	export let onOpen: (path: string) => void;
	export let onContextMenu: ((task: Task, event: MouseEvent) => void) | undefined = undefined;
	export let selectable = false;
	export let selectedPaths: Set<string> = new Set();
	export let onSelect: ((path: string) => void) | undefined = undefined;
	export let onOpenCaptured: ((task: ExternalTask) => void) | undefined = undefined;
	export let onHoverPreview: ((path: string, event: MouseEvent) => void) | undefined = undefined;
	/**
	 * The built-in Forecast view (Taylor, 2026-12-09): what's scheduled from
	 * tomorrow on. The Today bucket becomes a pointer to the Today view, and
	 * Overdue, Later and No date fold into strips so they don't bury what's
	 * ahead. A custom agenda-rendered view keeps every bucket open.
	 */
	export let forecast = false;
	/** Switches the board to the Today view (Forecast's Today strip). */
	export let onOpenToday: (() => void) | undefined = undefined;
	/** Opens guided catch-up for these tasks (Forecast's Overdue strip). */
	export let onCatchUp: ((paths?: string[]) => void) | undefined = undefined;

	// Bucket keys/order/labels/colors live in query/agendaBuckets — the same source
	// the engine assigns buckets from — so the view can't drift from the engine.

	const FOLDED = new Set(['overdue', 'later', 'no-date']);
	const NOT_AHEAD = new Set(['today', 'overdue', 'no-date']);
	let opened = new Set<string>();

	function toggle(key: string): void {
		const next = new Set(opened);
		if (next.has(key)) next.delete(key);
		else next.add(key);
		opened = next;
	}

	$: totalCount = $groups.reduce((n, group) => n + group.tasks.length, 0);
	$: ahead = forecast
		// Scheduled from tomorrow on: everything but Today, Overdue and No date.
		? $groups.filter((group) => !NOT_AHEAD.has(group.key)).reduce((n, group) => n + group.tasks.length, 0)
		: totalCount;

	// Unrecognized keys (e.g. a new engine bucket) fall back to the raw key + a
	// neutral color rather than being dropped, so their tasks never vanish.
	function bucketLabel(key: string): string {
		return isAgendaBucketKey(key) ? AGENDA_BUCKET_LABELS[key] : key;
	}

	function bucketColor(key: string): string {
		return isAgendaBucketKey(key) ? AGENDA_BUCKET_COLORS[key] : 'var(--text-muted)';
	}

	function stripTitle(key: string, count: number): string {
		switch (key) {
			case 'overdue': return t('forecast.overdue', { count });
			case 'today': return t('forecast.today', { count });
			case 'later': return t('forecast.later', { count });
			default: return t('forecast.noDate', { count });
		}
	}

	function stripHint(key: string): string | null {
		switch (key) {
			case 'overdue': return t('forecast.overdueHint');
			case 'today': return t('forecast.todayHint');
			case 'no-date': return t('forecast.noDateHint');
			default: return null;
		}
	}
</script>

<div class="tt-agenda">
	{#if totalCount === 0 && !forecast}
		<div class="tt-empty">No upcoming tasks.</div>
	{:else}
		{#if forecast && ahead === 0}
			<div class="tt-empty">{t('forecast.empty')}</div>
		{/if}
		{#each $groups as group (group.key)}
			{#if forecast && (group.key === 'today' || FOLDED.has(group.key))}
				{@const isOpen = group.key !== 'today' && opened.has(group.key)}
				{@const hint = stripHint(group.key)}
				<section class="tt-group">
					<div class="tt-forecast-strip tt-forecast-strip-{group.key}">
						<div class="tt-forecast-strip-text">
							<span class="tt-forecast-strip-title">{stripTitle(group.key, group.tasks.length)}</span>
							{#if hint}<span class="tt-forecast-strip-hint">{hint}</span>{/if}
						</div>
						{#if group.key === 'today'}
							{#if onOpenToday}
								<button type="button" class="tt-btn tt-btn-sm" on:click={onOpenToday}>{t('forecast.openToday')}</button>
							{/if}
						{:else}
							{#if group.key === 'overdue' && onCatchUp}
								{@const paths = group.tasks.map((task) => task.path)}
								<button type="button" class="tt-btn tt-btn-primary tt-btn-sm" on:click={() => onCatchUp?.(paths)}>{t('forecast.triage')}</button>
							{/if}
							<button
								type="button"
								class="tt-btn tt-btn-sm"
								aria-expanded={isOpen}
								on:click={() => toggle(group.key)}
							>{isOpen ? t('forecast.hide') : t('forecast.show')}</button>
						{/if}
					</div>
					{#if isOpen}
						<ul class="tt-task-list">
							{#each group.tasks as task (task.path)}
								<TaskRow
									{onOpenCaptured}
									{onHoverPreview}
									{task}
									{schedule}
									impediment={impedimentBadges?.get(task.path)}
									active={$activeTaskPath === task.path}
									{palette}
									{onOpen}
									onContextMenu={onContextMenu}
									{selectable}
									selected={selectedPaths.has(task.path)}
									{onSelect}
								/>
							{/each}
						</ul>
					{/if}
				</section>
			{:else}
				<section class="tt-group">
					<h3 class="tt-group-heading">
						<span
							class="tt-group-label"
							style="color: {bucketColor(group.key)}"
						>{bucketLabel(group.key)}</span>
						<span class="tt-count">{group.tasks.length}</span>
					</h3>
					<ul class="tt-task-list">
						{#each group.tasks as task (task.path)}
							<TaskRow
								{onOpenCaptured}
								{onHoverPreview}
								{task}
								{schedule}
								impediment={impedimentBadges?.get(task.path)}
								active={$activeTaskPath === task.path}
								{palette}
								{onOpen}
								onContextMenu={onContextMenu}
								{selectable}
								selected={selectedPaths.has(task.path)}
								{onSelect}
							/>
						{/each}
					</ul>
				</section>
			{/if}
		{/each}
	{/if}
</div>

<style>
	.tt-agenda {
		overflow-y: auto;
		flex: 1;
		padding: 8px 4px;
		display: flex;
		flex-direction: column;
		gap: 16px;
		max-width: 660px;
	}

	/* .tt-empty, .tt-group-heading, .tt-count are plugin-global (styles.css). */
	/* The bucket label carries its own color, so the heading base stays muted. */

	/* .tt-task-list (incl. row separators) is plugin-global (styles.css). */

	.tt-forecast-strip {
		--tt-strip-color: var(--text-muted);
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: var(--tt-space-2, 8px);
		margin: 0 var(--tt-space-2, 8px);
		padding: var(--tt-space-2, 8px) var(--tt-space-3, 12px);
		border-radius: var(--radius-m, 8px);
		border: 1px dashed var(--background-modifier-border);
		background: var(--background-secondary);
	}

	.tt-forecast-strip-overdue {
		--tt-strip-color: var(--color-red);
		border-style: solid;
		border-color: color-mix(in srgb, var(--color-red) 45%, var(--background-modifier-border));
		background: color-mix(in srgb, var(--color-red) 10%, var(--background-primary));
	}

	.tt-forecast-strip-today {
		--tt-strip-color: var(--interactive-accent);
	}

	.tt-forecast-strip-text {
		flex: 1;
		min-width: 180px;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}

	.tt-forecast-strip-title {
		font-size: var(--font-ui-small);
		font-weight: 600;
		color: var(--tt-strip-color);
	}

	.tt-forecast-strip-hint {
		font-size: var(--font-ui-smaller);
		color: var(--text-muted);
	}

	.tt-forecast-strip + .tt-task-list {
		margin-top: var(--tt-space-2, 8px);
	}
</style>
