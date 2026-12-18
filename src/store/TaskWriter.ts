import { Notice, TFile, normalizePath, type App } from 'obsidian';
import { get, type Writable } from 'svelte/store';
import type TTasksPlugin from '../main';
import type { Task, TaskCreateInput } from '../types';
import { getUniqueTaskPath, sanitizeDependsOnPaths } from './taskCreateGuards';
import { ChecklistSyncService } from './ChecklistSyncService';
import { repinToDueDate } from '../repeat/presets';
import { repeatCalendarFromHolidays } from '../repeat/types';
import { splitHolidayCalendar } from '../settings/holidays';
import { localDateString, toCalendarDate } from '../utils/dateUtils';
import { statusFlags } from '../utils/taskClosed';
import { t } from '../i18n';
import { computeStatusChanged, computeCompletedOnStatusChange, computeStartOnStatusChange } from './statusChanged';
import { decideCompletion, nextStartFor } from './completeTask';
import { buildDuplicateInput } from './taskDuplicate';
import { notesForNextInstance } from './recurrenceNotes';
import { appendHistory, statusHistoryLine } from './historyLines';
import { addTaskUpdate, minuteStamp } from '../utils/taskUpdates';
import { HISTORY_MAX_ENTRIES } from '../constants';
import { deleteFileSafely, buildDeleteDeps } from '../integration/safeDelete';
import { buildAliasedLink } from '../integration/relationshipLink';
import { stripMdExt } from '../utils/pathUtils';
import { buildRestoreInput } from './taskRestore';
import { isParkedStatus } from '../schema/fieldVisibility';
import { linkReferencesTaskPath } from './relationshipLinkMatch';
import { syncCompletionToSource } from '../integration/completionSync';
import { mutateLinkArray } from '../utils/arrayUtils';
import { isPathOpenInMarkdownEditor } from '../views/openFileLeaves';
import { UPDATABLE_TASK_FIELDS, fmKey } from '../schema/taskPersistence';
import { writeStoredField } from '../schema/taskCodec';
import { serializeNewTaskFrontmatter } from '../schema/taskCodec';

export class TaskWriter {
	private plugin: TTasksPlugin;
	private tasks: Writable<Task[]>;
	private folderPath: string;
	private getTaskByPath: (path: string) => Task | undefined;
	private canWrite: () => boolean;
	private lastBlockedNotice = 0;
	/** Parent-checklist ↔ child-status sync (AR-4). */
	readonly checklistSync: ChecklistSyncService;

	constructor(
		plugin: TTasksPlugin,
		tasks: Writable<Task[]>,
		folderPath: string,
		getTaskByPath: (path: string) => Task | undefined,
		canWrite: () => boolean = () => true,
	) {
		this.plugin = plugin;
		this.tasks = tasks;
		this.folderPath = folderPath;
		this.getTaskByPath = getTaskByPath;
		this.canWrite = canWrite;
		this.checklistSync = new ChecklistSyncService({
			app: plugin.app,
			tasks: () => get(this.tasks),
			getTaskByPath,
			statusPolicy: () => plugin.statusPolicy,
			update: (path, updates) => this.update(path, updates),
			completeAndRecur: (task) => this.completeAndRecur(task),
		});
	}

	/**
	 * False while the vault is still in the pre-`ttask_*` format (see
	 * `schemaGuard.ts`): writing then would scatter new-format notes through an
	 * old-format vault. Every public write checks this first.
	 */
	private writesAllowed(): boolean {
		if (this.canWrite()) return true;
		const now = Date.now();
		if (now - this.lastBlockedNotice > 5000) {
			this.lastBlockedNotice = now;
			new Notice('TTasks: editing is paused until the task notes are migrated — see the notice from startup.');
		}
		return false;
	}

	get app(): App { return this.plugin.app; }

	// ── CRUD ────────────────────────────────────────────────────────────────────

