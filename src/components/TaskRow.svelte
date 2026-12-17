<script lang="ts">
	import { today } from '../utils/todayStore';
	import { t } from '../i18n';
	import type { Task } from '../types';
	import type { ExternalTask } from '../integration/types';
	import { priorityColor } from '../constants';
	import { getTaskDateBadge } from './taskDateMeta';
	import { formatHumanDate } from '../utils/dateUtils';
	import { canShowInlineReopen } from './taskRowActions';
	import { checkBackState, resolveAtRiskFinish, resolveInferredDueDate, type ResolvedTaskDate } from '../store/taskSchedule';
	import type { ImpedimentBadge } from '../query/taskImpediment';
	import type { BadgePalette } from '../utils/badgePalette';
	import { icon } from '../utils/icon';
	import { isArchivedTask } from '../store/archivedTask';

	export let task: Task;
	export let viewId = '';
	export let active = false;
	/** Resolved area/label/status colours. See utils/badgePalette. */
	export let palette: BadgePalette;
	export let onOpen: (path: string) => void;
	export let onContextMenu: ((task: Task, event: MouseEvent) => void) | undefined = undefined;
	export let onRestore: ((path: string) => Promise<void>) | undefined = undefined;
	/** Opens a captured (not-yet-promoted) task at its source line. */
	export let onOpenCaptured: ((task: ExternalTask) => void) | undefined = undefined;
	/** Obsidian's hover preview for the row's note. */
	export let onHoverPreview: ((path: string, event: MouseEvent) => void) | undefined = undefined;
	/** Hierarchical indent level — each level adds 20px left padding. */
	export let indent = 0;
	/** Show a collapse/expand chevron on this row. */
	export let expandable = false;
	/** Current expand state (only relevant when expandable = true). */
	export let expanded = true;
	/** Called when the chevron is clicked. */
	export let onExpand: (() => void) | undefined = undefined;
	/** When true, a selection checkbox is shown before the row content. */
	export let selectable = false;
	/** Whether this task is currently selected. */
	export let selected = false;
	/** Called when the checkbox state changes. */
	export let onSelect: ((path: string) => void) | undefined = undefined;
	/** Whether this row is keyboard-focused in board navigation. */
	export let keyboardFocused = false;
	/** Promote callback for captured/external tasks. */
	export let onPromote: ((task: ExternalTask) => void) | undefined = undefined;
	/** Shows a Start button (Today's Next up). */
	export let onStart: ((path: string) => void) | undefined = undefined;
	/** Resolved dependency-chain schedule, used for the projected-date badge. */
	export let schedule: Map<string, ResolvedTaskDate> | undefined = undefined;
	/** Derived upstream Blocked/Hold cascade (#8); absent when nothing impedes. */
	export let impediment: ImpedimentBadge | undefined = undefined;

	$: dateBadge = getTaskDateBadge(task, $today);
	$: checkBack = checkBackState(task, $today) ? task.check_back ?? null : null;
	// On parked work the check-back date replaces the tentative projection.
	$: inferredDue = schedule && !checkBack ? resolveInferredDueDate(task, schedule.get(task.path)) : null;
	$: tentative = schedule?.get(task.path)?.tentative ?? false;
	$: atRiskFinish = schedule ? resolveAtRiskFinish(task, schedule.get(task.path)) : null;

	function handleOpen(): void {
		if (isCapturedTask(task)) {
			onOpenCaptured?.(task);
			return;
		}
		onOpen(task.path);
	}

	function handleContextMenu(event: MouseEvent): void {
		if (!onContextMenu) return;
		event.preventDefault();
		onContextMenu(task, event);
	}

	function handleHoverPreview(event: MouseEvent): void {
		onHoverPreview?.(task.path, event);
	}

	async function handleRestore(event: MouseEvent): Promise<void> {
		event.preventDefault();
		event.stopPropagation();
		if (!onRestore) return;
		await onRestore(task.path);
	}

	$: showInlineReopen = canShowInlineReopen(viewId, task) && !!onRestore;

	function isCapturedTask(candidate: Task): candidate is ExternalTask {
		return (candidate as ExternalTask).external === true;
	}

	// Held as the narrowed value: a type guard doesn't carry across `$:` statements.
	$: captured = isCapturedTask(task) ? task : null;
	$: isCaptured = captured !== null;
	// Not in the store: no multi-select, and the board's keyboard actions skip it.
	$: isArchived = isArchivedTask(task);
	$: isFromPreviousDay = !!captured?.fromPreviousDay;

	function handlePromote(event: MouseEvent): void {
		event.preventDefault();
		event.stopPropagation();
		if (!captured || !onPromote) return;
		onPromote(captured);
	}
