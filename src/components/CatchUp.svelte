<script lang="ts">
	import { get } from 'svelte/store';
	import type { CatchUpHost } from './hosts';
	import {
		applyCatchUpDecisions,
		buildCatchUpQueue,
		catchUpDateChoices,
		countWrites,
		type CatchUpDecision,
		type CatchUpItem,
		type StagedDecision,
	} from '../query/catchUpPlan';
	import { daysBetweenLocal, formatHumanDate } from '../utils/dateUtils';
	import { today } from '../utils/todayStore';
	import { t } from '../i18n';

	export let host: CatchUpHost;
	/** Narrow the walk to these tasks. */
	export let paths: string[] | undefined = undefined;
	/** Closes the surrounding modal. */
	export let onClose: () => void;

	// A snapshot: the queue doesn't reshuffle under you while you work through
	// it, even though nothing is written until Apply.
	const todayIso = get(today);
	const items: CatchUpItem[] = buildCatchUpQueue({
		allTasks: get(host.taskStore.tasks),
		schedule: host.taskSchedule(),
		startStatus: host.statusPolicy.start,
		today: todayIso,
		staleThresholdDays: host.settings.reminders.staleThresholdDays,
		paths,
	});
	const dates = catchUpDateChoices(todayIso);
	const policy = host.statusPolicy;

	let staged: StagedDecision[] = [];
	let picked = '';
	let applying = false;

	$: index = staged.length;
	$: current = items[index] ?? null;
	$: finished = index >= items.length;
	$: writes = countWrites(staged);
	$: percent = items.length === 0 ? 100 : Math.round((index / items.length) * 100);
	$: projectItems = current ? items.filter((item) => item.project?.path === current?.project?.path) : [];
	$: projectPosition = current ? projectItems.indexOf(current) + 1 : 0;
	// Park-it statuses the vault actually has. Future and Hold get their own
	// buttons; everything else (Cancelled, …) goes in the menu.
	$: parkStatuses = [policy.future, policy.hold].filter((status): status is string => !!status && status !== current?.task.status);
	$: otherStatuses = policy.all.filter((status) =>
		status !== policy.completion && status !== current?.task.status && !parkStatuses.includes(status));

	function decide(decision: CatchUpDecision): void {
		if (!current) return;
		staged = [...staged, { path: current.task.path, decision }];
		picked = '';
	}

	function undo(): void {
		staged = staged.slice(0, -1);
	}

	function onOtherStatus(event: Event): void {
		const select = event.currentTarget as HTMLSelectElement;
		if (select.value) decide({ kind: 'status', status: select.value });
		select.value = '';
	}

	function lateLabel(due: string): string {
		const days = daysBetweenLocal(due, todayIso);
		return days === 1 ? t('catchUp.reason.lateOne') : t('catchUp.reason.late', { days });
	}

	function decisionLabel(decision: CatchUpDecision): string {
		switch (decision.kind) {
			case 'done': return t('catchUp.decision.done');
			case 'due': return t('catchUp.decision.due', { date: formatHumanDate(decision.date, todayIso) });
			case 'clear-date': return t('catchUp.decision.clear');
			case 'status': return decision.status; // user data: shown as configured
			case 'skip': return t('catchUp.decision.skip');
		}
	}

	function nameOf(path: string): string {
		return items.find((item) => item.task.path === path)?.task.name ?? path;
	}

	async function apply(): Promise<void> {
		if (applying) return;
		applying = true;
		const result = await applyCatchUpDecisions(staged, {
			getTask: (path) => host.taskStore.getByPath(path),
			complete: (task) => host.taskStore.completeAndRecur(task),
			update: (path, updates) => host.taskStore.update(path, updates),
			setStatus: (task, status) => host.taskStore.setStatus(task, status),
		});
		applying = false;
		if (result.applied > 0) host.notify(t('catchUp.notice.applied', { count: result.applied }));
		if (result.failed > 0) host.notify(t('catchUp.notice.failed', { count: result.failed }));
		onClose();
	}
</script>

