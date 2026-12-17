<script lang="ts">
	import { get } from 'svelte/store';
	import type { CatchUpHost } from './hosts';
	import type { Task } from '../types';
	import {
		applyCatchUpDecisions,
		buildCatchUpQueue,
		catchUpDateChoices,
		chainConflicts,
		countWrites,
		dateField,
		decisionChanges,
		previewDecisions,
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
	const allTasks = get(host.taskStore.tasks);
	const schedule = host.taskSchedule();
	const items: CatchUpItem[] = buildCatchUpQueue({
		allTasks,
		schedule,
		startStatus: host.statusPolicy.start,
		today: todayIso,
		staleThresholdDays: host.settings.reminders.staleThresholdDays,
		paths,
	});
	const dates = catchUpDateChoices(todayIso);
	const policy = host.statusPolicy;

	/** One entry per press, so Undo takes back a whole batch at once. */
	let steps: StagedDecision[][] = [];
	let several = false;
	let ticked = new Set<string>();
	/** How many ticked tasks the last decision left alone. */
	let unchanged = 0;
	let picked = '';
	let applying = false;

	$: staged = steps.flat();
	$: decided = new Set(staged.map((entry) => entry.path));
	$: remaining = items.filter((item) => !decided.has(item.task.path));
	$: current = remaining[0] ?? null;
	$: targets = several ? remaining.filter((item) => ticked.has(item.task.path)) : remaining.slice(0, 1);
	$: writes = countWrites(staged);
	$: percent = items.length === 0 ? 100 : Math.round((staged.length / items.length) * 100);
	$: projectItems = current ? items.filter((item) => item.project?.path === current?.project?.path) : [];
	$: projectPosition = current ? projectItems.indexOf(current) + 1 : 0;
	$: runs = groupByProject(remaining);

	// What the buttons offer: whatever would change at least one of the tasks
	// they'd act on. With nothing ticked yet, whatever could apply to the list.
	$: offeredFor = targets.length > 0 ? targets : remaining;
	$: canClearDate = offeredFor.some((item) => decisionChanges(item.task, { kind: 'clear-date' }));
	$: offeredStatuses = policy.all.filter((status) => status !== policy.completion
		&& offeredFor.some((item) => decisionChanges(item.task, { kind: 'status', status })));
	// Park-it statuses the vault actually has. Future and Hold get their own
	// buttons; everything else (Cancelled, …) goes in the menu.
	$: parkStatuses = [policy.future, policy.hold].filter((status): status is string => !!status && offeredStatuses.includes(status));
	$: otherStatuses = offeredStatuses.filter((status) => !parkStatuses.includes(status));

	$: conflicts = staged.length === 0 ? [] : chainConflicts({
		allTasks,
		staged,
		undecided: new Set(remaining.map((item) => item.task.path)),
		before: schedule,
		after: host.taskSchedule(previewDecisions(allTasks, staged, todayIso, policy)),
	});

	interface ProjectRun {
		key: string;
		name: string;
		items: CatchUpItem[];
	}

	/** The queue is already ordered project by project, so this only splits it. */
	function groupByProject(queue: CatchUpItem[]): ProjectRun[] {
		const result: ProjectRun[] = [];
		for (const item of queue) {
			const key = item.project?.path ?? '';
			const last = result[result.length - 1];
			if (last && last.key === key) last.items.push(item);
			else result.push({ key, name: item.project?.name ?? t('catchUp.noProject'), items: [item] });
		}
		return result;
	}

	function setSeveral(next: boolean): void {
		several = next;
		ticked = new Set();
		unchanged = 0;
	}

	function toggle(paths: string[], on: boolean): void {
		const next = new Set(ticked);
		for (const path of paths) {
			if (on) next.add(path);
			else next.delete(path);
		}
		ticked = next;
		unchanged = 0;
	}

	function decide(decision: CatchUpDecision): void {
		// In a batch, a task the decision can't change stays in the list rather
		// than being counted as dealt with.
		const changing = targets.filter((item) => decisionChanges(item.task, decision));
		if (changing.length === 0) return;
		unchanged = targets.length - changing.length;
		steps = [...steps, changing.map((item) => ({ path: item.task.path, decision }))];
		ticked = new Set();
		picked = '';
	}

	function undo(): void {
		steps = steps.slice(0, -1);
		unchanged = 0;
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

	/** The one reason a list row has room for. */
	function rowReason(item: CatchUpItem): string {
		if (item.reasons.includes('slipped') && item.due) return lateLabel(item.due);
		if (item.reasons.includes('finished')) return t('catchUp.row.finished');
		return t('catchUp.row.stale', { days: item.staleDays ?? 0 });
	}

	/** "Due", "Not before", or "New date" when a batch writes some of each. */
	function dateLabel(step: StagedDecision[], date: string): string {
		const fields = new Set(step.flatMap((entry) => {
			const item = items.find((candidate) => candidate.task.path === entry.path);
			return item ? [dateField(item.task, policy)] : [];
		}));
		const params = { date: formatHumanDate(date, todayIso) };
		if (fields.size > 1) return t('catchUp.decision.date', params);
		return fields.has('start_date') ? t('catchUp.decision.start', params) : t('catchUp.decision.due', params);
	}

	function decisionLabel(step: StagedDecision[]): string {
		const { decision } = step[0];
		switch (decision.kind) {
			case 'done': return t('catchUp.decision.done');
			case 'date': return dateLabel(step, decision.date);
			case 'clear-date': return t('catchUp.decision.clear');
			case 'status': return decision.status; // user data: shown as configured
			case 'skip': return t('catchUp.decision.skip');
		}
	}

	function stepLabel(step: StagedDecision[]): string {
		const names = step.map((entry) => items.find((item) => item.task.path === entry.path)?.task.name ?? '').join(', ');
		return step.length === 1 ? names : t('catchUp.logBatch', { count: step.length, names });
	}

	const NAMED_CONFLICTS = 3;

	function conflictLabel(tasks: Task[]): string {
		const names = tasks.slice(0, NAMED_CONFLICTS).map((task) => `“${task.name}”`).join(', ');
		const more = tasks.length - NAMED_CONFLICTS;
		return more > 0
			? t('catchUp.conflictMore', { names, count: more })
			: t('catchUp.conflict', { names });
	}

	async function apply(): Promise<void> {
		if (applying) return;
		applying = true;
		const result = await applyCatchUpDecisions(staged, {
			policy,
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
				<span class="tt-catchup-progress-text">{!current
					? t('catchUp.reviewed', { total: items.length })
					: several
						? t('catchUp.left', { left: remaining.length, total: items.length })
						: t('catchUp.progress', { current: staged.length + 1, total: items.length })}</span>
			{/if}
		</div>
		<div class="tt-catchup-track"><div class="tt-catchup-fill" style:width="{percent}%"></div></div>
		<p class="tt-catchup-hint">{t('catchUp.hint')}</p>
		{#if items.length > 1 && current}
			<button type="button" class="tt-btn tt-catchup-mode" on:click={() => setSeveral(!several)}>{several ? t('catchUp.oneAtATime') : t('catchUp.several')}</button>
		{/if}
	</header>

	{#if items.length === 0}
		<div class="tt-empty">{t('catchUp.empty')}</div>
	{:else if current}
		{#if several}
		<div class="tt-catchup-list">
			{#each runs as run (run.key)}
				{@const paths = run.items.map((item) => item.task.path)}
				{@const tickedHere = paths.filter((path) => ticked.has(path)).length}
				<label class="tt-catchup-run">
					<input
						type="checkbox"
						checked={tickedHere === paths.length}
						indeterminate={tickedHere > 0 && tickedHere < paths.length}
						on:change={(event) => toggle(paths, event.currentTarget.checked)}
					/>
					<span class="tt-label">{run.name}</span>
					<span class="tt-count">{run.items.length}</span>
				</label>
				{#each run.items as item (item.task.path)}
					<label class="tt-catchup-row">
						<input
							type="checkbox"
							checked={ticked.has(item.task.path)}
							on:change={(event) => toggle([item.task.path], event.currentTarget.checked)}
						/>
						<span class="tt-title tt-catchup-row-name">{item.task.name}</span>
						<span class="tt-catchup-note" class:tt-catchup-row-late={item.reasons.includes('slipped')}>{rowReason(item)}</span>
					</label>
				{/each}
			{/each}
		</div>
		<div class="tt-catchup-note" aria-live="polite">
			{targets.length === 0 ? t('catchUp.tickSome') : t('catchUp.ticked', { count: targets.length })}
			{#if unchanged > 0}{t('catchUp.unchanged', { count: unchanged })}{/if}
		</div>
		{:else}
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
		{/if}

		<fieldset class="tt-catchup-choices" disabled={targets.length === 0}>
		<div class="tt-field-group">
			<span class="tt-label">{t('catchUp.alreadyDone')}</span>
			<button type="button" class="tt-btn tt-btn-primary tt-catchup-done" on:click={() => decide({ kind: 'done' })}>{t('catchUp.markDone')}</button>
		</div>

		<div class="tt-field-group">
			<span class="tt-label">{t('catchUp.newDate')}</span>
			<div class="tt-catchup-grid">
				<button type="button" class="tt-btn" on:click={() => decide({ kind: 'date', date: dates.tomorrow })}>{t('catchUp.tomorrow')}</button>
				<button type="button" class="tt-btn" on:click={() => decide({ kind: 'date', date: dates.nextMonday })}>{t('catchUp.nextMonday')}</button>
				<button type="button" class="tt-btn" on:click={() => decide({ kind: 'date', date: dates.inTwoWeeks })}>{t('catchUp.inTwoWeeks')}</button>
			</div>
			<div class="tt-catchup-pick">
				<input type="date" class="tt-catchup-date" bind:value={picked} min={dates.tomorrow} aria-label={t('catchUp.pickDate')} />
				<button type="button" class="tt-btn" disabled={!picked} on:click={() => decide({ kind: 'date', date: picked })}>{t('catchUp.setDate')}</button>
			</div>
			{#if offeredFor.some((item) => dateField(item.task, policy) === 'start_date')}
				<span class="tt-catchup-note">{t('catchUp.startNote')}</span>
			{/if}
		</div>

		<div class="tt-field-group">
			<span class="tt-label">{t('catchUp.park')}</span>
			<div class="tt-catchup-grid">
				{#if canClearDate}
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
		</fieldset>
	{:else}
		<section class="tt-catchup-card tt-catchup-finished">
			<div class="tt-title tt-title-strong">{t('catchUp.finished')}</div>
			<div class="tt-catchup-note">{t('catchUp.finishedHint')}</div>
		</section>
	{/if}

	{#if conflicts.length > 0}
		<div class="tt-catchup-conflict" role="status">{conflictLabel(conflicts)}</div>
	{/if}

	<div class="tt-catchup-actions">
		{#if current}
			<button type="button" class="tt-btn" disabled={targets.length === 0} on:click={() => decide({ kind: 'skip' })}>{t('catchUp.skip')}</button>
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
					{#each [...steps].reverse() as step, i (steps.length - i)}
						<li><span class="tt-truncate">{stepLabel(step)}</span><span class="tt-catchup-log-decision">{decisionLabel(step)}</span></li>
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

	.tt-catchup .tt-catchup-mode {
		align-self: flex-start;
	}

	/* Scrolls on its own so the choices under it stay in reach. */
	.tt-catchup-list {
		max-height: 34vh;
		overflow-y: auto;
		border: 1px solid var(--background-modifier-border);
		border-radius: var(--radius-m, 8px);
	}

	.tt-catchup-run,
	.tt-catchup-row {
		display: flex;
		align-items: center;
		gap: var(--tt-space-2, 8px);
		min-height: 36px;
		padding: 0 var(--tt-space-3, 12px);
		cursor: pointer;
	}

	.tt-catchup-run {
		position: sticky;
		top: 0;
		z-index: 1;
		background: var(--background-secondary);
	}

	.tt-catchup-row:hover {
		background: var(--background-modifier-hover);
	}

	.tt-catchup-list input[type='checkbox'] {
		flex: none;
		margin: 0;
	}

	.tt-catchup-row-name {
		flex: 1;
		min-width: 0;
		padding: var(--tt-space-1, 4px) 0;
		line-height: 1.3;
		overflow-wrap: anywhere;
	}

	.tt-catchup-row .tt-catchup-note {
		flex: none;
	}

	.tt-catchup-row .tt-catchup-row-late {
		color: var(--color-red);
	}

	.tt-catchup-choices {
		display: flex;
		flex-direction: column;
		gap: var(--tt-space-4, 16px);
		min-width: 0;
		margin: 0;
		padding: 0;
		border: none;
	}

	.tt-catchup-choices:disabled {
		opacity: 0.5;
	}

	.tt-catchup-conflict {
		padding: var(--tt-space-2, 8px) var(--tt-space-3, 12px);
		border: 1px solid color-mix(in srgb, var(--color-orange) 60%, var(--background-primary));
		border-radius: var(--radius-m, 8px);
		background: color-mix(in srgb, var(--color-orange) 12%, var(--background-primary));
		font-size: var(--font-ui-small);
	}

	@media (pointer: coarse) {
		.tt-catchup-run,
		.tt-catchup-row,
		.tt-catchup .tt-catchup-mode {
			min-height: 44px;
		}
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
