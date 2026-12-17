<script lang="ts">
	// One task card on the dependency graph. Positioned absolutely in layout
	// pixels; DOM events are forwarded so the graph owns open/pin/hover.
	import type { TaskGraphNode } from '../../store/graph/taskGraph';
	import type { BadgePalette } from '../../utils/badgePalette';
	import type { ImpedimentBadge } from '../../query/taskImpediment';
	import { priorityColor } from '../../constants';
	import { nodeSubtitle } from '../../store/graph/graphPresentation';
	import { formatHumanDate } from '../../utils/dateUtils';
	import { t } from '../../i18n';

	export let node: TaskGraphNode;
	export let palette: BadgePalette;
	/** Set when something upstream is Blocked/Hold/Future and this task's own status doesn't say so. */
	export let impediment: ImpedimentBadge | undefined = undefined;
	export let today: string;
	/** Projected finish from the dependency chain, shown when the task has no date. */
	export let projectedEnd: string | null;
	/** The projection assumes parked work is unparked today. */
	export let tentative = false;
	/** Earliest finish (formatted) when the chain can't meet the explicit due date. */
	export let atRiskFinish: string | null = null;
	export let active = false;
	export let ready = false;
	export let traced = false;
	/** Just scrolled to: pulses so the eye lands on it. */
	export let located = false;
	/** While this card is being dragged: how far it has moved, in layout pixels. */
	export let dragOffset: { x: number; y: number } | null = null;
	/** While another card or connector is dragged over this one: what a drop does. */
	export let dropState: 'insert' | 'link' | 'invalid' | null = null;

	// Fixed height: the layout engine spaces rows assuming node.height, so the
	// card must never grow past it — content clamps/ellipsizes instead.
	$: style = `left:${node.x}px;top:${node.y}px;width:${node.width}px;height:${node.height}px;` +
		`--tt-node-accent:${palette.statusAccent(node.task.status)};--tt-priority-accent:${priorityColor(node.task.priority)};` +
		(dragOffset ? `transform:translate(${dragOffset.x}px,${dragOffset.y}px);` : '');
</script>

<button
	type="button"
	class="tt-graph-node"
	class:is-active={active}
	class:is-cycle={node.isCycle}
	class:is-blocked={node.isBlockedChain}
	class:is-ready={ready}
	class:is-traced={traced}
	class:is-located={located}
	class:is-dragging={!!dragOffset}
	class:is-drop-insert={dropState === 'insert'}
	class:is-drop-link={dropState === 'link'}
	class:is-drop-invalid={dropState === 'invalid'}
	data-path={node.path}
	{style}
	on:click
	on:pointerdown
	on:pointerup
	on:keydown
	on:mouseenter
	on:mouseleave
	on:contextmenu