	async create(input: TaskCreateInput): Promise<Task> {
		if (!this.writesAllowed()) throw new Error('TTasks: editing is paused until the vault is migrated');
		const unique = getUniqueTaskPath(
			this.folderPath,
			input.name,
			(path) => !!this.app.vault.getAbstractFileByPath(normalizePath(path))
		);

		if (!unique) {
			throw new Error('Unable to allocate a unique task filename after multiple attempts');
		}

		const shortId = unique.shortId;
		const slug = unique.slug;
		const filePath = normalizePath(unique.filePath);

		const today = localDateString();
		const sanitizedDependsOn = sanitizeDependsOnPaths(
			input.depends_on,
			filePath,
			(pathWithoutExt) => {
				const depFile = this.app.vault.getAbstractFileByPath(normalizePath(pathWithoutExt + '.md'));
				return depFile instanceof TFile;
			}
		);

		const policy = this.plugin.statusPolicy;
		const full: Task = {
			...input,
			start_date: computeStartOnStatusChange(undefined, input.status, policy.start, input.start_date, today) ?? input.start_date,
			completed: input.status === policy.completion ? input.completed : null,
			check_back: isParkedStatus(input.status, policy) ? input.check_back ?? null : null,
			depends_on: sanitizedDependsOn,
			id: shortId,
			slug,
			path: filePath,
			blocks: [],
			created: today,
			status_changed: today,
			...statusFlags(input.status, policy),
			is_inbox:    input.area === null,
		};

		const body = full.notes?.trim() ? '\n\n' + full.notes.trim() : '';
		try {
			await this.app.vault.create(filePath, this.buildFrontmatter(full) + body + '\n');
		} catch (error) {
			this.plugin.logError(`create failed for ${filePath}: ${String(error)}`);
			new Notice('TTasks: failed to create task file. Check vault permissions or disk space.');
			throw error;
		}

		return full;
	}

