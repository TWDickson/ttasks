import { EXTRA_FM_KEYS, fmKey } from '../schema/taskPersistence';
import { Notice, TFile, TFolder, normalizePath } from 'obsidian';
import { get } from 'svelte/store';
import type TTasksPlugin from '../main';
import { localDateString } from '../utils/dateUtils';
import { archiveEligible, deriveArchiveFolder, getArchivePath, isArchivedPath } from './archiveUtils';
import { safeRead, ensureFolderPath } from '../utils/vaultSafe';
import { buildRestoreInput } from './taskRestore';
import { ensureMdExt, splitTaskBasename } from '../utils/pathUtils';
import { parseWikiLink } from '../utils/wikiLink';
import { toFrontmatterScalar, toFrontmatterString } from '../utils/frontmatterValue';
import { readStoredFields } from '../schema/taskCodec';
import type { ArchivedTask } from './archivedTask';
import { ARCHIVE_HISTORY_MAX_ENTRIES } from '../constants';

export class ArchiveService {
	constructor(private plugin: TTasksPlugin) {}

	private get app() { return this.plugin.app; }

	get archiveFolder(): string {
		return normalizePath(deriveArchiveFolder(this.plugin.settings.tasksFolder));
	}

	get tasksFolder(): string {
		return normalizePath(this.plugin.settings.tasksFolder);
	}

	isArchived(path: string): boolean {
		return isArchivedPath(normalizePath(path), this.archiveFolder);
	}

	// ── Archive ──────────────────────────────────────────────────────────────

	async archiveTask(path: string, reason: string = 'manual'): Promise<boolean> {
		const file = this.app.vault.getAbstractFileByPath(normalizePath(path));
		if (!(file instanceof TFile)) {
			new Notice('Archive failed: task file not found.');
			return false;
		}

		const readResult = await safeRead(this.app.vault, file);
		if (!readResult.ok) {
			new Notice('Archive failed: could not read task file.');
			return false;
		}

		const archivePath = normalizePath(getArchivePath(this.archiveFolder, file.name));
		const archiveDir = archivePath.substring(0, archivePath.lastIndexOf('/'));

		try {
			await this.ensureFolder(archiveDir);
		} catch (error) {
			this.plugin.logError(`archive ensureFolder failed: ${String(error)}`);
			new Notice('Archive failed: could not create archive folder.');
			return false;
		}

		try {
			await this.app.fileManager.renameFile(file, archivePath);
		} catch (error) {
			this.plugin.logError(`archive move failed: ${String(error)}`);
			new Notice('Archive failed: could not move task file.');
			return false;
		}

		try {
			await this.logArchiveAction(archivePath, 'archived', reason);
		} catch (error) {
			console.warn('TTasks archive logbook write failed — task archived but history not recorded.', error);
		}

		this.plugin.log(`Archived: ${path} → ${archivePath}`);
		return true;
	}

	async archiveEligibleTasks(thresholdDays: number): Promise<number> {
		const today = localDateString();
		const tasks = get(this.plugin.taskStore.tasks);
		const eligible = tasks.filter((t) => archiveEligible(t, thresholdDays, today));

		let count = 0;
		for (const task of eligible) {
			if (await this.archiveTask(task.path, 'auto-scheduled')) {
				count++;
			}
		}

		if (count > 0) {
			new Notice(`TTasks: auto-archived ${count} completed task(s).`);
		}
		return count;
	}

	/**
	 * Every task note in the archive folder, for the Logbook. Reads properties
	 * from the metadata cache only: opening each file for its notes would make
	 * the Logbook slower with every task ever finished.
	 */
	async loadArchivedTasks(): Promise<ArchivedTask[]> {
		const archiveFolder = this.app.vault.getAbstractFileByPath(this.archiveFolder);
		if (!(archiveFolder instanceof TFolder)) return [];

		const results: ArchivedTask[] = [];
		const collect = (folder: TFolder) => {
			for (const child of folder.children) {
				if (child instanceof TFile && child.extension === 'md') {
					const task = this.readArchivedTask(child);
					if (task) results.push(task);
				} else if (child instanceof TFolder) {
					collect(child);
				}
			}
		};
		collect(archiveFolder);
		return results;
	}

