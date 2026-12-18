import { fmKey } from '../schema/taskPersistence';
import { readStoredFields, writeStoredField } from '../schema/taskCodec';
import { deriveBlocks } from './deriveBlocks';
import { assessVault, schemaNotice, type VaultSchemaState } from './schemaGuard';
import { Notice, TFile, normalizePath } from 'obsidian';
import { get, writable, type Writable } from 'svelte/store';
import type TTasksPlugin from '../main';
import type { Task, TaskCreateInput } from '../types';
import { ensureMdExt, splitTaskBasename, taskIdFromPath } from '../utils/pathUtils';
import { normalizeRefPath, type TaskRef } from '../utils/taskRef';
import { toFrontmatterScalar, toFrontmatterString } from '../utils/frontmatterValue';
import { parseWikiLink } from '../utils/wikiLink';
import { ensureFolderPath } from '../utils/vaultSafe';
import { seedGraphTestData } from './graphSandboxSeeder';
import { TaskWriter } from './TaskWriter';
import { TaskMigrations, type MigratableField } from './TaskMigrations';
import { TaskRelationships } from './TaskRelationships';
import { TaskStoreSyncQueue } from './TaskStoreSyncQueue';
import { statusFlags } from '../utils/taskClosed';

export class TaskStore {
	private readonly rawTasks: Writable<Task[]> = writable([]);
	/**
	 * Every write passes through `deriveBlocks`, so `task.blocks` (the reverse index
	 * of `depends_on`) is always consistent with the tasks held — nothing reads it
	 * from disk (MD-3).
	 */
	readonly tasks: Writable<Task[]> = {
		subscribe: this.rawTasks.subscribe,
		set: (next) => this.rawTasks.set(deriveBlocks(next)),
		update: (fn) => this.rawTasks.update((current) => deriveBlocks(fn(current))),
	};
	private taskMap: Map<string, Task> = new Map();

	private plugin: TTasksPlugin;
	private writer: TaskWriter;
	readonly migrations: TaskMigrations;
	readonly relationships: TaskRelationships;
	private syncQueue: TaskStoreSyncQueue<TFile>;

	constructor(plugin: TTasksPlugin) {
		this.plugin = plugin;
		this.tasks.subscribe((tasks) => {
			this.taskMap = new Map(tasks.map((task) => [normalizePath(task.path), task]));
		});
		this.writer = new TaskWriter(plugin, this.tasks, this.folderPath, (path) => this.getByPath(path), () => !this.writesBlocked);
		this.migrations = new TaskMigrations(plugin);
		this.relationships = new TaskRelationships(plugin);
		this.syncQueue = new TaskStoreSyncQueue({
			shouldTrackPath: (path, extension) => path.startsWith(this.folderPath + '/') && extension === 'md',
			resolveFileByPath: (path) => {
				const file = this.app.vault.getAbstractFileByPath(path);
				if (!(file instanceof TFile)) return null;
				return file;
			},
			parseFile: (file) => this.fileToTask(file),
			applyParsedTasks: (parsed) => this.applyParsedTasks(parsed),
			onTaskParsed: (task) => this.writer.checklistSync.syncParentFromChild(task),
			log: (message) => this.plugin.log(message),
		});
	}

	get app() { return this.plugin.app; }

	// ── Schema guard (cutover tripwire) ─────────────────────────────────────────

	private schemaState: VaultSchemaState = { kind: 'ok' };
	private notifiedSchemaKind: VaultSchemaState['kind'] = 'ok';

	/** True while the tasks folder holds only pre-`ttask_*` notes — see `schemaGuard.ts`. */
	get writesBlocked(): boolean {
		return this.schemaState.kind === 'unmigrated';
	}

	get vaultSchema(): VaultSchemaState {
		return this.schemaState;
	}

	private assessSchema(files: TFile[]): void {
		this.schemaState = assessVault(files.map((f) => this.app.metadataCache.getFileCache(f)?.frontmatter));
		if (this.schemaState.kind === this.notifiedSchemaKind) return;
		this.notifiedSchemaKind = this.schemaState.kind;
		const message = schemaNotice(this.schemaState);
		if (!message) return;
		this.plugin.logError(message);
		// Unmigrated stays up until dismissed: it explains an empty board.
		new Notice(message, this.schemaState.kind === 'unmigrated' ? 0 : 15000);
	}