	async update(path: string, incoming: Partial<Task>): Promise<void> {
		if (!this.writesAllowed()) return;
		const normalizedPath = normalizePath(path);
		const file = this.app.vault.getAbstractFileByPath(normalizedPath);
		if (!(file instanceof TFile)) return;
		const currentTask = get(this.tasks).find((task) => task.path === normalizedPath) ?? null;

		// Persisted fields that mirror straight into the in-memory Task on success.
		const writtenFields = UPDATABLE_TASK_FIELDS;

		// Rescheduling the due date of a pinned monthly/yearly rule moves the pin with
		// it, so the schedule follows the new day (RP-1). A caller that sets `repeat`
		// explicitly wins.
		const repinned = 'due_date' in incoming && !('repeat' in incoming) && currentTask?.repeat
			? repinToDueDate(currentTask.repeat, incoming.due_date)
			: null;
		const updates: Partial<Task> =
			repinned && repinned !== currentTask?.repeat ? { ...incoming, repeat: repinned } : incoming;
		// Captured inside processFrontMatter so the optimistic store patch below
		// can reproduce exactly what was persisted without re-reading the file.
		let derivedStatusChanged: string | undefined;
		let derivedHistory: string[] | undefined;
		let derivedCompleted: string | null | undefined;
		let derivedStart: string | undefined;
		let clearsCheckBack = false;

		try {
			await this.app.fileManager.processFrontMatter(file, (fm) => {
				const previousStatus = typeof fm[fmKey('status')] === 'string' ? fm[fmKey('status')] : undefined;
				for (const key of writtenFields) {
					if (key in updates) writeStoredField(fm, key, (updates as Record<string, unknown>)[key]);
				}

				// Write status_changed whenever status actually transitions
				const today = localDateString();
				const changed = computeStatusChanged(
					previousStatus,
					updates.status,
					today,
				);
				if (changed !== undefined) {
					writeStoredField(fm, 'status_changed', changed);
					derivedStatusChanged = changed;
					derivedHistory = appendHistory(
						fm[fmKey('status_history')],
						statusHistoryLine(minuteStamp(), previousStatus, String(updates.status)),
						HISTORY_MAX_ENTRIES,
					);
					writeStoredField(fm, 'status_history', derivedHistory);
				}

				// Work that starts gets a start date, however it was started.
				if (!('start_date' in updates)) {
					const started = computeStartOnStatusChange(
						previousStatus,
						updates.status,
						this.plugin.statusPolicy.start,
						toCalendarDate(fm[fmKey('start_date')]),
						today,
					);
					if (started !== undefined) {
						writeStoredField(fm, 'start_date', started);
						derivedStart = started;
					}
				}

				// Derive the completion date from the status. An explicit `completed`
				// wins over the stamp, but never stays beside an open status.
				const nextCompleted = computeCompletedOnStatusChange(
					previousStatus,
					updates.status,
					this.plugin.statusPolicy.completion,
					today,
				);
				if (nextCompleted === null || (nextCompleted !== undefined && !('completed' in updates))) {
					writeStoredField(fm, 'completed', nextCompleted);
					derivedCompleted = nextCompleted;
				}

				// A check-back date belongs to parked work; picking it up or closing it ends that.
				if (updates.status !== undefined && !isParkedStatus(updates.status, this.plugin.statusPolicy)) {
					writeStoredField(fm, 'check_back', null);
					clearsCheckBack = true;
				}
			});
		} catch (error) {
			this.plugin.logError(`update failed for ${normalizedPath}: ${String(error)}`);
			new Notice('TTasks: failed to update task file. Check vault permissions or disk space.');
			return;
		}

		// Optimistically merge the write into the in-memory store so every view
		// reflects it immediately, instead of waiting for the metadataCache
		// 'changed' event (which can be delayed, debounced, or skipped when
		// processFrontMatter produces no textual change). The event-driven
		// rescan later reconciles from the file as the source of truth.
		this.applyOptimisticUpdate(normalizedPath, updates, writtenFields, derivedStatusChanged, derivedCompleted, derivedStart, clearsCheckBack, derivedHistory);

		if (currentTask && typeof updates.status === 'string') {
			const completionStatus = this.plugin.statusPolicy.completion;
			try {
				await syncCompletionToSource(
					{ ...currentTask, status: updates.status },
					this.app,
					completionStatus,
					{
						resolver: (wikilinkPath, normalizedTaskPath, sourceFilePath) => {
							const resolved = this.app.metadataCache.getFirstLinkpathDest(wikilinkPath, sourceFilePath);
							if (!resolved?.path) return false;
							return stripMdExt(normalizePath(resolved.path)) === normalizedTaskPath;
						},
					},
				);
			} catch (error) {
				this.plugin.logError(`syncCompletionToSource failed for ${normalizedPath}: ${String(error)}`);
			}
		}
	}

	/**
	 * Merge a just-persisted update into the in-memory `tasks` writable and
	 * recompute the derived fields (`is_complete`, `is_inbox`) the same way
	 * `TaskStore.fileToTask` does, so views update without a metadata rescan.
	 */
	private applyOptimisticUpdate(
		normalizedPath: string,
		updates: Partial<Task>,
		writtenFields: readonly (keyof Task)[],
		derivedStatusChanged: string | undefined,
		derivedCompleted: string | null | undefined,
		derivedStart: string | undefined,
		clearsCheckBack: boolean,
		derivedHistory: string[] | undefined,
	): void {
		this.tasks.update((tasks) => {
			const idx = tasks.findIndex((task) => task.path === normalizedPath);
			if (idx === -1) return tasks;

			const previous = tasks[idx];
			const next: Task = { ...previous };
			// Alias as an index-signature record so we can copy the written fields
			// by key; mutating the alias mutates `next` (same object reference).
			// Same double-cast idiom used by getFieldValue in query/engine.ts.
			const nextRecord = next as unknown as Record<string, unknown>;
			const updateRecord = updates as Record<string, unknown>;
			for (const key of writtenFields) {
				if (key in updates) {
					nextRecord[key] = updateRecord[key] ?? null;
				}
			}
			if (derivedStatusChanged !== undefined) next.status_changed = derivedStatusChanged;
			if (derivedCompleted !== undefined) next.completed = derivedCompleted;

			if (derivedStart !== undefined) next.start_date = derivedStart;
			if (clearsCheckBack) next.check_back = null;
			if (derivedHistory !== undefined) next.status_history = derivedHistory;

			Object.assign(next, statusFlags(next.status, this.plugin.statusPolicy));
			next.is_inbox = next.area === null;

			const copy = tasks.slice();
			copy[idx] = next;
			return copy;
		});
	}

