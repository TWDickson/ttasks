<script lang="ts">
	import { Component } from 'obsidian';
	import { onDestroy, onMount } from 'svelte';
	import type { Task } from '../types';
	import TaskUpdateItem from './TaskUpdateItem.svelte';
	import { t } from '../i18n';
	import { parseTaskUpdates } from '../utils/taskUpdates';

	export let task: Task;
	/** Obsidian's markdown renderer, bound to the app (MarkdownRenderer.render). */
	export let renderMarkdown: (markdown: string, el: HTMLElement, sourcePath: string, component: Component) => Promise<void>;
	/** Persists the notes; resolves to the body as written. */
	export let onSaveNotes: (path: string, notes: string) => Promise<string>;

	/** Adds a dated update to the note; resolves to the new body, or null when it wasn't written. */
	export let onAddUpdate: (path: string, text: string) => Promise<string | null>;
	export let today: string;

	/** Updates listed before "Show all". */
	const FEW = 3;

	let notesMode: 'preview' | 'edit' = 'preview';
	let notes = task.notes ?? '';
	let notesTaskPath: string | null = task.path;
	let notesPreviewEl: HTMLDivElement | null = null;
	let markdownComponent: Component | null = null;
	let previewFrame: number | null = null;
	let previewRenderSeq = 0;
	let pendingSaves = 0;
	let saveTimer: ReturnType<typeof setTimeout> | null = null;
	/** The last save started, so an update isn't added while it can still overwrite the note. */
	let saving: Promise<void> = Promise.resolve();
	let storeNotes = task.notes ?? '';
	let draft = '';
	let adding = false;
	let showAll = false;
	/** Text typed but not added, per task, so switching tasks neither loses nor misfiles it. */
	const drafts = new Map<string, string>();

	// Reset notes ONLY when a different task is shown. The task prop object is
	// recreated on every store/vault event (including our own debounced save),
	// so resetting on any prop change clobbers text the user is typing.
	$: if (!task) {
		notesTaskPath = null;
	} else if (task.path !== notesTaskPath) {
		if (notesTaskPath) drafts.set(notesTaskPath, draft);
		draft = drafts.get(task.path) ?? '';
		showAll = false;
		notesTaskPath = task.path;
		notes = storeNotes = task.notes ?? '';
		notesMode = 'preview';
	} else if ((task.notes ?? '') !== storeNotes) {
		// The note changed on disk. Follow it, unless there is typing to keep.
		storeNotes = task.notes ?? '';
		if (notesMode === 'preview' && !saveTimer && !pendingSaves && !adding) notes = storeNotes;
	}

	$: parsed = parseTaskUpdates(notes);
	$: shown = showAll ? parsed.updates : parsed.updates.slice(0, FEW);

	async function renderNotesPreview(markdown: string): Promise<void> {
		if (!notesPreviewEl || !markdownComponent) return;
		const renderSeq = ++previewRenderSeq;
		const target = notesPreviewEl;
		if (!markdown.trim()) {
			// Plain styled placeholder — never fake markdown like '_No notes yet._'
			if (renderSeq === previewRenderSeq) {
				target.empty();
				const empty = target.createDiv({ cls: 'tt-notes-empty' });
				empty.setText('No notes yet — click to add.');
			}
			return;
		}
		// Render into a scratch node first so a stale/interrupted render can
		// never leave the visible preview blank.
		const scratch = document.createElement('div');
		await renderMarkdown(markdown, scratch, task.path, markdownComponent);
		if (renderSeq !== previewRenderSeq || target !== notesPreviewEl || !target.isConnected) return;
		target.replaceChildren(...Array.from(scratch.childNodes));
	}

	function scheduleNotesPreview(markdown: string): void {
		if (previewFrame !== null) {
			cancelAnimationFrame(previewFrame);
			previewFrame = null;
		}
		previewFrame = requestAnimationFrame(() => {
			previewFrame = null;
			void renderNotesPreview(markdown);
		});
	}

	function saveNotesDebounced(nextNotes: string) {
		const taskPath = task.path;
		if (saveTimer) { clearTimeout(saveTimer); }
		saveTimer = setTimeout(() => {
			saveTimer = null;
			saving = saveNow(taskPath, nextNotes);
		}, 600);
	}

	async function saveNow(taskPath: string, nextNotes: string): Promise<void> {
		pendingSaves += 1;
		try {
			const savedNotes = await onSaveNotes(taskPath, nextNotes);
			// Adopt the normalized saved text only if the user hasn't typed
			// more in the meantime — never overwrite in-progress edits.
			if (task?.path === taskPath && notes === nextNotes) {
				notes = savedNotes;
			}
		} finally {
			pendingSaves = Math.max(0, pendingSaves - 1);
		}
	}

	async function addUpdate(): Promise<void> {
		const text = draft.trim();
		if (!text || adding) return;
		const taskPath = task.path;
		adding = true;
		try {
			await saving;
			if (saveTimer) {
				clearTimeout(saveTimer);
				saveTimer = null;
				await saveNow(taskPath, notes);
			}
			const body = await onAddUpdate(taskPath, text);
			if (body === null) return;
			if (task?.path === taskPath) {
				notes = body;
				draft = '';
			} else {
				drafts.delete(taskPath);
			}
		} finally {
			adding = false;
		}
	}

	function onDraftKeydown(event: KeyboardEvent): void {
		if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey)) return;
		event.preventDefault();
		void addUpdate();
	}

	onMount(() => {
		markdownComponent = new Component();
		markdownComponent.load();
	});

	onDestroy(() => {
		markdownComponent?.unload();
		markdownComponent = null;
		if (saveTimer) { clearTimeout(saveTimer); }
		if (previewFrame !== null) {
			cancelAnimationFrame(previewFrame);
			previewFrame = null;
		}
	});

	$: if (notesPreviewEl && markdownComponent) {
		scheduleNotesPreview(parsed.description);
	}