	get folderPath(): string {
		return normalizePath(this.plugin.settings.tasksFolder);
	}

	getByPath(path: string): Task | undefined {
		const normalized = normalizePath(path.endsWith('.md') ? path : `${path}.md`);
		return this.taskMap.get(normalized);
	}

	/**
	 * Resolves once the store holds the task at `path`, or after `timeoutMs`
	 * without it. A created note reaches the store with the metadata cache, a
	 * moment after the write; code that writes links to it next needs its name.
	 */
	whenLoaded(path: string, timeoutMs = 2000): Promise<void> {
		return new Promise((resolve) => {
			let unsubscribe: (() => void) | null = null;
			let settled = false;
			const finish = () => {
				if (settled) return;
				settled = true;
				window.clearTimeout(timer);
				unsubscribe?.();
				resolve();
			};
			const timer = window.setTimeout(finish, timeoutMs);
			unsubscribe = this.tasks.subscribe((tasks) => {
				if (tasks.some((task) => task.path === path)) finish();
			});
			// `subscribe` calls back at once, before it has returned its unsubscriber.
			if (settled) unsubscribe();
		});
	}

	getAll(): Task[] {
		return get(this.tasks);
	}

	/**
	 * Resolve a stored link to a `TaskRef`. Prefer this over `getByPath` when the
	 * result is going to be displayed: it makes the unresolvable case an explicit
	 * variant instead of an `undefined` a call site can forget to handle. Returns
	 * `null` only for an absent link.
	 */
	resolveRef(pathLike: string | null | undefined): TaskRef | null {
		const normalized = normalizeRefPath(pathLike);
		if (!normalized) return null;
		const task = this.getByPath(normalized);
		return task
			? { kind: 'task', path: task.path, task }
			: { kind: 'missing', path: normalized, id: taskIdFromPath(normalized) };
	}

	// ── Load ────────────────────────────────────────────────────────────────────

	async load(): Promise<void> {
		const startedAt = Date.now();
		const folder = this.app.vault.getFolderByPath(this.folderPath);
		if (!folder) {
			this.plugin.logError(`folder not found — "${this.folderPath}"`);
			this.tasks.set([]);
			return;
		}

		const files = folder.children.filter(
			(f): f is TFile => f instanceof TFile && f.extension === 'md'
		);

		this.plugin.log(`found ${files.length} file(s) in ${this.folderPath}`);
		this.assessSchema(files);

		const loaded = (await Promise.all(files.map(f => this.fileToTask(f))))
			.filter((t): t is Task => t !== null);

		this.plugin.log(`loaded ${loaded.length} task(s) in ${Date.now() - startedAt}ms`);
		this.tasks.set(loaded);
	}

	// ── Watchers ─────────────────────────────────────────────────────────────

	private applyParsedTasks(parsed: Task[]): void {
		this.tasks.update((all) => {
			const next = [...all];
			const indexByPath = new Map(next.map((task, idx) => [task.path, idx]));

			for (const task of parsed) {
				const existingIdx = indexByPath.get(task.path);
				if (existingIdx === undefined) {
					next.push(task);
					indexByPath.set(task.path, next.length - 1);
				} else {
					next[existingIdx] = task;
				}
			}

			return next;
		});
	}

	register(): void {
		this.plugin.register(() => {
			this.syncQueue.dispose();
		});

		this.plugin.registerEvent(
			this.app.metadataCache.on('changed', (file) => {
				this.syncQueue.queueFile(file);
			})
		);

		this.plugin.registerEvent(
			this.app.vault.on('delete', (file) => {
				if (!(file instanceof TFile)) return;
				if (!file.path.startsWith(this.folderPath + '/')) return;
				this.syncQueue.dropPath(file.path);
				this.tasks.update(all => all.filter(t => t.path !== file.path));
				void this.removeRelationshipReferences(file.path).catch((err: unknown) => this.plugin.logError(`removeRelationshipReferences failed: ${String(err)}`));
			})
		);

		this.plugin.registerEvent(
			this.app.vault.on('rename', (file, oldPath) => {
				if (!(file instanceof TFile)) return;
				this.syncQueue.dropPath(oldPath);
				this.tasks.update(all => all.filter(t => t.path !== oldPath));
				if (file.path.startsWith(this.folderPath + '/')) {
					this.syncQueue.queueFile(file);
				}
				// Update relationship references (depends_on, blocks, parent_task)
				// in other tasks that pointed to the old path.
				if (oldPath.startsWith(this.folderPath + '/')) {
					void this.rewriteRelationshipReferences(oldPath, file.path).catch((err: unknown) => this.plugin.logError(`rewriteRelationshipReferences failed: ${String(err)}`));
				}
			})
		);
	}