	/**
	 * Replace a note's body, verbatim. Checklist lines are content: no caller
	 * turns them into tasks (CLI-8). A line that already links a task still
	 * syncs that task's status to its box.
	 */
	async updateNotes(path: string, notes: string): Promise<string> {
		if (!this.writesAllowed()) return notes;
		const file = this.app.vault.getAbstractFileByPath(normalizePath(path));
		if (!(file instanceof TFile)) return notes;

		if (this.isFileOpenInEditor(file)) {
			await new Promise(resolve => setTimeout(resolve, 100));
		}

		await this.app.vault.process(file, (content) => {
			const fmEnd = content.indexOf('\n---', 3);
			const frontmatter = fmEnd >= 0 ? content.substring(0, fmEnd + 4) : content;
			return frontmatter + (notes ? '\n\n' + notes : '') + '\n';
		});

		await this.checklistSync.syncChildrenFromParent(path, notes);
		return notes;
	}

	/**
	 * Add a dated update to the note as it is on disk, so text that another device
	 * or an open editor wrote since isn't lost. Returns the new body, or null when
	 * nothing was written.
	 */
	async addTaskUpdate(path: string, text: string): Promise<string | null> {
		if (!this.writesAllowed()) return null;
		const file = this.app.vault.getAbstractFileByPath(normalizePath(path));
		if (!(file instanceof TFile) || !text.trim()) return null;
		let body = '';
		try {
			await this.app.vault.process(file, (content) => {
				const fmEnd = content.indexOf('\n---', 3);
				const split = fmEnd >= 0 ? fmEnd + 4 : 0;
				body = addTaskUpdate(content.slice(split).trim(), text, minuteStamp());
				return `${content.slice(0, split)}${split ? '\n\n' : ''}${body}\n`;
			});
		} catch (error) {
			this.plugin.logError(`addTaskUpdate failed for ${path}: ${String(error)}`);
			new Notice(t('detail.updateFailed'));
			return null;
		}
		await this.checklistSync.syncChildrenFromParent(path, body);
		return body;
	}

	async delete(path: string, options?: { prompt?: boolean }): Promise<void> {
		if (!this.writesAllowed()) return;
		const file = this.app.vault.getAbstractFileByPath(normalizePath(path));
		if (!(file instanceof TFile)) return;

		const fileManager = this.app.fileManager as typeof this.app.fileManager & {
			promptForDeletion?: (file: TFile) => Promise<void> | void;
			trashFile?: (file: TFile) => Promise<void> | void;
		};

		await deleteFileSafely(
			file,
			buildDeleteDeps(fileManager, (f) => this.app.vault.delete(f)),
			{ prompt: options?.prompt ?? false }
		);
	}

	// ── Dependency mutations ────────────────────────────────────────────────────

