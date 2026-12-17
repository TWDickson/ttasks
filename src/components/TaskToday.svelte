<script lang="ts">
	import TaskRow from './TaskRow.svelte';
	import type { Readable, Writable } from 'svelte/store';
	import type { Task } from '../types';
	import type { ExternalTask } from '../integration/types';
	import type { TaskGroup } from '../query/types';
	import type { ResolvedTaskDate } from '../store/taskSchedule';
	import type { ImpedimentBadge, ImpedimentState } from '../query/taskImpediment';
	import type { BadgePalette } from '../utils/badgePalette';
	import { buildTodayPlan, type TodayFlagKind, type TodayProject } from '../query/todayPlan';
	import { today } from '../utils/todayStore';
	import { t } from '../i18n';

	/** The board's query result: every open task the toolbar filters let through. */
	export let groups: Readable<TaskGroup[]>;
	/** The whole store, so project counts and blockers ignore the filters. */
	export let allTasks: Task[];
	export let schedule: Map<string, ResolvedTaskDate>;
	export let impediments: Map<string, ImpedimentState>;
	export let impedimentBadges: Map<string, ImpedimentBadge> | undefined = undefined;
	/** `StatusPolicy.start`. */
	export let startStatus: string;
	/** How many days late a plan is before catch-up offers it. */
	export let slipThresholdDays: number;
	/** Resolved area/label/status colours. See utils/badgePalette. */
	export let palette: BadgePalette;
	export let activeTaskPath: Writable<string | null>;
	export let onOpen: (path: string) => void;
	export let onContextMenu: ((task: Task, event: MouseEvent) => void) | undefined = undefined;
	export let onOpenCaptured: ((task: ExternalTask) => void) | undefined = undefined;
	export let onHoverPreview: ((path: string, event: MouseEvent) => void) | undefined = undefined;
	export let selectable = false;
	export let selectedPaths: Set<string> = new Set();
	export let onSelect: ((path: string) => void) | undefined = undefined;
	/** Opens guided catch-up; `paths` narrows it to those tasks. Absent hides the entry points. */
	export let onCatchUp: ((paths?: string[]) => void) | undefined = undefined;

	/** Starts a Next up task. Absent hides the Start buttons. */
	export let onStart: ((path: string) => void) | undefined = undefined;

	// A started row leaves Next up and the rows below move into its place, so a
	// double-click would start the next task too. Ignore a second press that soon.
	const START_COOLDOWN_MS = 700;
	let lastStartAt = 0;
	function start(path: string): void {
		const now = Date.now();
		if (now - lastStartAt < START_COOLDOWN_MS) return;
		lastStartAt = now;
		onStart?.(path);
	}

	/** How many overdue rows show before "Show all". */
	const OVERDUE_CAP = 3;

	$: visible = $groups.flatMap((group) => group.tasks);
	$: plan = buildTodayPlan({
		tasks: visible,
		allTasks,
		schedule,
		impediments,
		startStatus,
		today: $today,
		slipThresholdDays,
	});

	let showAllOverdue = false;
	$: shownOverdue = showAllOverdue ? plan.overdue : plan.overdue.slice(0, OVERDUE_CAP);
	$: dueCount = plan.overdue.length + plan.dueToday.length;
	$: isEmpty = plan.projects.length === 0 && plan.inProgress.length === 0
		&& dueCount === 0 && plan.checkBack.length === 0 && plan.nextUp.length === 0;

	// The project-card count the user tapped. Kept by path + kind, not by object,
	// so it survives the plan being rebuilt on every store change.
	let focus: { path: string; kind: TodayFlagKind } | null = null;
	$: focusedProject = focus ? plan.projects.find((card) => card.project.path === focus?.path) ?? null : null;
	$: focusedFlag = focusedProject?.flags.find((flag) => flag.kind === focus?.kind) ?? null;
	// A count that drops to zero has no flag left to find, so its panel simply
	// stops rendering (the template checks `focusedFlag`).

	function toggleFocus(card: TodayProject, kind: TodayFlagKind): void {
		focus = focus?.path === card.project.path && focus.kind === kind ? null : { path: card.project.path, kind };
	}

	function openFocusedProject(): void {
		if (focusedProject) onOpen(focusedProject.project.path);
	}

	function flagLabel(kind: TodayFlagKind, count: number): string {
		return t(`today.project.flag.${kind}`, { count });
	}

	function percent(card: TodayProject): number {
		return card.total === 0 ? 0 : Math.round((card.done / card.total) * 100);
	}
</script>