>
	<div class="tt-graph-node-top">
		<span class="tt-graph-priority-dot"></span>
		<span class="tt-graph-status">{node.task.status}</span>
		{#if impediment}
			<!-- A press on this goes to the task causing it. It can't be a button
			inside the card's button, so the graph reads it off the click target;
			the wrapper is the tap area. -->
			<span
				class="tt-graph-impediment-hit"
				title={t('graph.cause.badgeTitle', { reason: impediment.tooltip })}
			><span
				class="tt-badge tt-badge-impediment tt-graph-impediment"
				style={impediment.style}
			>{impediment.label}</span></span>
		{/if}
	</div>
	<div class="tt-graph-name tt-title tt-title-strong">{node.task.name}</div>
	<div class="tt-graph-meta">
		<span>{nodeSubtitle(node)}</span>
		{#if node.task.is_complete && node.task.completed}
			<span>Done {formatHumanDate(node.task.completed, today)}</span>
		{:else if node.task.due_date}
			<span
				class:tt-graph-at-risk={atRiskFinish}
				title={atRiskFinish ? t('dates.atRiskTitle', { date: atRiskFinish }) : null}
			>Due {formatHumanDate(node.task.due_date, today)}{#if atRiskFinish} · {t('dates.atRisk')}{/if}</span>
		{:else if projectedEnd}
			<span
				class:tt-graph-tentative={tentative}
				title={tentative ? t('dates.tentativeTitle') : t('dates.projectedTitle')}
			>~{projectedEnd}</span>
		{/if}
	</div>
</button>

<style>
	.tt-graph-node {
		position: absolute;
		box-sizing: border-box;
		overflow: hidden;
		display: flex;
		flex-direction: column;
		justify-content: space-between;
		gap: 6px;
		padding: 10px 12px 10px 16px;
		border-radius: var(--radius-xl, 16px);
		border: var(--border-width, 1px) solid color-mix(in srgb, var(--tt-node-accent) 42%, var(--background-modifier-border));
		background: linear-gradient(180deg, color-mix(in srgb, var(--tt-node-accent) 12%, var(--background-primary)), var(--background-primary));
		box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--background-primary) 72%, transparent), 0 8px 24px rgba(var(--mono-rgb-100), 0.08);
		cursor: pointer;
		text-align: left;
		transition: opacity 0.28s ease;
	}

	.tt-graph-node::before {
		content: '';
		position: absolute;
		inset: 0 auto 0 0;
		width: 5px;
		z-index: 0;
		pointer-events: none;
		border-radius: var(--radius-xl, 16px) 0 0 var(--radius-xl, 16px);
		background: var(--tt-node-accent);
	}

	.tt-graph-node > * {
		position: relative;
		z-index: 1;
	}

	.tt-graph-node.is-active {
		box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--interactive-accent) 45%, transparent), 0 0 0 2px color-mix(in srgb, var(--interactive-accent) 28%, transparent), 0 10px 24px rgba(var(--mono-rgb-100), 0.12);
	}

	.tt-graph-node.is-blocked {
		background: linear-gradient(180deg, color-mix(in srgb, var(--color-orange) 12%, var(--background-primary)), var(--background-primary));
	}

	/* "Ready now" highlight: open, unblocked work pops green; everything else
	in the graph recedes so the actionable tasks read at a glance. */
	.tt-graph-node.is-ready {
		box-shadow:
			inset 0 0 0 1px color-mix(in srgb, var(--color-green) 60%, transparent),
			0 0 0 2px color-mix(in srgb, var(--color-green) 42%, transparent),
			0 0 18px color-mix(in srgb, var(--color-green) 28%, transparent);
	}

	/* The dims below are driven by state on the parent graph's stage, hence the
	`:global()` on the stage half of each selector. */
	:global(.tt-graph-stage.highlight-ready) .tt-graph-node:not(.is-ready) {
		opacity: 0.3;
	}

	.tt-graph-node.is-cycle {
		box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-red) 40%, transparent), 0 0 0 2px color-mix(in srgb, var(--color-red) 18%, transparent), 0 10px 24px rgba(var(--mono-rgb-100), 0.12);
	}

	/* Click-pinned chain tracing, node side. `traceSets` has always carried both
	halves, but only `.edges` was ever consumed — the node-level signal came from
	the lane spotlight's `is-dim`, so removing that (2026-07-26) left the trace
	reading as a few recoloured strokes and nothing else. These rules put the
	chain back on the nodes themselves. Last among the ring treatments on purpose,
	matching `.tt-graph-edge.is-traced`: a pin is a deliberate, transient act and
	outranks the resting cycle/ready rings until it's cleared. Still nothing dims. */
	.tt-graph-node.is-traced {
		border-color: color-mix(in srgb, var(--interactive-accent) 58%, var(--background-modifier-border));
		box-shadow:
			inset 0 0 0 1px color-mix(in srgb, var(--interactive-accent) 38%, transparent),
			0 0 0 2px color-mix(in srgb, var(--interactive-accent) 30%, transparent),
			0 8px 24px rgba(var(--mono-rgb-100), 0.1);
	}

	/* Everything off the pinned chain recedes. Rings alone were not enough: a
	project lane here runs to 18 tasks, so marking 3 still leaves 15 competing at
	full strength — reported 2026-08-12 as "everything else is fully visible and
	it makes it more challenging to pick them out".

	This is not the spotlight that came out on 2026-07-26. That one was ambient —
	it fired on hover and on lane rollover, so the graph churned as the pointer
	wandered, which is what made it intolerable. This fires only on a deliberate
	pin and clears on Esc or a click on empty canvas. Dimmed nodes keep full
	pointer events, so clicking one re-pins the chain from there.

	Edges go further down than nodes: a node still has to be readable enough to
	click, while a background edge only has to stay out of the way. */
	:global(.tt-graph-stage.chain-pinned) .tt-graph-node:not(.is-traced) {
		opacity: 0.3;
	}

	/* The node you actually clicked — the chain's origin. Same accent, turned up,
	so the trace still tells you where it was cast from. */
	.tt-graph-node.is-traced.is-active {
		box-shadow:
			inset 0 0 0 1px color-mix(in srgb, var(--interactive-accent) 55%, transparent),
			0 0 0 3px color-mix(in srgb, var(--interactive-accent) 45%, transparent),
			0 0 20px color-mix(in srgb, var(--interactive-accent) 26%, transparent);
	}

	/* Drag-and-drop (graph edits). The dragged card follows the pointer and is
	transparent to hit-testing, so the drop target underneath can be found. */
	.tt-graph-node.is-dragging {
		z-index: 6;
		opacity: 0.88;
		pointer-events: none;
		cursor: grabbing;
		transition: none;
		box-shadow: 0 0 0 2px color-mix(in srgb, var(--interactive-accent) 45%, transparent), 0 16px 36px rgba(var(--mono-rgb-100), 0.24);
	}

	.tt-graph-node.is-drop-link {
		box-shadow: 0 0 0 3px color-mix(in srgb, var(--interactive-accent) 60%, transparent), 0 10px 24px rgba(var(--mono-rgb-100), 0.12);
	}

	.tt-graph-node.is-drop-invalid {
		box-shadow: 0 0 0 3px color-mix(in srgb, var(--color-red) 55%, transparent);
	}

	/* Insert-before: a bar on the card's left edge, where the moved card will go. */
	.tt-graph-node.is-drop-insert {
		overflow: visible;
		box-shadow: 0 0 0 2px color-mix(in srgb, var(--interactive-accent) 40%, transparent);
	}

	.tt-graph-node.is-drop-insert::after {
		content: '';
		position: absolute;
		top: -6px;
		bottom: -6px;
		left: -14px;
		width: 4px;
		border-radius: 999px;
		background: var(--interactive-accent);
	}

	/* Only while something is dragged over them, so no stacked-dimming rule beats them. */
	:global(.tt-graph-stage.chain-pinned) .tt-graph-node.is-drop-insert,
	:global(.tt-graph-stage.chain-pinned) .tt-graph-node.is-drop-link,
	:global(.tt-graph-stage.chain-pinned) .tt-graph-node.is-dragging {
		opacity: 1;
	}

	/* Where a "go to" landed. Outline, so it stacks with every ring above. */
	.tt-graph-node.is-located {
		outline: 3px solid var(--interactive-accent);
		outline-offset: 3px;
		animation: tt-graph-located 0.6s ease-in-out 3;
	}

	@keyframes tt-graph-located {
		50% { outline-color: transparent; }
	}

	@media (prefers-reduced-motion: reduce) {
		.tt-graph-node.is-located { animation: none; }
	}

	.tt-graph-node-top {
		display: flex;
		align-items: center;
		gap: 8px;
		font-size: 0.68rem;
		text-transform: uppercase;
		letter-spacing: 0.05em;
		color: var(--text-muted);
		font-weight: 700;
	}

	.tt-graph-priority-dot {
		width: 9px;
		height: 9px;
		border-radius: 999px;
		background: var(--tt-priority-accent);
		flex-shrink: 0;
	}

	.tt-graph-status {
		flex-shrink: 0;
		min-width: 0;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	/* Shares the top row with the status; ellipsizes first, since the status is
	the card's own fact and the tooltip carries the full impediment. */
	.tt-graph-impediment-hit {
		display: flex;
		min-width: 0;
	}

	/* Mouse only: a hover style makes mobile browsers treat the badge as a tap
	target in its own right and snap taps on the title below onto it. */
	@media (hover: hover) {
		.tt-graph-impediment-hit:hover .tt-graph-impediment {
			text-decoration: underline;
		}
	}

	/* Grows the tap area into the card's padding without moving anything. */
	@media (pointer: coarse) {
		.tt-graph-impediment-hit {
			margin: -12px -8px;
			padding: 12px 8px;
		}
	}

	.tt-graph-impediment {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		text-transform: none;
		letter-spacing: normal;
	}

	/* Content budget inside the fixed 122px card (102px after padding):
	top row ~13px + 3-line name ~52px + meta ~14px + two 6px gaps = ~91px. */
	.tt-graph-name {
		/* Size/weight/colour from .tt-title + .tt-title-strong. The tight
		line-height is load-bearing for the 3-line budget above. */
		line-height: 1.18;
		width: 100%;
		word-break: break-word;
		overflow-wrap: break-word;
		max-height: 3.6em;
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 3;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.tt-graph-at-risk {
		color: var(--color-orange);
	}

	.tt-graph-meta {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 10px;
		font-size: 0.72rem;
		color: var(--text-muted);
		white-space: nowrap;
	}

	.tt-graph-meta > span:first-child {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.tt-graph-meta > span + span {
		flex-shrink: 0;
	}


	/* Parked work: "if this were unparked today", so quieter than a real projection. */
	.tt-graph-tentative {
		font-style: italic;
		opacity: 0.65;
	}
</style>
