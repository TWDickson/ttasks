import { type App, Modal } from 'obsidian';
import CatchUp from '../components/CatchUp.svelte';
import type { CatchUpHost } from '../components/hosts';

/**
 * Guided catch-up (feedback 2026-12-08): walks slipped, stale and
 * finished-but-never-ticked tasks one at a time. Every choice is staged and
 * nothing is written until Apply, so closing the modal (Esc, the close
 * button, the phone back gesture) abandons the pass without touching a note.
 */
export class CatchUpModal extends Modal {
	private component: CatchUp | null = null;

	constructor(app: App, private readonly host: CatchUpHost, private readonly paths?: string[]) {
		super(app);
	}

	onOpen(): void {
		this.modalEl.addClass('tt-catchup-modal');
		this.component = new CatchUp({
			target: this.contentEl,
			props: {
				host: this.host,
				paths: this.paths,
				onClose: () => this.close(),
			},
		});
	}

	onClose(): void {
		this.component?.$destroy();
		this.component = null;
		this.contentEl.empty();
	}
}