	// ── CRUD (delegated to TaskWriter) ──────────────────────────────────────────

	async create(input: TaskCreateInput): Promise<Task> {
		return this.writer.create(input);
	}

	async update(path: string, updates: Partial<Task>): Promise<void> {
		const previousName = this.getByPath(path)?.name;
		await this.writer.update(path, updates);
		// A rename leaves `[[path|Old name]]` on every inbound link; refresh the
		// aliases once the write has landed (the optimistic patch shows it did).
		const task = this.getByPath(path);
		if (previousName !== undefined && task && task.name !== previousName) {
			void this.relationships.rewriteRelationshipAliases(task.path, task.name)
				.catch((err: unknown) => this.plugin.logError(`rewriteRelationshipAliases failed: ${String(err)}`));
		}
	}

	async updateNotes(path: string, notes: string): Promise<string> {
		return this.writer.updateNotes(path, notes);
	}

	async addTaskUpdate(path: string, text: string): Promise<string | null> {
		return this.writer.addTaskUpdate(path, text);
	}

	async delete(path: string, options?: { prompt?: boolean }): Promise<void> {
		return this.writer.delete(path, options);
	}

	// ── Dependency mutations (delegated to TaskWriter) ──────────────────────────

	async addDependency(taskPath: string, depPathWithoutExt: string): Promise<void> {
		return this.writer.addDependency(taskPath, depPathWithoutExt);
	}

	async removeDependency(taskPath: string, depPathWithoutExt: string): Promise<void> {
		return this.writer.removeDependency(taskPath, depPathWithoutExt);
	}

	async updateParentTask(taskPath: string, parentPath: string | null): Promise<void> {
		return this.writer.updateParentTask(taskPath, parentPath);
	}

	// ── Higher-level operations (delegated to TaskWriter) ────────────────────────

	async completeAndRecur(task: Task, completedOn?: string): Promise<Task | null> {
		return this.writer.completeAndRecur(task, completedOn);
	}

	async setStatus(task: Task, newStatus: string): Promise<void> {
		return this.writer.setStatus(task, newStatus);
	}

	async duplicate(path: string): Promise<Task | null> {
		return this.writer.duplicate(path);
	}

	async restore(path: string): Promise<void> {
		return this.writer.restore(path);
	}

	/**
	 * Convert a task to a project by flipping its `type` field.
	 * Clears `task_type` (a task-only field) as part of the conversion.
	 */
	async convertToProject(path: string): Promise<void> {
		if (this.writesBlocked) return;
		const file = this.app.vault.getAbstractFileByPath(normalizePath(path));
		if (!(file instanceof TFile)) return;

		await this.app.fileManager.processFrontMatter(file, (fm) => {
			fm[fmKey('type')] = 'project';
			writeStoredField(fm, 'labels', []);
		});
	}

	async openDetail(path: string): Promise<void> {
		this.plugin.activeTaskPath.set(path);
		// Reveal only the board + detail; openBoard() would also pop the rail
		// sidebar open, which is intrusive on every task click.
		await this.plugin.revealBoardLeaf();
		await this.plugin.openDetailPane();
	}

	async openFile(path: string): Promise<void> {
		const file = this.app.vault.getAbstractFileByPath(normalizePath(path));
		if (!(file instanceof TFile)) return;
		await this.app.workspace.getLeaf('tab').openFile(file);
	}

	// ── Relationship maintenance (delegated to TaskRelationships) ───────────────