<div class="tt-catchup">
	<header class="tt-catchup-head">
		<div class="tt-catchup-title-row">
			<h2 class="tt-catchup-title">{t('catchUp.title')}</h2>
			{#if items.length > 0}
				<span class="tt-catchup-progress-text">{finished
					? t('catchUp.reviewed', { total: items.length })
					: t('catchUp.progress', { current: index + 1, total: items.length })}</span>
			{/if}
		</div>
		<div class="tt-catchup-track"><div class="tt-catchup-fill" style:width="{percent}%"></div></div>
		<p class="tt-catchup-hint">{t('catchUp.hint')}</p>
	</header>

	{#if items.length === 0}
		<div class="tt-empty">{t('catchUp.empty')}</div>
	{:else if current}
		<section class="tt-catchup-card">
			<div class="tt-label">{t('catchUp.position', {
				project: current.project?.name ?? t('catchUp.noProject'),
				current: projectPosition,
				total: projectItems.length,
			})}</div>
			<div class="tt-title tt-title-strong tt-catchup-name">{current.task.name}</div>
			{#if current.reasons.includes('slipped') && current.due}
				<div class="tt-catchup-late">{current.projected
					? t('catchUp.reason.projected', { date: formatHumanDate(current.due, todayIso) })
					: t('catchUp.reason.due', { date: formatHumanDate(current.due, todayIso) })} · {lateLabel(current.due)}</div>
			{/if}
			{#if current.reasons.includes('stale') && current.staleDays !== null}
				<div class="tt-catchup-note">{t('catchUp.reason.stale', { days: current.staleDays })}</div>
			{/if}
			{#if current.reasons.includes('finished')}
				<div class="tt-catchup-note">{t('catchUp.reason.finished')}</div>
			{/if}
			{#if current.waitingCount > 0}
				<div class="tt-catchup-note">{current.waitingCount === 1
					? t('catchUp.reason.waitingOne')
					: t('catchUp.reason.waiting', { count: current.waitingCount })}</div>
			{/if}
		</section>

		<div class="tt-field-group">
			<span class="tt-label">{t('catchUp.alreadyDone')}</span>
			<button type="button" class="tt-btn tt-btn-primary tt-catchup-done" on:click={() => decide({ kind: 'done' })}>{t('catchUp.markDone')}</button>
		</div>

		<div class="tt-field-group">
			<span class="tt-label">{t('catchUp.newDate')}</span>
			<div class="tt-catchup-grid">
				<button type="button" class="tt-btn" on:click={() => decide({ kind: 'due', date: dates.tomorrow })}>{t('catchUp.tomorrow')}</button>
				<button type="button" class="tt-btn" on:click={() => decide({ kind: 'due', date: dates.nextMonday })}>{t('catchUp.nextMonday')}</button>
				<button type="button" class="tt-btn" on:click={() => decide({ kind: 'due', date: dates.inTwoWeeks })}>{t('catchUp.inTwoWeeks')}</button>
			</div>
			<div class="tt-catchup-pick">
				<input type="date" class="tt-catchup-date" bind:value={picked} min={dates.tomorrow} aria-label={t('catchUp.pickDate')} />
				<button type="button" class="tt-btn" disabled={!picked} on:click={() => decide({ kind: 'due', date: picked })}>{t('catchUp.setDate')}</button>
			</div>
		</div>

		<div class="tt-field-group">
			<span class="tt-label">{t('catchUp.park')}</span>
			<div class="tt-catchup-grid">
				{#if current.task.due_date}
					<button type="button" class="tt-btn" on:click={() => decide({ kind: 'clear-date' })}>{t('catchUp.clearDate')}</button>
				{/if}
				{#each parkStatuses as status (status)}
					<button type="button" class="tt-btn" on:click={() => decide({ kind: 'status', status })}>{status}</button>
				{/each}
				{#if otherStatuses.length > 0}
					<select class="dropdown tt-catchup-status" aria-label={t('catchUp.otherStatus')} on:change={onOtherStatus}>
						<option value="">{t('catchUp.otherStatus')}</option>
						{#each otherStatuses as status (status)}
							<option value={status}>{status}</option>
						{/each}
					</select>
				{/if}
			</div>
		</div>
	{:else}
		<section class="tt-catchup-card tt-catchup-finished">
			<div class="tt-title tt-title-strong">{t('catchUp.finished')}</div>
			<div class="tt-catchup-note">{t('catchUp.finishedHint')}</div>
		</section>
	{/if}

	<div class="tt-catchup-actions">
		{#if current}
			<button type="button" class="tt-btn" on:click={() => decide({ kind: 'skip' })}>{t('catchUp.skip')}</button>
		{/if}
		<button type="button" class="tt-btn" disabled={staged.length === 0} on:click={undo}>{t('catchUp.undo')}</button>
		<span class="tt-catchup-spacer"></span>
		<button type="button" class="tt-btn" on:click={onClose}>{t('catchUp.discard')}</button>
		<button type="button" class="tt-btn tt-btn-primary" disabled={writes === 0 || applying} on:click={apply}>
			{writes === 1 ? t('catchUp.applyOne') : t('catchUp.apply', { count: writes })}
		</button>
	</div>

	{#if items.length > 0}
		<div class="tt-catchup-log">
			<span class="tt-label">{t('catchUp.log')}</span>
			{#if staged.length === 0}
				<span class="tt-catchup-note">{t('catchUp.logEmpty')}</span>
			{:else}
				<ul>
					{#each [...staged].reverse() as entry, i (staged.length - i)}
						<li><span class="tt-truncate">{nameOf(entry.path)}</span><span class="tt-catchup-log-decision">{decisionLabel(entry.decision)}</span></li>
					{/each}
				</ul>
			{/if}
		</div>
	{/if}
</div>

<style>
	.tt-catchup {
		display: flex;
		flex-direction: column;
		gap: var(--tt-space-4, 16px);
	}

	.tt-catchup-head {
		display: flex;
		flex-direction: column;
		gap: var(--tt-space-2, 8px);
	}

	.tt-catchup-title-row {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--tt-space-3, 12px);
	}

	.tt-catchup-title {
		margin: 0;
		font-size: var(--font-ui-large);
	}

	.tt-catchup-progress-text,
	.tt-catchup-hint,
	.tt-catchup-note {
		font-size: var(--font-ui-smaller);
		color: var(--text-muted);
	}

	.tt-catchup-hint {
		margin: 0;
	}

	.tt-catchup-track {
		height: 6px;
		border-radius: 3px;
		background: var(--background-modifier-border);
		overflow: hidden;
	}

	.tt-catchup-fill {
		height: 100%;
		background: var(--interactive-accent);
		transition: width 0.2s ease;
	}

	.tt-catchup-card {
		display: flex;
		flex-direction: column;
		gap: var(--tt-space-2, 8px);
		padding: var(--tt-space-3, 12px) var(--tt-space-4, 16px);
		border-radius: var(--radius-m, 8px);
		background: var(--background-secondary);
		border: 1px solid var(--background-modifier-border);
	}

	.tt-catchup-name {
		font-size: var(--font-ui-medium);
		line-height: 1.3;
	}

	.tt-catchup-late {
		font-size: var(--font-ui-small);
		color: var(--color-red);
	}

	.tt-catchup-finished {
		border-color: color-mix(in srgb, var(--color-green) 45%, var(--background-modifier-border));
		background: color-mix(in srgb, var(--color-green) 10%, var(--background-primary));
	}

	.tt-catchup .tt-catchup-done {
		width: 100%;
		min-height: 40px;
	}

	.tt-catchup-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(120px, 1fr));
		gap: var(--tt-space-2, 8px);
	}

	.tt-catchup-grid :global(.tt-btn),
	.tt-catchup .tt-catchup-status {
		min-height: 40px;
		height: auto;
	}

	.tt-catchup-pick {
		display: flex;
		gap: var(--tt-space-2, 8px);
		margin-top: var(--tt-space-2, 8px);
	}

	.tt-catchup .tt-catchup-date {
		flex: 1;
		min-height: 36px;
		background: var(--background-modifier-form-field);
		border-radius: var(--tt-control-radius);
	}

	.tt-catchup-actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--tt-space-2, 8px);
		padding-top: var(--tt-space-3, 12px);
		border-top: 1px solid var(--background-modifier-border);
	}

	.tt-catchup-spacer {
		flex: 1;
	}

	.tt-catchup-log {
		display: flex;
		flex-direction: column;
		gap: var(--tt-space-1, 4px);
	}

	.tt-catchup-log ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}

	.tt-catchup-log li {
		display: flex;
		justify-content: space-between;
		gap: var(--tt-space-3, 12px);
		padding: var(--tt-space-1, 4px) 0;
		border-bottom: 1px solid var(--background-modifier-border);
		font-size: var(--font-ui-small);
	}

	.tt-catchup-log-decision {
		flex: none;
		color: var(--text-accent);
	}
</style>
