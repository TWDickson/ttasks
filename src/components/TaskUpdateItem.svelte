<script lang="ts">
	import { Component } from 'obsidian';
	import { onDestroy, onMount } from 'svelte';
	import { formatStamp, type TaskUpdate } from '../utils/taskUpdates';

	export let update: TaskUpdate;
	export let sourcePath: string;
	export let today: string;
	export let renderMarkdown: (markdown: string, el: HTMLElement, sourcePath: string, component: Component) => Promise<void>;

	let bodyEl: HTMLDivElement | null = null;
	let component: Component | null = null;
	let seq = 0;

	onMount(() => {
		component = new Component();
		component.load();
	});
	onDestroy(() => component?.unload());

	async function renderBody(target: HTMLElement, owner: Component, markdown: string): Promise<void> {
		const mine = ++seq;
		const scratch = document.createElement('div');
		if (markdown) await renderMarkdown(markdown, scratch, sourcePath, owner);
		if (mine === seq) target.replaceChildren(...Array.from(scratch.childNodes));
	}

	$: if (bodyEl && component) void renderBody(bodyEl, component, update.body);
</script>

<li class="tt-update">
	<div class="tt-update-head">
		{#if update.stamp}<time class="tt-update-time" datetime="{update.stamp.date}{update.stamp.time ? `T${update.stamp.time}${update.stamp.offset ?? ''}` : ''}">{formatStamp(update.stamp, today)}</time>{/if}
		{#if update.title}<span class="tt-update-title">{update.title}</span>{/if}
	</div>
	<div class="tt-update-body" bind:this={bodyEl}></div>
</li>

<style>
	.tt-update {
		padding-left: var(--tt-space-2, 8px);
		border-left: 2px solid var(--background-modifier-border);
		font-size: 0.88rem;
		overflow-wrap: anywhere;
	}

	.tt-update-head {
		display: flex;
		flex-wrap: wrap;
		gap: 0 8px;
	}

	.tt-update-time {
		color: var(--text-muted);
		font-size: 0.78rem;
		line-height: 1.6;
	}

	.tt-update-title {
		font-weight: 600;
	}

	.tt-update-body :global(p) {
		margin: 2px 0;
	}
</style>