	private readArchivedTask(file: TFile): ArchivedTask | null {
		const fm = this.app.metadataCache.getFileCache(file)?.frontmatter;
		const name = toFrontmatterString(toFrontmatterScalar(fm?.[fmKey('name')]));
		if (!fm || name === '') return null;

		const policy = this.plugin.statusPolicy;
		const stored = readStoredFields(fm, {
			statuses: policy.all,
			initialStatus: policy.initial,
			resolveLink: (raw) => {
				const linkpath = parseWikiLink(raw);
				if (!linkpath) return null;
				return this.app.metadataCache.getFirstLinkpathDest(linkpath, file.path)?.path ?? ensureMdExt(linkpath);
			},
		});
		// As written: a status since removed from settings would otherwise read
		// as the initial one, and finished work would say "Active".
		const status = toFrontmatterString(toFrontmatterScalar(fm[fmKey('status')])) || stored.status;
		const cancelled = policy.cancelled !== null && status === policy.cancelled;
		return {
			...stored,
			name,
			status,
			...splitTaskBasename(file.basename),
			path: file.path,
			blocks: [],
			notes: '',
			// Whatever its status, a task in the archive is closed: cancelled, or
			// else finished work.
			is_complete: !cancelled,
			is_cancelled: cancelled,
			is_inbox: false,
			archived: true,
		};
	}

	/** Archive ALL completed tasks regardless of age — used for migration. */
	async archiveAllCompleted(): Promise<number> {
		const tasks = get(this.plugin.taskStore.tasks);
		const completed = tasks.filter((t) => t.is_complete);

		let count = 0;
		for (const task of completed) {
			if (await this.archiveTask(task.path, 'migration')) {
				count++;
			}
		}
		return count;
	}

	// ── Restore ──────────────────────────────────────────────────────────────

	async restoreTask(path: string): Promise<void> {
		const normalized = normalizePath(path);
		if (!this.isArchived(normalized)) return;

		const file = this.app.vault.getAbstractFileByPath(normalized);
		if (!(file instanceof TFile)) return;

		const destPath = normalizePath(`${this.tasksFolder}/${file.name}`);
		try {
			await this.app.fileManager.renameFile(file, destPath);
		} catch (error) {
			this.plugin.logError(`restore move failed: ${String(error)}`);
			new Notice('Restore failed: could not move archived task.');
			return;
		}

		// Reopen the task via TaskWriter so status_changed is stamped and the
		// completion-date clearing (A2) applies — identical to Logbook restore.
		const movedFile = this.app.vault.getAbstractFileByPath(destPath);
		if (movedFile instanceof TFile) {
			const firstStatus = this.plugin.statusPolicy.initial;
			await this.plugin.taskStore.update(destPath, buildRestoreInput(firstStatus));
		}

		try {
			await this.logArchiveAction(destPath, 'restored', 'user');
		} catch (error) {
			console.warn('TTasks restore logbook write failed — task restored but history not recorded.', error);
		}
		this.plugin.log(`Restored: ${path} → ${destPath}`);
	}

	// ── Logbook ───────────────────────────────────────────────────────────────

	/** Appends an archive/restore entry to a task file's archive_history frontmatter field. */
	private async logArchiveAction(
		filePath: string,
		action: 'archived' | 'restored',
		reason: string,
	): Promise<void> {
		const file = this.app.vault.getAbstractFileByPath(normalizePath(filePath));
		if (!(file instanceof TFile)) return;

		const entry = {
			action,
			date: new Date().toISOString(),
			reason,
		};

		await this.app.fileManager.processFrontMatter(file, (fm) => {
			const history: unknown[] = Array.isArray(fm[EXTRA_FM_KEYS.archiveHistory]) ? fm[EXTRA_FM_KEYS.archiveHistory] : [];
			history.push(entry);
			// Cap entries to prevent frontmatter bloat.
			fm[EXTRA_FM_KEYS.archiveHistory] = history.length > ARCHIVE_HISTORY_MAX_ENTRIES
				? history.slice(-ARCHIVE_HISTORY_MAX_ENTRIES)
				: history;
		});
	}

	// ── Helpers ──────────────────────────────────────────────────────────────

	private async ensureFolder(folderPath: string): Promise<void> {
		await ensureFolderPath(this.app.vault, folderPath);
	}
}
