<script lang="ts">
	import { isClosed } from '../utils/taskClosed';
	import type { Task } from '../types';
	import { detectDependencyCyclePaths } from '../store/graph/taskGraphDates';
	import { groupDependencyCandidates, type DependencyCandidateGroup } from '../utils/dependencySort';
	import { t } from '../i18n';
	import { MAX_REL_TREE_DEPTH, MAX_REL_TREE_NODES } from '../constants';
	import {
		buildTaskRefIndex,
		resolveTaskRef,
		resolveTaskRefs,
		taskRefName,
		type TaskRef,
		type TaskRefIndex,
	} from '../utils/taskRef';
	import { icon } from '../utils/icon';

	export let task: Task;
	export let tasks: Task[];
	/** Obsidian's hover preview for a related task's note. */
	export let onHoverPreview: ((path: string, event: MouseEvent) => void) | undefined = undefined;
	export let onAddDependency: (path: string) => Promise<void>;
	export let onRemoveDependency: (path: string) => Promise<void>;
	export let onOpenTask: (path: string) => void;

	// ── Link resolution ─────────────────────────────────────────────────────────
	// Stored links are paths, so they're resolved to `TaskRef`s once here and the
	// markup below works in objects: a `kind: 'task'` ref reads its title straight
	// off `ref.task.name`, and a `kind: 'missing'` ref is a state the template has
	// to handle rather than a null someone can forget to check.

	$: refIndex = buildTaskRefIndex(tasks);

	function openLinkedRef(ref: TaskRef): void {
		onOpenTask(ref.path);
	}

	function showRefHoverPreview(event: MouseEvent, ref: TaskRef): void {
		onHoverPreview?.(ref.path, event);
	}

	// ── Relationship tree ───────────────────────────────────────────────────────

	type RelationshipDirection = 'upstream' | 'downstream';

	interface RelationshipTreeNode {
		key: string;
		ref: TaskRef;
		label: string;
		depth: number;
		direction: RelationshipDirection;
		isBlocked: boolean;
	}

	interface RelationshipTreeLevel {
		depth: number;
		nodes: RelationshipTreeNode[];
	}

	// `index` is threaded through explicitly rather than closed over so Svelte
	// sees it as a dependency of the reactive statements below — closing over it
	// would leave the tree stale when the task list changes.
	function buildRelationshipTree(
		startPaths: string[],
		direction: RelationshipDirection,
		index: TaskRefIndex,
	): RelationshipTreeNode[] {
		const queue = resolveTaskRefs(startPaths, index).map((ref) => ({ ref, depth: 1 }));
		const visited = new Set<string>();
		const result: RelationshipTreeNode[] = [];

		while (queue.length > 0 && result.length < MAX_REL_TREE_NODES) {
			const current = queue.shift();
			if (!current || visited.has(current.ref.path)) continue;
			visited.add(current.ref.path);

			const linked = current.ref.kind === 'task' ? current.ref.task : null;
			result.push({
				key: `${direction}:${current.ref.path}`,
				ref: current.ref,
				label: taskRefName(current.ref),
				depth: current.depth,
				direction,
				isBlocked: direction === 'upstream' && !!linked && !isClosed(linked),
			});

			// A missing ref is a leaf — there's no task to read further links off.
			if (!linked || current.depth >= MAX_REL_TREE_DEPTH) continue;

			const nextRefs = resolveTaskRefs(direction === 'upstream' ? linked.depends_on : linked.blocks, index)
				.sort((a, b) => taskRefName(a).localeCompare(taskRefName(b)));
			for (const nextRef of nextRefs) {
				if (!visited.has(nextRef.path)) {
					queue.push({ ref: nextRef, depth: current.depth + 1 });
				}
			}
		}

		return result;
	}

	function groupTreeLevels(nodes: RelationshipTreeNode[], descending: boolean): RelationshipTreeLevel[] {
		const grouped = new Map<number, RelationshipTreeNode[]>();
		for (const node of nodes) {
			const levelNodes = grouped.get(node.depth) ?? [];
			levelNodes.push(node);
			grouped.set(node.depth, levelNodes);
		}
		const depths = [...grouped.keys()].sort((a, b) => (descending ? b - a : a - b));
		return depths.map((depth) => ({
			depth,
			nodes: (grouped.get(depth) ?? []).sort((a, b) => a.label.localeCompare(b.label) || a.ref.path.localeCompare(b.ref.path)),
		}));
	}

	// ── Reactive derived state ──────────────────────────────────────────────────

	// Entries keep the *stored* link string alongside the resolved ref: removal
	// matches against what's actually written in frontmatter, so substituting the
	// canonical path here could fail to find the entry to delete.
	$: dependencyEntries = task.depends_on
		.map((dep) => ({ dep, ref: resolveTaskRef(dep, refIndex) }))
		.filter((entry): entry is { dep: string; ref: TaskRef } => entry.ref !== null);
	$: blockedByRefs = task.blocks
		.map((dep) => resolveTaskRef(dep, refIndex))
		.filter((ref): ref is TaskRef => ref !== null);

	$: dependencyRefs = dependencyEntries.map((entry) => entry.ref);
	$: dependencyTasks = dependencyRefs.flatMap((ref) => (ref.kind === 'task' ? [ref.task] : []));
	$: missingDependencies = dependencyRefs.filter((ref) => ref.kind === 'missing');
	$: openDependencies = dependencyTasks.filter((dep) => !isClosed(dep));

	$: cyclePaths = detectDependencyCyclePaths(tasks);
	$: isInCycle = cyclePaths.has(task.path);

	$: relationshipIssues = [
		...(isInCycle ? ['Cycle detected for this task chain.'] : []),
		...(missingDependencies.length > 0 ? [`${missingDependencies.length} blocker link(s) missing from current task set.`] : []),
		...(openDependencies.length > 0 ? [`Blocked by ${openDependencies.length} unfinished task(s) — cannot start yet.`] : []),
	];

	$: upstreamTree = buildRelationshipTree(task.depends_on, 'upstream', refIndex);
	$: downstreamTree = buildRelationshipTree(task.blocks, 'downstream', refIndex);
	$: upstreamTreeLevels = groupTreeLevels(upstreamTree, true);
	$: downstreamTreeLevels = groupTreeLevels(downstreamTree, false);

	// Grouped (this project → other projects → no project → done) rather than one
	// A–Z list, and without the tasks downstream of this one: those already
	// wait on it, so choosing one would only be refused as a loop.
	$: candidateGroups = groupDependencyCandidates(task, tasks);

	function candidateGroupLabel(group: DependencyCandidateGroup): string {
		switch (group.kind) {
			case 'same-project': return t('relationships.picker.sameProject');
			case 'no-project': return t('relationships.picker.noProject');
			case 'done': return t('relationships.picker.done');
			case 'project': return group.project?.name ?? t('relationships.picker.unknownProject');
		}
	}

	function onAddDependencySelection(event: Event): void {
		const select = event.currentTarget as HTMLSelectElement;
		const value = select.value;
		select.value = '';
		if (value) void onAddDependency(value);
	}