</script>

<li
	class="tt-task"
	class:is-active={active}
	class:is-keyboard-focused={keyboardFocused}
	data-task-path={task.path}
	style:padding-left={indent > 0 ? `${indent * 20}px` : undefined}
	style:--tt-area-color={palette.areaSpine(task.area)}
>
	{#if selectable}
		{#if !isCaptured && !isArchived}
		<input
			type="checkbox"
			class="tt-task-checkbox"
			checked={selected}
			aria-label="Select task"
			on:click|stopPropagation
			on:change|stopPropagation={() => onSelect?.(task.path)}
		/>
		{:else if isArchived}
			<span class="tt-task-checkbox-spacer" aria-hidden="true"></span>
		{/if}
	{/if}
	{#if expandable}
		<button
			type="button"
			class="tt-expand-btn"
			aria-label={expanded ? 'Collapse' : 'Expand'}
			on:click|stopPropagation={onExpand}
		><span class="tt-expand-icon" use:icon={expanded ? 'chevron-down' : 'chevron-right'}></span></button>
	{:else if indent > 0}
		<span class="tt-expand-spacer" aria-hidden="true"></span>
	{/if}
	<button
		type="button"
		class="tt-task-btn"
		class:is-active={active}
		data-task-path={isArchived ? undefined : task.path}
		on:click={handleOpen}
		on:mouseenter={handleHoverPreview}
		on:contextmenu={handleContextMenu}
	>
		<div class="tt-task-main">
			<span
				class="tt-priority-dot"
				class:is-none={task.priority === 'None'}
				style={`background:${priorityColor(task.priority)}`}
				title={`Priority: ${task.priority}`}
			></span>
			<span class="tt-task-name tt-title tt-truncate">{task.name}</span>
		</div>
		<div class="tt-task-meta">
			{#if isCaptured}
				<span class="tt-badge tt-badge-captured">captured</span>
			{/if}
			{#if isArchived}
				<span class="tt-badge" title={t('logbook.archivedTitle')}>{t('logbook.archived')}</span>
			{/if}
			{#if isFromPreviousDay}
				<span class="tt-badge tt-badge-previous-day">from yesterday</span>
			{/if}
			{#if !isCaptured && task.status}
				<!-- Status as a text pill, so it can't be mistaken for the priority dot
				(feedback 2026-12-08). User data: not run through t(). -->
				<span class="tt-badge tt-badge-status" style={palette.status(task.status).style}>{task.status}</span>
			{/if}
			{#if task.area}
				<span class="tt-badge tt-badge-cat">{task.area}</span>
			{/if}
			{#if impediment}
				<span
					class="tt-badge tt-badge-impediment"
					style={impediment.style}
					title={impediment.tooltip}
				>{impediment.label}</span>
			{/if}
			{#if dateBadge}
				<span
					class="tt-badge"
					class:tt-badge-overdue={dateBadge.isOverdue}
					class:tt-badge-completed={dateBadge.kind === 'completed'}
					title={dateBadge.title}
				>{dateBadge.label}</span>
			{:else if inferredDue}
				<span
					class="tt-badge tt-badge-inferred"
					class:tt-badge-tentative={tentative}
					title={tentative ? t('dates.tentativeTitle') : t('dates.projectedTitle')}
				>~{formatHumanDate(inferredDue, $today)}</span>
			{/if}
			{#if checkBack}
				<span class="tt-badge" title={t('dates.checkBackTitle')}>{t('dates.checkBack', { date: formatHumanDate(checkBack, $today) })}</span>
			{/if}
			{#if atRiskFinish}
				<span
					class="tt-badge tt-badge-at-risk"
					title={t('dates.atRiskTitle', { date: formatHumanDate(atRiskFinish, $today) })}
				>{t('dates.atRisk')}</span>
			{/if}
			{#each task.labels as label (label)}
				<span class="tt-badge tt-badge-type">{label}</span>
			{/each}
		</div>
	</button>
	{#if showInlineReopen && isArchived}
		<button type="button" class="tt-inline-reopen" on:click={handleRestore} aria-label={t('logbook.restoreLabel', { name: task.name })}>{t('logbook.restore')}</button>
	{:else if showInlineReopen}
		<button type="button" class="tt-inline-reopen" on:click={handleRestore} aria-label="Reopen task">Reopen</button>
	{/if}
	{#if onStart && !isCaptured}
		<button
			type="button"
			class="tt-btn tt-btn-sm tt-inline-start"
			aria-label={t('today.startLabel', { name: task.name })}
			on:click|stopPropagation={() => onStart?.(task.path)}
		>{t('today.start')}</button>
	{/if}
	{#if isCaptured}
		<button type="button" class="tt-inline-promote" on:click={handlePromote} aria-label="Promote task">Promote</button>
	{/if}
</li>

<style>
	/* Hover/active live on the row so the checkbox sits inside the highlight. */
	.tt-task {
		position: relative;
		display: flex;
		align-items: center;
		overflow: hidden;
		border-radius: var(--radius-m, 8px);
		min-height: 36px;
		/* Colour-spine model: identity colour is a left edge keyed to the task's
		area. Painted as an inset shadow (not a border) so row content stays
		aligned with the group headings above it. */
		box-shadow: inset 3px 0 0 var(--tt-area-color, transparent);
		transition: background 0.1s ease;
	}

	/* Active/keyboard-focused rows use the accent inset overlay (::before /
	outline) as their signal, so drop the area spine to avoid two left bars. */
	.tt-task.is-active {
		box-shadow: none;
	}

	.tt-task:hover {
		background: var(--background-modifier-hover);
	}

	/* Selected uses an accent tint (not the neutral hover grey) so it stays */
	/* distinguishable from a hovered-but-unselected row. The tint is painted */
	/* on an inset overlay, not the row, so the box hugs the content instead */
	/* of filling the full 36px row slab. */
	.tt-task.is-active,
	.tt-task.is-active:hover {
		background: transparent;
	}

	.tt-task.is-active::before {
		content: '';
		position: absolute;
		inset: 3px 2px;
		border-radius: var(--radius-s, 6px);
		background: color-mix(in srgb, var(--interactive-accent) 14%, var(--background-primary));
		box-shadow: inset 2px 0 0 var(--interactive-accent);
		pointer-events: none;
	}

	/* Selected + hovered = a distinct third state (stronger tint). */
	.tt-task.is-active:hover::before {
		background: color-mix(in srgb, var(--interactive-accent) 22%, var(--background-primary));
	}

	/* Positioned so the selection overlay (::before) can't paint over it. */
	.tt-task-checkbox {
		position: relative;
		flex-shrink: 0;
		width: 16px;
		height: 16px;
		margin-left: var(--tt-space-2, 8px);
		cursor: pointer;
		accent-color: var(--interactive-accent);
	}

	/* Keeps an archived row's name in line with the selectable ones. */
	.tt-task-checkbox-spacer {
		flex-shrink: 0;
		width: 16px;
		margin-left: var(--tt-space-2, 8px);
	}

	.tt-expand-btn {
		position: relative;
		flex-shrink: 0;
		width: 20px;
		min-height: 24px;
		background: none;
		border: none;
		padding: 0;
		cursor: pointer;
		color: var(--text-muted);
		line-height: 1;
		display: flex;
		align-items: center;
		justify-content: center;
		border-radius: var(--radius-s, 4px);
	}
	.tt-expand-btn:hover {
		color: var(--text-normal);
		background: var(--background-modifier-hover);
	}

	.tt-expand-icon {
		display: flex;
		align-items: center;
		justify-content: center;
	}

	.tt-expand-icon :global(svg) {
		width: 14px;
		height: 14px;
	}

	.tt-expand-spacer {
		flex-shrink: 0;
		width: 20px;
	}

	.tt-task-btn {
		flex: 1;
		min-width: 0;
		/* Obsidian's app.css gives buttons a fixed height; this button wraps */
		/* name + badge rows (two lines on mobile), so it must size to content. */
		height: auto;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--tt-space-2);
		padding: var(--tt-space-2) var(--tt-space-3);
		border: none;
		border-radius: 0;
		background: transparent;
		color: var(--text-normal);
		cursor: pointer;
		text-align: left;
		box-shadow: none;
		-webkit-touch-callout: none;
		-webkit-user-select: none;
		user-select: none;
		touch-action: pan-y;
		position: relative;
		z-index: 1;
	}

	.tt-inline-reopen {
		position: relative;
		align-self: center;
		margin-left: var(--tt-space-1);
		padding: 4px 8px;
		border: 1px solid var(--background-modifier-border);
		border-radius: var(--button-radius, var(--radius-m, 8px));
		background: transparent;
		color: var(--text-muted);
		font-size: 0.72rem;
		font-weight: 600;
		cursor: pointer;
		white-space: nowrap;
	}

	.tt-inline-reopen:hover {
		color: var(--text-normal);
		background: var(--interactive-hover, var(--background-modifier-hover));
	}

	.tt-inline-start {
		position: relative;
		flex-shrink: 0;
		margin: 0 var(--tt-space-2, 8px) 0 var(--tt-space-1, 4px);
	}

	@media (pointer: coarse) {
		.tt-task .tt-inline-reopen,
		.tt-task .tt-inline-start {
			min-width: 44px;
			min-height: 44px;
		}
	}

	.tt-inline-promote {
		position: relative;
		align-self: center;
		margin-left: var(--tt-space-1);
		padding: 4px 8px;
		border: 1px solid color-mix(in srgb, var(--color-cyan) 45%, var(--background-modifier-border));
		border-radius: var(--button-radius, var(--radius-m, 8px));
		background: color-mix(in srgb, var(--color-cyan) 12%, transparent);
		color: var(--color-cyan);
		font-size: 0.72rem;
		font-weight: 700;
		cursor: pointer;
		white-space: nowrap;
	}

	.tt-inline-promote:hover {
		background: color-mix(in srgb, var(--color-cyan) 22%, transparent);
	}

	.tt-task.is-keyboard-focused .tt-task-btn {
		outline: 2px solid var(--interactive-accent);
		outline-offset: -2px;
	}

	.tt-task-btn.is-active .tt-task-name {
		color: var(--interactive-accent);
		font-weight: 500;
	}

	.tt-task-btn.is-active .tt-priority-dot {
		outline: 2px solid var(--interactive-accent);
		outline-offset: 1px;
	}

	.tt-task-btn:focus-visible {
		outline: 2px solid var(--interactive-accent);
		outline-offset: -2px;
	}

	/* Overdue is signalled by the red-tinted date badge only (P2-8). The task
	name stays in normal text so a column of overdue rows doesn't shout —
	consistent with the colour-spine model (loud signals live on the badge,
	not the whole row). */

	.tt-task-main {
		display: flex;
		align-items: center;
		gap: var(--tt-space-2);
		min-width: 0;
	}

	.tt-priority-dot {
		width: 8px;
		height: 8px;
		border-radius: 50%;
		flex-shrink: 0;
	}

	/* No-priority rows show no dot; the hidden span keeps names aligned. */
	.tt-priority-dot.is-none {
		visibility: hidden;
	}

	/* Typography and truncation come from .tt-title / .tt-truncate. */
	.tt-task-name {
		flex: 1;
	}

	.tt-task-meta {
		display: flex;
		align-items: center;
		gap: var(--tt-space-1);
		flex-shrink: 0;
	}

	/* .tt-badge and its variants are plugin-global (styles.css). */

	@media (max-width: 768px) {
		.tt-task-btn {
			flex-direction: column;
			align-items: flex-start;
			gap: 4px;
		}

		/* Names wrap on mobile; pin the dot to the first line like kanban cards. */
		.tt-task-main {
			align-items: flex-start;
		}

		.tt-priority-dot {
			margin-top: 6px;
		}

		.tt-task-meta {
			padding-left: 16px; /* align under name, past the priority dot */
			flex-wrap: wrap;
		}

		/* Narrow viewports get two clamped lines instead of one ellipsised one.
		Compounded with .tt-truncate so this reliably outranks the global
		primitive rather than depending on Svelte's scoping to win. */
		.tt-task-name.tt-truncate {
			white-space: normal;
			overflow: visible;
			text-overflow: unset;
			-webkit-line-clamp: 2;
			display: -webkit-box;
			-webkit-box-orient: vertical;
		}
	}
</style>