	private rewriteRelationshipReferences(oldPath: string, newPath: string): Promise<void> {
		return this.relationships.rewriteRelationshipReferences(oldPath, newPath);
	}

	private removeRelationshipReferences(deletedPath: string): Promise<void> {
		return this.relationships.removeRelationshipReferences(deletedPath);
	}

	// ── Bulk operations (delegated) ──────────────────────────────────────────────


	async migrateFieldValues(field: MigratableField, mappings: Record<string, string | null>): Promise<number> {
		if (this.writesBlocked) return 0;
		return this.migrations.migrateFieldValues(field, mappings);
	}



	async migrateStatuses(validStatuses: string[]): Promise<number> {
		if (this.writesBlocked) return 0;
		return this.migrations.migrateStatuses(validStatuses);
	}

	async seedGraphTestData(): Promise<{ created: number; skipped: boolean }> {
		return seedGraphTestData({
			create: (input) => this.create(input),
			addDependency: (taskPath, depPathWithoutExt) => this.addDependency(taskPath, depPathWithoutExt),
			load: () => this.load(),
			getAll: () => get(this.tasks),
			ensureFolder: () => this.ensureFolderPathExists(this.folderPath),
			settings: this.plugin.settings,
			notice: (message) => { new Notice(message); },
		});
	}

	// ── Parsing ─────────────────────────────────────────────────────────────────

	private async fileToTask(file: TFile): Promise<Task | null> {
		const cache = this.app.metadataCache.getFileCache(file);
		const fm = cache?.frontmatter;
		// Coerce before the presence check: a List-typed `name` arrives as
		// ['Ship it'], which is truthy but not a usable title.
		const name = toFrontmatterString(toFrontmatterScalar(fm?.[fmKey('name')]));
		if (!fm || name === '') {
			// One line per file on a cold vault — a breadcrumb, not a failure.
			this.plugin.log(`skipping ${file.name} — cache not ready yet`);
			return null;
		}

		const { id, slug } = splitTaskBasename(file.basename);

		const content = await this.app.vault.cachedRead(file);
		const fmEndOffset = cache?.frontmatterPosition?.end?.offset;
		const notes = this.extractNotes(content, fmEndOffset);

		const policy = this.plugin.statusPolicy;
		const stored = readStoredFields(fm, {
			statuses: policy.all,
			initialStatus: policy.initial,
			resolveLink: (raw) => this.resolveWikiLinkPath(raw, file.path),
		});

		return {
			...stored,
			// `name` was validated above; `readStoredFields` returns the same coerced value.
			name,
			id, slug,
			path: file.path,
			blocks: [], // derived by `deriveBlocks` when the task enters the store
			notes,
			...statusFlags(stored.status, policy),
			is_inbox:    stored.area === null,
		};
	}

	private extractNotes(content: string, fmEndOffset?: number): string {
		if (fmEndOffset !== undefined && fmEndOffset > 0) {
			// Use the cache's exact frontmatter boundary when available
			return content.substring(fmEndOffset).trim();
		}
		// Fallback: manual scan for closing ---
		const fmEnd = content.indexOf('\n---', 3);
		if (fmEnd < 0) return '';
		return content.substring(fmEnd + 4).trim();
	}

	private resolveWikiLinkPath(raw: unknown, sourcePath: string): string | null {
		const linkpath = parseWikiLink(raw);
		if (!linkpath) return null;
		const resolved = this.app.metadataCache.getFirstLinkpathDest(linkpath, sourcePath);
		return resolved ? resolved.path : ensureMdExt(linkpath);
	}

	/**
	 * Resolve a link-list field. A bare scalar is accepted as a one-entry list —
	 * that is what `depends_on` looks like once a user retypes the property to
	 * Text in Obsidian's property settings, and dropping it would silently lose
	 * the relationship.
	 */
	private resolveWikiLinkPaths(raw: unknown, sourcePath: string): string[] {
		const entries: unknown[] = Array.isArray(raw) ? raw : [raw];
		return entries
			.map(v => this.resolveWikiLinkPath(v, sourcePath))
			.filter((v): v is string => v !== null);
	}

	private async ensureFolderPathExists(path: string): Promise<void> {
		await ensureFolderPath(this.app.vault, normalizePath(path));
	}

}