</script>

<hr class="tt-divider" />
<div class="tt-field-group">
	<span class="tt-label">Dependencies</span>
	<div class="tt-rel-health">
		{#if openDependencies.length > 0 || isInCycle}
			<div class="tt-rel-health-metrics">
				{#if openDependencies.length > 0}
					<span class="tt-rel-pill tt-rel-pill-alert">
						<span class="tt-rel-pill-icon" use:icon={'pause'}></span>
						Blocked by {openDependencies.length} open
					</span>
				{/if}
				{#if isInCycle}
					<span class="tt-rel-pill tt-rel-pill-danger">
						<span class="tt-rel-pill-icon" use:icon={'refresh-cw'}></span>
						Cycle
					</span>
				{/if}
			</div>
		{/if}

		<!-- Chain tree renders only for multi-level chains; level-1 links are in the editors below. -->
		{#if upstreamTreeLevels.length > 1 || downstreamTreeLevels.length > 1}
			<div class="tt-rel-tree">
				<div class="tt-rel-tree-stack">
					{#each upstreamTreeLevels as level}
						<div class="tt-rel-tree-level" style={`--tt-tree-depth:${level.depth};`}>
							<span class="tt-rel-tree-label">{t('relationships.treeDependsOn')}</span>
							<div class="tt-chips">
								{#each level.nodes as node (node.key)}
									<button
										class="tt-chip tt-chip-rel tt-rel-tree-chip"
										class:tt-chip-warning={node.ref.kind === 'missing'}
										class:tt-chip-blocking={node.isBlocked}
										on:click={() => openLinkedRef(node.ref)}
										on:mouseenter={(event) => showRefHoverPreview(event, node.ref)}
									>
										{node.label}
									</button>
								{/each}
							</div>
						</div>
					{/each}

					<div class="tt-rel-center tt-rel-center-selected">
						<span class="tt-rel-center-tag">Selected</span>
						<span class="tt-rel-center-name tt-title tt-title-sm">{task.name}</span>
					</div>

					{#each downstreamTreeLevels as level}
						<div class="tt-rel-tree-level" style={`--tt-tree-depth:${level.depth};`}>
							<span class="tt-rel-tree-label">↓ Unblocks</span>
							<div class="tt-chips">
								{#each level.nodes as node (node.key)}
									<button
										class="tt-chip tt-chip-rel tt-rel-tree-chip"
										class:tt-chip-warning={node.ref.kind === 'missing'}
										on:click={() => openLinkedRef(node.ref)}
										on:mouseenter={(event) => showRefHoverPreview(event, node.ref)}
									>
										{node.label}
									</button>
								{/each}
							</div>
						</div>
					{/each}
				</div>
			</div>
		{/if}

		<div class="tt-rel-editors">
			<div class="tt-rel-lane tt-rel-lane-full">
				<div class="tt-rel-heading" title={t('relationships.dependsOnHint')}>
					<span class="tt-rel-heading-icon" use:icon={'pause'}></span>
					{t('relationships.dependsOn')}
				</div>
				{#if dependencyEntries.length === 0}
					<div class="tt-rel-empty">None</div>
				{:else}
					<div class="tt-chips">
						{#each dependencyEntries as { dep, ref } (dep)}
							<span class="tt-chip-group">
								<button
									class="tt-chip tt-chip-rel"
									class:tt-chip-warning={ref.kind === 'missing'}
									class:tt-chip-blocking={ref.kind === 'task' && !isClosed(ref.task)}
									class:tt-chip-done={ref.kind === 'task' && isClosed(ref.task)}
									on:click={() => openLinkedRef(ref)}
									on:mouseenter={(event) => showRefHoverPreview(event, ref)}
								>
									{#if ref.kind === 'task' && ref.task.is_complete}
										<span class="tt-chip-done-icon" use:icon={'check'} aria-label={t('relationships.dependencyDone')}></span>
									{/if}
									{taskRefName(ref)}
								</button>
								<button
									class="tt-chip-remove"
									on:click|stopPropagation={() => onRemoveDependency(dep)}
									aria-label={t('relationships.removeDependency')}
									title={t('relationships.removeDependency')}
								>&times;</button>
							</span>
						{/each}
					</div>
				{/if}
				{#if candidateGroups.length > 0}
					<select
						class="dropdown tt-rel-add"
						aria-label={t('relationships.picker.ariaLabel')}
						value=""
						on:change={onAddDependencySelection}
					>
						<option value="">{t('relationships.picker.placeholder')}</option>
						{#each candidateGroups as group (group.key)}
							<optgroup label={candidateGroupLabel(group)}>
								{#each group.tasks as candidate (candidate.path)}
									<option value={candidate.path.replace(/\.md$/, '')}>{candidate.name}</option>
								{/each}
							</optgroup>
						{/each}
					</select>
				{/if}
			</div>

			<div class="tt-rel-lane tt-rel-lane-full">
				<div class="tt-rel-heading" title="Completing this task lets these start">
					<span class="tt-rel-heading-icon" use:icon={'arrow-right'}></span>
					Unblocks
				</div>
				{#if blockedByRefs.length === 0}
					<div class="tt-rel-empty">None</div>
				{:else}
					<div class="tt-chips">
						{#each blockedByRefs as ref (ref.path)}
							<button
								class="tt-chip tt-chip-rel"
								class:tt-chip-warning={ref.kind === 'missing'}
								on:click={() => openLinkedRef(ref)}
								on:mouseenter={(event) => showRefHoverPreview(event, ref)}
							>
								{taskRefName(ref)}
							</button>
						{/each}
					</div>
				{/if}
			</div>
		</div>

		{#if relationshipIssues.length > 0}
			<div class="tt-rel-issues">
				{#each relationshipIssues as issue}
					<div class="tt-rel-issue">{issue}</div>
				{/each}
			</div>
		{/if}
	</div>
</div>

<style>
	/* .tt-divider, .tt-label, .tt-field-group are plugin-global (styles.css). */

	.tt-chips {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		/* Flex items default to min-width:auto, so a single unbreakable chip
		would push this row wider than the pane. */
		min-width: 0;
	}

	.tt-chip {
		padding: var(--size-4-1, 4px) var(--size-4-3, 12px);
		border-radius: 999px;
		border: var(--input-border-width, var(--border-width, 1px)) solid var(--background-modifier-border);
		background: var(--interactive-normal, var(--background-secondary));
		color: var(--text-muted);
		font-size: 0.8rem;
		font-weight: 600;
		cursor: pointer;
		transition: all 0.12s;
		/* These chips carry whole task names, so they must survive a narrow
		sidebar. app.css styles bare `button` with nowrap + a fixed height
		(the theme-specificity trap in CLAUDE.md), which made one long name
		force the detail pane ~230px wider than the leaf — and .tt-detail-view
		clips overflow-x, so the excess was silently cut off rather than
		scrolled to. Wrap instead of truncating: the full name stays readable. */
		min-width: 0;
		max-width: 100%;
		height: auto;
		white-space: normal;
		text-align: left;
		overflow-wrap: anywhere;
	}

	.tt-chip:hover {
		border-color: var(--text-muted);
		color: var(--text-normal);
	}

	.tt-chip-rel {
		font-weight: 400;
		font-size: 0.78rem;
	}

	/* A finished dependency: still listed, but reads as settled, not blocking. */
	.tt-chip-done {
		color: var(--text-muted);
		display: inline-flex;
		align-items: center;
		gap: 4px;
	}

	.tt-chip-done-icon {
		display: inline-flex;
		color: var(--color-green);
	}

	.tt-chip-done-icon :global(svg) {
		width: 12px;
		height: 12px;
	}

	.tt-chip-blocking {
		border-color: color-mix(in srgb, var(--color-red) 45%, var(--background-modifier-border));
	}

	.tt-chip-group {
		display: inline-flex;
		align-items: stretch;
		gap: 0;
	}

	.tt-chip-group .tt-chip {
		border-top-right-radius: 0;
		border-bottom-right-radius: 0;
		border-right: none;
	}

	.tt-chip-remove {
		padding: 2px 7px;
		border-radius: 0 999px 999px 0;
		border: var(--input-border-width, var(--border-width, 1px)) solid var(--background-modifier-border);
		border-left: none;
		background: var(--interactive-normal, var(--background-secondary));
		color: var(--text-faint);
		font-size: 0.78rem;
		cursor: pointer;
		line-height: 1;
	}

	.tt-chip-remove:hover {
		background: color-mix(in srgb, var(--color-red) 12%, var(--background-primary));
		color: var(--color-red);
	}

	/* No max-height/overflow: the detail pane owns scrolling (no nested scrollbars).
	Every column below carries min-width:0 so the stack can shrink with a
	narrow sidebar instead of being clipped by .tt-detail-view's overflow-x. */
	.tt-rel-health {
		display: flex;
		flex-direction: column;
		gap: 10px;
		min-width: 0;
		/* The P5 rule centres .tt-detail > .tt-field-group's items
		(`align-items: center`), which leaves this block's cross size at
		max-content — so a long task name in the tree below sized the whole
		section past the leaf and .tt-detail-view clipped it. This section is
		full-width, not a centred control; stretch it like
		.tt-parent-task-row already does in styles.css. */
		align-self: stretch;
		width: 100%;
	}

	.tt-rel-health-metrics {
		display: flex;
		gap: 6px;
		flex-wrap: wrap;
	}

	.tt-rel-pill {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		padding: 3px 9px;
		border-radius: 999px;
		border: var(--border-width, 1px) solid var(--background-modifier-border);
		background: var(--interactive-normal, var(--background-secondary));
		color: var(--text-muted);
		font-size: 0.72rem;
		font-weight: 700;
		letter-spacing: 0.02em;
	}

	.tt-rel-pill-icon,
	.tt-rel-heading-icon {
		display: inline-flex;
		align-items: center;
	}

	.tt-rel-pill-icon :global(svg),
	.tt-rel-heading-icon :global(svg) {
		width: 11px;
		height: 11px;
	}

	.tt-rel-pill-alert {
		border-color: color-mix(in srgb, var(--color-orange) 42%, var(--background-modifier-border));
		color: var(--color-orange);
	}

	.tt-rel-pill-danger {
		border-color: color-mix(in srgb, var(--color-red) 42%, var(--background-modifier-border));
		color: var(--color-red);
	}

	.tt-rel-tree {
		display: flex;
		flex-direction: column;
		gap: 8px;
		min-width: 0;
	}

	.tt-rel-tree-stack {
		display: flex;
		flex-direction: column;
		gap: 8px;
		min-width: 0;
	}

	.tt-rel-tree-level {
		position: relative;
		display: flex;
		flex-direction: column;
		gap: 6px;
		padding-left: calc((var(--tt-tree-depth, 1) - 1) * 14px + 10px);
		min-width: 0;
	}

	.tt-rel-tree-level::before {
		content: '';
		position: absolute;
		left: calc((var(--tt-tree-depth, 1) - 1) * 14px + 2px);
		top: 2px;
		bottom: 2px;
		width: 1px;
		background: color-mix(in srgb, var(--interactive-accent) 30%, var(--background-modifier-border));
	}

	.tt-rel-tree-label {
		font-size: 0.65rem;
		font-weight: 700;
		text-transform: uppercase;
		letter-spacing: 0.07em;
		color: var(--text-faint);
	}

	.tt-rel-tree-chip {
		justify-content: flex-start;
		text-align: left;
	}

	.tt-rel-editors {
		display: flex;
		flex-direction: column;
		gap: 10px;
		min-width: 0;
	}

	.tt-rel-lane-full {
		min-width: 0;
		width: 100%;
	}

	.tt-rel-lane {
		display: flex;
		flex-direction: column;
		gap: 6px;
		min-width: 0;
	}

	.tt-rel-heading {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		font-size: 0.7rem;
		font-weight: 700;
		text-transform: uppercase;
		letter-spacing: 0.06em;
		color: var(--text-faint);
		cursor: help;
	}

	/* `.dropdown` is Obsidian's select styling; this only sizes it to the lane. */
	.tt-rel-add {
		width: 100%;
		max-width: 100%;
		min-height: var(--tt-control-height, var(--input-height, 38px));
	}

	.tt-rel-empty {
		font-size: 0.78rem;
		color: var(--text-faint);
	}

	.tt-rel-center {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 2px;
		padding: 6px 10px;
		border: 1px dashed var(--background-modifier-border);
		border-radius: var(--radius-m, 8px);
		/* Floor the box, but never past the pane it sits in. */
		min-width: min(120px, 100%);
		max-width: 100%;
		background: var(--background-primary-alt, var(--background-secondary));
	}

	.tt-rel-center-selected {
		border-style: solid;
		border-color: color-mix(in srgb, var(--interactive-accent) 38%, var(--background-modifier-border));
	}

	.tt-rel-center-tag {
		font-size: 0.64rem;
		font-weight: 700;
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: var(--text-faint);
	}

	/* Size and colour from .tt-title-sm; this one sits centred in the tree and
	carries a touch more weight than a list row to mark it as the subject. */
	.tt-rel-center-name {
		font-weight: 600;
		text-align: center;
	}

	.tt-rel-issues {
		display: flex;
		flex-direction: column;
		gap: 5px;
	}

	.tt-rel-issue {
		font-size: 0.78rem;
		padding: 6px 8px;
		border-left: 3px solid var(--color-orange);
		border-radius: var(--radius-s, 4px);
		background: color-mix(in srgb, var(--color-orange) 9%, var(--background-primary-alt, var(--background-secondary)));
		color: var(--text-muted);
	}

	@media (max-width: 700px) {
		.tt-rel-editors {
			grid-template-columns: 1fr;
		}

		.tt-rel-center {
			align-items: flex-start;
			text-align: left;
		}
	}
</style>
