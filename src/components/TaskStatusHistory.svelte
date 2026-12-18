<script lang="ts">
	import { t } from '../i18n';
	import { formatStamp, readStamp } from '../utils/taskUpdates';

	/** `ttask_status_history`, oldest first. */
	export let history: readonly string[];
	export let today: string;

	$: entries = [...history].reverse().map((line) => {
		const { stamp, rest } = readStamp(line);
		return { when: stamp ? formatStamp(stamp, today) : '', what: rest };
	});
</script>

{#if entries.length}
	<details class="tt-status-history">
		<summary class="tt-label">{t('detail.statusHistory', { count: entries.length })}</summary>
		<ul>
			{#each entries as entry}
				<li>{#if entry.when}<span class="tt-status-history-time">{entry.when}</span>{/if}<span>{entry.what}</span></li>
			{/each}
		</ul>
	</details>
{/if}

<style>
	.tt-status-history {
		margin-top: var(--tt-space-3, 12px);
	}

	summary {
		cursor: pointer;
	}

	ul {
		list-style: none;
		margin: 6px 0 0;
		padding: 0;
		font-size: 0.82rem;
	}

	li {
		display: flex;
		flex-wrap: wrap;
		gap: 0 10px;
		padding: 2px 0;
	}

	.tt-status-history-time {
		color: var(--text-muted);
	}
</style>