</script>

<hr class="tt-divider" />
<div class="tt-field-group">
	<div class="tt-notes-header">
		<span class="tt-label">Notes</span>
		<div class="tt-notes-toggle">
			<button type="button" class="tt-notes-tab" class:is-active={notesMode === 'preview'} on:click={() => notesMode = 'preview'}>Preview</button>
			<button type="button" class="tt-notes-tab" class:is-active={notesMode === 'edit'} on:click={() => notesMode = 'edit'}>Edit</button>
		</div>
	</div>
	{#if notesMode === 'edit'}
		<textarea
			id="tt-notes"
			class="tt-notes"
			bind:value={notes}
			on:input={() => saveNotesDebounced(notes)}
			placeholder="Add notes…"
			rows="8"
		></textarea>
	{:else}
		<!-- svelte-ignore a11y-click-events-have-key-events -->
		<div class="tt-notes-preview" bind:this={notesPreviewEl} on:click={() => notesMode = 'edit'} role="button" tabindex="0"></div>
	{/if}
</div>

<!-- Edit shows the whole body, updates included, so the list would repeat it. -->
{#if notesMode === 'preview'}
	<div class="tt-field-group tt-updates">
		<span class="tt-label">{t('detail.updates')}</span>
		<div class="tt-update-add">
			<textarea
				class="tt-update-draft"
				rows="2"
				bind:value={draft}
				on:keydown={onDraftKeydown}
				placeholder={t('detail.updatePlaceholder')}
				aria-label={t('detail.addUpdate')}
			></textarea>
			<button type="button" class="tt-btn tt-btn-sm" disabled={adding || !draft.trim()} on:click={addUpdate}>{t('detail.addUpdate')}</button>
		</div>
		{#if shown.length}
			<ul class="tt-update-list">
				{#each shown as update}
					<TaskUpdateItem {update} {today} {renderMarkdown} sourcePath={task.path} />
				{/each}
			</ul>
		{/if}
		{#if parsed.updates.length > FEW}
			<button type="button" class="tt-btn tt-btn-sm tt-updates-more" on:click={() => showAll = !showAll}>
				{showAll ? t('detail.showFewerUpdates') : t('detail.showAllUpdates', { count: parsed.updates.length })}
			</button>
		{/if}
	</div>
{/if}

<style>
	/* .tt-divider, .tt-label, .tt-field-group are plugin-global (styles.css). */

	.tt-notes-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}

	.tt-notes-toggle {
		display: flex;
		gap: 2px;
		background: var(--background-modifier-border);
		border-radius: calc(var(--button-radius, var(--radius-m, 8px)) - 2px);
		padding: 2px;
	}

	.tt-notes-tab {
		padding: 3px 10px;
		border: none;
		border-radius: var(--radius-s, 4px);
		background: transparent;
		color: var(--text-muted);
		font-size: 0.72rem;
		font-weight: 600;
		cursor: pointer;
	}

	.tt-notes-tab.is-active {
		background: var(--background-primary);
		color: var(--text-normal);
	}

	.tt-notes {
		width: 100%;
		box-sizing: border-box;
		font-size: 0.88rem;
		padding: var(--size-4-2, 8px);
		border-radius: var(--input-radius, var(--radius-m, 8px));
		border: var(--input-border-width, var(--border-width, 1px)) solid var(--background-modifier-border);
		background: var(--background-modifier-form-field);
		color: var(--text-normal);
		resize: vertical;
		font-family: var(--font-text);
		min-height: 160px;
		max-height: 320px;
		overflow-y: auto;
		caret-color: var(--caret-color, var(--interactive-accent));
	}

	.tt-updates {
		align-items: stretch;
		margin-top: var(--tt-space-3, 12px);
	}

	.tt-updates-more {
		align-self: flex-start;
	}

	.tt-update-add {
		display: flex;
		align-items: flex-end;
		gap: 8px;
	}

	.tt-update-draft {
		flex: 1;
		min-width: 0;
		resize: vertical;
		font-family: var(--font-text);
		font-size: 0.88rem;
		background: var(--background-modifier-form-field);
	}

	.tt-update-list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 10px;
	}

	.tt-notes:focus {
		outline: none;
		border-color: var(--interactive-accent);
	}

	.tt-notes-preview {
		padding: var(--size-4-3, 12px);
		min-height: 160px;
		max-height: 320px;
		overflow-y: auto;
		border: var(--border-width, 1px) solid var(--background-modifier-border);
		border-radius: var(--input-radius, var(--radius-m, 8px));
		background: var(--background-primary-alt, var(--background-secondary));
		font-size: 0.88rem;
	}

	.tt-notes-preview :global(.tt-notes-empty) {
		color: var(--text-faint);
		font-style: italic;
	}
</style>
