<script lang="ts">
	// "Go to project": scrolls the dependency graph to a lane. Not a filter: every
	// lane stays on the graph (that's GraphProjectFilter's job). The pill is styled
	// by the shared `.tt-graph-toolbar` rules in styles.css.
	import { t } from '../../i18n';
	import { icon } from '../../utils/icon';
	import { menuPopover, popoverId, supportsNativePopover } from '../../utils/popover';

	/** In menu order. */
	export let lanes: Array<{ key: string; label: string; taskCount: number }>;
	export let onJump: (laneKey: string) => void;

	let open = false;
	let triggerEl: HTMLButtonElement;
	const native = supportsNativePopover();
	const menuId = popoverId('tt-graph-lane-jumper');

	/** Native mode: the trigger's `popovertarget` toggles the menu, not this. */
	function onTriggerClick(): void {
		if (!native) open = !open;
	}

	function jump(key: string): void {
		// Native: the item's `popovertargetaction="hide"` closes the menu.
		if (!native) open = false;
		onJump(key);
	}
</script>

<div class="tt-graph-lane-jumper">
	<button
		bind:this={triggerEl}
		type="button"
		class="tt-graph-pill tt-graph-pill-toggle"
		aria-haspopup="menu"
		aria-expanded={open}
		popovertarget={native ? menuId : undefined}
		on:click={onTriggerClick}
	>
		<span class="tt-graph-pill-icon" use:icon={'locate'}></span>
		<span class="tt-graph-pill-label">{t('graph.jump.pill')}</span>
		<span class="tt-graph-pill-icon" use:icon={'chevron-down'}></span>
	</button>
	{#if native || open}
		<div
			id={menuId}
			class="tt-graph-lane-jumper-menu tt-popover"
			popover={native ? 'auto' : undefined}
			role="menu"
			use:menuPopover={{ anchor: triggerEl, native, gap: 6, onOpenChange: (next) => { open = next; } }}
		>
			{#each lanes as lane (lane.key)}
				<button
					type="button"
					role="menuitem"
					class="tt-graph-lane-jumper-item"
					popovertarget={native ? menuId : undefined}
					popovertargetaction={native ? 'hide' : undefined}
					on:click={() => jump(lane.key)}
				>
					<span class="tt-title tt-title-sm tt-truncate">{lane.label}</span>
					<span class="tt-count">{lane.taskCount}</span>
				</button>
			{/each}
		</div>
	{/if}
</div>

<style>
	.tt-graph-lane-jumper {
		position: relative;
		display: inline-flex;
	}

	.tt-graph-lane-jumper-menu:not([popover]) {
		position: absolute;
		top: calc(100% + 6px);
		left: 0;
		z-index: 41;
	}

	.tt-graph-lane-jumper-menu {
		min-width: 220px;
		max-width: min(320px, calc(100vw - 24px));
		max-height: 320px;
		overflow-y: auto;
		padding: 6px;
		background: var(--background-primary);
		border: 1px solid var(--background-modifier-border);
		border-radius: 10px;
		box-shadow: var(--shadow-s);
	}

	.tt-graph-lane-jumper-menu .tt-graph-lane-jumper-item {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		width: 100%;
		height: auto;
		min-height: 30px;
		padding: 5px 8px;
		border: none;
		border-radius: 6px;
		background: transparent;
		box-shadow: none;
		color: var(--text-normal);
		text-align: left;
		cursor: pointer;
	}

	.tt-graph-lane-jumper-menu .tt-graph-lane-jumper-item:hover,
	.tt-graph-lane-jumper-menu .tt-graph-lane-jumper-item:focus-visible {
		background: var(--background-modifier-hover);
	}

	@media (pointer: coarse) {
		.tt-graph-lane-jumper-menu .tt-graph-lane-jumper-item {
			min-height: 44px;
		}
	}
</style>