	async addDependency(taskPath: string, depPathWithoutExt: string): Promise<void> {
		if (!this.writesAllowed()) return;
		const file = this.app.vault.getAbstractFileByPath(normalizePath(taskPath));
		if (!(file instanceof TFile)) return;
		const selfClean = taskPath.replace(/\.md$/, '');
		if (depPathWithoutExt === selfClean) return;

		const depFile = this.app.vault.getAbstractFileByPath(normalizePath(depPathWithoutExt + '.md'));
		if (!(depFile instanceof TFile)) return;

		const depName = this.getTaskByPath(depPathWithoutExt)?.name ?? null;
		const depLink = this.buildAliasedTaskLink(depPathWithoutExt, depName, file.path);

		await this.app.fileManager.processFrontMatter(file, (fm) => {
			const current = this.extractLinkStrings(fm[fmKey('depends_on')]);
			const already = current.some((v) => this.linkTargetsPath(v, depPathWithoutExt, file.path));
			if (!already) writeStoredField(fm, 'depends_on', mutateLinkArray(current, [depLink], []));
		});

	}

	async removeDependency(taskPath: string, depPathWithoutExt: string): Promise<void> {
		if (!this.writesAllowed()) return;
		const file = this.app.vault.getAbstractFileByPath(normalizePath(taskPath));
		if (!(file instanceof TFile)) return;

		await this.app.fileManager.processFrontMatter(file, (fm) => {
			const current = this.extractLinkStrings(fm[fmKey('depends_on')]);
			const remove = current.filter((v) => this.linkTargetsPath(v, depPathWithoutExt, file.path));
			writeStoredField(fm, 'depends_on', mutateLinkArray(current, [], remove));
		});
	}

	async updateParentTask(taskPath: string, parentPath: string | null): Promise<void> {
		if (!this.writesAllowed()) return;
		const file = this.app.vault.getAbstractFileByPath(normalizePath(taskPath));
		if (!(file instanceof TFile)) return;

		await this.app.fileManager.processFrontMatter(file, (fm) => {
			if (!parentPath) {
				writeStoredField(fm, 'parent_task', null);
				return;
			}
			const name = this.getTaskByPath(parentPath)?.name ?? null;
			writeStoredField(fm, 'parent_task', this.buildAliasedTaskLink(parentPath, name, file.path));
		});
	}

	// ── Higher-level operations ────────────────────────────────────────────────

	/**
	 * Routes a status change through the recurrence-aware completion helper when
	 * the target status is the completion status; otherwise a plain status update.
	 * Used by kanban drag / mobile select and the Detail status dropdown so those
	 * paths recur (and stamp the completion date) like the Mark-complete button.
	 */
	async setStatus(task: Task, newStatus: string): Promise<void> {
		const completionStatus = this.plugin.statusPolicy.completion;
		if (newStatus === completionStatus) {
			await this.completeAndRecur(task);
			return;
		}
		await this.update(task.path, { status: newStatus });
	}

	/**
	 * Complete `task`, spawning a repeating task's next instance (returned).
	 * `completedOn` is when the work was really finished; default today. A task
	 * that is already complete is left alone: its date is when it was finished,
	 * not when its box was last ticked.
	 */
	async completeAndRecur(task: Task, completedOn?: string): Promise<Task | null> {
		if (!this.writesAllowed()) return null;
		if (task.is_complete) return null;
		const today = localDateString();
		const completionStatus = this.plugin.statusPolicy.completion;

		const { holidays, recurringHolidays } = splitHolidayCalendar(this.plugin.settings.holidays);
		const decision = decideCompletion(task, {
			completionStatus,
			completedOn: completedOn ?? today,
			allTasks: get(this.tasks),
			calendar: repeatCalendarFromHolidays(holidays, recurringHolidays),
		});

		await this.update(task.path, decision.updates);

		if (decision.kind !== 'complete-and-recur') return null;

		const nextDue   = decision.nextDue;
		const nextStart = nextStartFor(task, nextDue, completedOn ?? today);
		const firstStatus = this.plugin.statusPolicy.initial;

		const nextInput: TaskCreateInput = {
			type:            task.type,
			name:            task.name,
			area:            task.area,
			status:          firstStatus,
			priority:        task.priority,
			labels:          [...task.labels],
			parent_task:     task.parent_task,
			depends_on:      [],
			blocked_reason:  '',
			assigned_to:     task.assigned_to,
			source:          task.source,
			start_date:      nextStart,
			due_date:        nextDue,
			due_time:        task.due_time,
			estimated_days:  task.estimated_days,
			created:         today,
			completed:       null,
			notes:           notesForNextInstance(task.notes ?? ''),
			// The rule is inherited as-is (its pinned day included, so a clamped Feb 28
			// doesn't become the new pin — RP-1), with `count` already decremented.
			repeat:          decision.nextRule,
			repeat_of:       task.path,
		};

		return this.create(nextInput);
	}