<div class="tt-today">
	{#if isEmpty}
		<div class="tt-empty">
			<p>{t('today.empty')}</p>
			<p class="tt-empty-hint">{t('today.emptyHint')}</p>
		</div>
	{:else}
		<div class="tt-today-summary">
			<span class="tt-today-summary-text">{t('today.summary', {
				inProgress: plan.inProgress.length,
				due: plan.dueToday.length,
				overdue: plan.overdueCount,
			})}</span>
			{#if onCatchUp && plan.slippedCount > 0}
				<button type="button" class="tt-btn tt-btn-primary tt-btn-sm" on:click={() => onCatchUp?.()}>
					{t('today.catchUp', { count: plan.slippedCount })}
				</button>
			{/if}
		</div>

		{#if plan.projects.length > 0}
			<section class="tt-group">
				<h3 class="tt-group-heading">
					{t('today.section.projects')}
					<span class="tt-count">{plan.projects.length}</span>
				</h3>
				<div class="tt-today-projects">
					{#each plan.projects as card (card.project.path)}
						<article class="tt-today-project" style:--tt-area-color={palette.areaSpine(card.project.area)}>
							<button
								type="button"
								class="tt-today-project-name"
								on:click={() => onOpen(card.project.path)}
								on:contextmenu={(event) => { if (onContextMenu) { event.preventDefault(); onContextMenu(card.project, event); } }}
							>
								{#if card.project.area}
									<span class="tt-today-project-area">{card.project.area}</span>
								{/if}
								<span class="tt-title tt-title-strong">{card.project.name}</span>
							</button>
							<div class="tt-today-progress">
								<div class="tt-today-progress-text">
									<span>{t('today.project.progress', { done: card.done, total: card.total })}</span>
									<span>{percent(card)}%</span>
								</div>
								<div class="tt-today-progress-track">
									<div class="tt-today-progress-fill" style:width="{percent(card)}%"></div>
								</div>
							</div>
							{#if card.flags.length > 0}
								<div class="tt-today-flags">
									{#each card.flags as flag (flag.kind)}
										<button
											type="button"
											class="tt-today-flag tt-today-flag-{flag.kind}"
											class:is-on={focus?.path === card.project.path && focus.kind === flag.kind}
											aria-pressed={focus?.path === card.project.path && focus.kind === flag.kind}
											on:click={() => toggleFocus(card, flag.kind)}
										>{flagLabel(flag.kind, flag.tasks.length)}</button>
									{/each}
								</div>
							{/if}
							<div class="tt-today-project-next">
								<span class="tt-label">{t('today.project.next')}</span>
								{#if card.next}
									{@const next = card.next}
									<button type="button" class="tt-today-next-link tt-title tt-truncate" on:click={() => onOpen(next.path)}>{next.name}</button>
								{:else}
									<span class="tt-today-muted">{t('today.project.noneReady')}</span>
								{/if}
							</div>
						</article>
					{/each}
				</div>

				{#if focusedProject && focusedFlag && focus}
					<div class="tt-today-focus" style:--tt-area-color={palette.areaSpine(focusedProject.project.area)}>
						<div class="tt-today-focus-head">
							<span class="tt-title tt-title-strong">{t('today.project.focusTitle', {
								project: focusedProject.project.name,
								flag: flagLabel(focusedFlag.kind, focusedFlag.tasks.length),
							})}</span>
							{#if onCatchUp && focusedFlag.kind === 'overdue'}
								{@const paths = focusedFlag.tasks.map((task) => task.path)}
								<button type="button" class="tt-btn tt-btn-sm" on:click={() => onCatchUp?.(paths)}>{t('today.project.catchUp')}</button>
							{/if}
							<button type="button" class="tt-btn tt-btn-sm" on:click={openFocusedProject}>{t('today.project.open')}</button>
							<button type="button" class="tt-btn tt-btn-sm" on:click={() => { focus = null; }}>{t('today.project.close')}</button>
						</div>
						<ul class="tt-task-list">
							{#each focusedFlag.tasks as task (task.path)}
								<TaskRow {task} {schedule} {palette} {onOpen} {onContextMenu} {onHoverPreview} {onOpenCaptured}
									impediment={impedimentBadges?.get(task.path)}
									active={$activeTaskPath === task.path} />
							{/each}
						</ul>
					</div>
				{/if}
			</section>
		{/if}

		{#if plan.inProgress.length > 0}
			<section class="tt-group">
				<h3 class="tt-group-heading">{t('today.section.inProgress')}<span class="tt-count">{plan.inProgress.length}</span></h3>
				<ul class="tt-task-list">
					{#each plan.inProgress as task (task.path)}
						<TaskRow {task} {schedule} {palette} {onOpen} {onContextMenu} {onHoverPreview} {onOpenCaptured}
							impediment={impedimentBadges?.get(task.path)}
							active={$activeTaskPath === task.path}
							{selectable} selected={selectedPaths.has(task.path)} {onSelect} />
					{/each}
				</ul>
			</section>
		{/if}

		{#if dueCount > 0}
			<section class="tt-group">
				<h3 class="tt-group-heading">{t('today.section.due')}<span class="tt-count">{dueCount}</span></h3>
				{#if plan.overdue.length > 0}
					<div class="tt-today-subheading tt-today-subheading-overdue">{t('today.section.overdue')} · {plan.overdue.length}</div>
					<ul class="tt-task-list">
						{#each shownOverdue as task (task.path)}
							<TaskRow {task} {schedule} {palette} {onOpen} {onContextMenu} {onHoverPreview} {onOpenCaptured}
								impediment={impedimentBadges?.get(task.path)}
								active={$activeTaskPath === task.path}
								{selectable} selected={selectedPaths.has(task.path)} {onSelect} />
						{/each}
					</ul>
					{#if plan.overdue.length > OVERDUE_CAP}
						<button type="button" class="tt-today-more" on:click={() => { showAllOverdue = !showAllOverdue; }}>
							{showAllOverdue ? t('today.showFewerOverdue') : t('today.showAllOverdue', { count: plan.overdue.length })}
						</button>
					{/if}
				{/if}
				{#if plan.dueToday.length > 0}
					<div class="tt-today-subheading">{t('today.section.dueToday')} · {plan.dueToday.length}</div>
					<ul class="tt-task-list">
						{#each plan.dueToday as task (task.path)}
							<TaskRow {task} {schedule} {palette} {onOpen} {onContextMenu} {onHoverPreview} {onOpenCaptured}
								impediment={impedimentBadges?.get(task.path)}
								active={$activeTaskPath === task.path}
								{selectable} selected={selectedPaths.has(task.path)} {onSelect} />
						{/each}
					</ul>
				{/if}
			</section>
		{/if}

		{#if plan.checkBack.length > 0}
			<section class="tt-group">
				<h3 class="tt-group-heading" title={t('today.checkBackHint')}>{t('today.section.checkBack')}<span class="tt-count">{plan.checkBack.length}</span></h3>
				<ul class="tt-task-list">
					{#each plan.checkBack as task (task.path)}
						<TaskRow {task} {schedule} {palette} {onOpen} {onContextMenu} {onHoverPreview} {onOpenCaptured}
							impediment={impedimentBadges?.get(task.path)}
							active={$activeTaskPath === task.path}
							{selectable} selected={selectedPaths.has(task.path)} {onSelect} />
					{/each}
				</ul>
			</section>
		{/if}

		{#if plan.nextUp.length > 0}
			<section class="tt-group">
				<h3 class="tt-group-heading" title={t('today.nextUpHint')}>
					{t('today.section.nextUp')}
					<span class="tt-count">{t('today.nextUpCount', { shown: plan.nextUp.length, ready: plan.readyCount })}</span>
				</h3>
				<ul class="tt-task-list">
					{#each plan.nextUp as task (task.path)}
						<TaskRow onStart={onStart ? start : undefined} {task} {schedule} {palette} {onOpen} {onContextMenu} {onHoverPreview} {onOpenCaptured}
							impediment={impedimentBadges?.get(task.path)}
							active={$activeTaskPath === task.path}
							{selectable} selected={selectedPaths.has(task.path)} {onSelect} />
					{/each}
				</ul>
			</section>
		{/if}
	{/if}
</div>

<style>
	.tt-today {
		/* The bottom space lets the last row's Start button scroll clear of the
		create-task FAB. */
		padding: var(--size-4-2, 8px) var(--size-4-1, 4px) calc(88px + env(safe-area-inset-bottom, 0px));
		display: flex;
		flex-direction: column;
		gap: var(--size-4-4, 16px);
		max-width: 760px;
		overflow-y: auto;
		flex: 1;
	}

	.tt-today-summary {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: var(--tt-space-2, 8px);
		padding: 0 var(--tt-space-3, 12px);
	}

	.tt-today-summary-text {
		font-size: var(--font-ui-small);
		color: var(--text-muted);
	}

	.tt-today-projects {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
		gap: var(--tt-space-3, 12px);
		padding: 0 var(--tt-space-2, 8px);
	}

	/* Projects are cards, not rows, so they never read as tasks (Taylor, 2026-12-09). */
	/* The one place a surface is tinted by area; an area-less project falls back to the border colour. */
	.tt-today-project {
		--tt-project-color: var(--tt-area-color, var(--background-modifier-border));
		display: flex;
		flex-direction: column;
		gap: var(--tt-space-2, 8px);
		min-width: 0;
		padding: var(--tt-space-3, 12px);
		border-radius: var(--radius-m, 8px);
		background: color-mix(in srgb, var(--tt-project-color) 14%, var(--background-primary));
		border: 1px solid color-mix(in srgb, var(--tt-project-color) 45%, var(--background-modifier-border));
	}

	.tt-today .tt-today-project-name {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 2px;
		height: auto;
		padding: 0;
		background: none;
		border: none;
		box-shadow: none;
		text-align: left;
		cursor: pointer;
		color: var(--text-normal);
		font-size: var(--font-ui-medium);
		white-space: normal;
	}

	.tt-today-project-area {
		font-size: var(--tt-font-label, 0.72rem);
		font-weight: 700;
		letter-spacing: 0.05em;
		text-transform: uppercase;
		color: var(--tt-area-color, var(--text-muted));
	}

	.tt-today-progress {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}

	.tt-today-progress-text {
		display: flex;
		justify-content: space-between;
		font-size: var(--font-ui-smaller);
		color: var(--text-muted);
	}

	.tt-today-progress-track {
		height: 5px;
		border-radius: 3px;
		background: var(--background-modifier-border);
		overflow: hidden;
	}

	.tt-today-progress-fill {
		height: 100%;
		border-radius: 3px;
		background: var(--tt-area-color, var(--interactive-accent));
	}

	.tt-today-flags {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}

	.tt-today .tt-today-flag {
		--tt-flag-color: var(--text-muted);
		height: auto;
		min-height: 24px;
		padding: 2px 9px;
		border-radius: 999px;
		font-size: var(--font-ui-smaller);
		font-weight: 600;
		color: var(--tt-flag-color);
		background: color-mix(in srgb, var(--tt-flag-color) 12%, var(--background-primary));
		border: 1px solid color-mix(in srgb, var(--tt-flag-color) 45%, var(--background-modifier-border));
		box-shadow: none;
		cursor: pointer;
	}

	.tt-today .tt-today-flag.is-on {
		background: color-mix(in srgb, var(--tt-flag-color) 30%, var(--background-primary));
		border-color: var(--tt-flag-color);
	}

	.tt-today .tt-today-flag-overdue { --tt-flag-color: var(--color-red); }
	.tt-today .tt-today-flag-blocked { --tt-flag-color: var(--color-red); }
	.tt-today .tt-today-flag-at-risk { --tt-flag-color: var(--color-orange); }
	.tt-today .tt-today-flag-held { --tt-flag-color: var(--color-yellow); }
	.tt-today .tt-today-flag-in-progress { --tt-flag-color: var(--color-blue); }

	.tt-today-project-next {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
		padding-top: var(--tt-space-2, 8px);
		border-top: 1px solid color-mix(in srgb, var(--tt-project-color) 35%, var(--background-modifier-border));
	}

	.tt-today .tt-today-next-link {
		display: block;
		height: auto;
		padding: 0;
		background: none;
		border: none;
		box-shadow: none;
		text-align: left;
		cursor: pointer;
		color: var(--text-normal);
		font-size: var(--font-ui-small);
	}

	.tt-today-muted {
		font-size: var(--font-ui-small);
		color: var(--text-faint);
	}

	.tt-today-focus {
		margin: var(--tt-space-3, 12px) var(--tt-space-2, 8px) 0;
		padding: var(--tt-space-2, 8px);
		border-radius: var(--radius-m, 8px);
		border: 1px solid color-mix(in srgb, var(--tt-area-color, var(--background-modifier-border)) 45%, var(--background-modifier-border));
		background: var(--background-secondary);
	}

	.tt-today-focus-head {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: var(--tt-space-2, 8px);
		padding: 0 var(--tt-space-1, 4px) var(--tt-space-2, 8px);
	}

	.tt-today-focus-head > :first-child {
		flex: 1;
		min-width: 0;
	}

	.tt-today-subheading {
		font-size: var(--font-ui-smaller);
		font-weight: 600;
		color: var(--text-muted);
		padding: var(--tt-space-1, 4px) var(--tt-space-3, 12px);
	}

	.tt-today-subheading-overdue {
		color: var(--color-red);
	}

	.tt-today .tt-today-more {
		align-self: flex-start;
		height: auto;
		margin: var(--tt-space-1, 4px) var(--tt-space-3, 12px) 0;
		padding: 2px 0;
		background: none;
		border: none;
		box-shadow: none;
		color: var(--text-accent);
		font-size: var(--font-ui-smaller);
		cursor: pointer;
	}

	@media (max-width: 480px) {
		.tt-today-projects {
			grid-template-columns: 1fr;
		}
	}
</style>