	async duplicate(path: string): Promise<Task | null> {
		if (!this.writesAllowed()) return null;
		const task = this.getTaskByPath(normalizePath(path));
		if (!task) return null;

		const today = localDateString();
		const firstStatus = this.plugin.statusPolicy.initial;
		const input = buildDuplicateInput(task, today, firstStatus);
		return this.create(input);
	}

	async restore(path: string): Promise<void> {
		if (!this.writesAllowed()) return;
		const task = this.getTaskByPath(normalizePath(path));
		if (!task) return;

		const firstStatus = this.plugin.statusPolicy.initial;
		const restoreInput = buildRestoreInput(firstStatus);
		await this.update(path, restoreInput);
	}

	// ── Helpers ─────────────────────────────────────────────────────────────────

	private isFileOpenInEditor(file: TFile): boolean {
		return isPathOpenInMarkdownEditor(this.app.workspace, file.path);
	}

	private extractLinkStrings(value: unknown): string[] {
		if (!Array.isArray(value)) return [];
		return value.filter((entry): entry is string => typeof entry === 'string');
	}

	private linkTargetsPath(rawValue: unknown, targetPathWithoutExt: string, sourcePath: string): boolean {
		return linkReferencesTaskPath({
			rawValue,
			targetPathWithoutExt,
			sourcePath,
			resolveLinkpathDest: (linkpath, source) => {
				const resolved = this.app.metadataCache.getFirstLinkpathDest(linkpath, source);
				return resolved?.path ?? null;
			},
		});
	}

	private buildFrontmatter(task: Task): string {
		return buildTaskFrontmatter(task, (p) => this.resolveNameForPath(p));
	}

	private buildAliasedTaskLink(pathWithoutExt: string, alias: string | null, sourcePath: string): string {
		const cleanPath = stripMdExt(pathWithoutExt);
		return buildAliasedLink({
			targetPathWithoutExt: cleanPath,
			alias,
			sourcePath,
			resolveFile: (path) => {
				const resolved = this.app.vault.getAbstractFileByPath(normalizePath(path));
				return resolved instanceof TFile ? resolved : null;
			},
			generateMarkdownLink: (file, src, subpath, linkAlias) => this.app.fileManager.generateMarkdownLink(file, src, subpath, linkAlias),
		});
	}

	/**
	 * The task's name, or `null` when the store doesn't know the path. Callers
	 * pass the result straight to `buildAliasedTaskLink`, which writes an
	 * un-aliased `[[path]]` for `null` rather than deriving a title from the
	 * filename.
	 */
	private resolveNameForPath(pathWithoutExt: string): string | null {
		return this.getTaskByPath(pathWithoutExt)?.name ?? null;
	}
}

// ---------------------------------------------------------------------------
// Pure helpers — exported for testing
// ---------------------------------------------------------------------------

/** Moved to `completeTask.ts` (pure) so the CLI's dry-run can use it; re-exported for existing callers. */
export { nextStartFor };

export function buildTaskFrontmatter(task: Task, resolveName: (pathWithoutExt: string) => string | null): string {
	return serializeNewTaskFrontmatter(task, resolveName);
}
