import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TaskStore } from './TaskStore';
import type { Task } from '../types';

function makeTask(overrides: Partial<Task> = {}): Task {
	return {
		id: 'abc123',
		slug: 'task',
		path: 'Tasks/abc123-task.md',
		type: 'task',
		name: 'Default task',
		area: null,
		status: 'Active',
		priority: 'None',
		labels: [],
		parent_task: null,
		depends_on: [],
		blocks: [],
		blocked_reason: '',
		assigned_to: '',
		source: '',
		start_date: null,
		due_date: null,
		due_time: null,
		estimated_days: null,
		created: '2026-04-01',
		completed: null,
		repeat: null,
		notes: '',
		is_complete: false,
		is_inbox: true,
		status_changed: null,
		...overrides,
	};
}

function createStore(): TaskStore {
	const plugin = {
		app: {} as any,
		settings: { tasksFolder: 'Tasks' },
		log: () => undefined,
		logError: () => undefined,
		register: () => undefined,
		registerEvent: () => undefined,
	} as any;
	return new TaskStore(plugin);
}

describe('TaskStore path index', () => {
	it('returns tasks by normalized path after set', () => {
		const store = createStore();
		const task = makeTask({ path: 'Tasks/abc123-task.md' });
		store.tasks.set([task]);

		expect(store.getByPath('Tasks/abc123-task')).toBe(task);
		expect(store.getByPath('Tasks/abc123-task.md')).toBe(task);
	});

	it('returns undefined for unknown paths', () => {
		const store = createStore();
		store.tasks.set([makeTask()]);

		expect(store.getByPath('Tasks/missing')).toBeUndefined();
	});

	it('tracks updated tasks after the store changes', () => {
		const store = createStore();
		store.tasks.set([makeTask({ name: 'Old name' })]);
		const updated = makeTask({ name: 'New name' });
		store.tasks.set([updated]);

		expect(store.getByPath('Tasks/abc123-task')).toBe(updated);
	});

	it('drops removed tasks from the index', () => {
		const store = createStore();
		store.tasks.set([makeTask()]);
		store.tasks.set([]);

		expect(store.getByPath('Tasks/abc123-task')).toBeUndefined();
	});
});

describe('TaskStore derives blocks (MD-3)', () => {
	it('fills blocks on set and keeps them in step through update', () => {
		const store = createStore();
		store.tasks.set([
			makeTask({ path: 'Tasks/a.md' }),
			makeTask({ path: 'Tasks/b.md', depends_on: ['Tasks/a.md'] }),
		]);
		expect(store.getByPath('Tasks/a.md')?.blocks).toEqual(['Tasks/b.md']);

		// Removing the dependency (as a rescan of b would) clears a's reverse index.
		store.tasks.update((all) => all.map((x) => (x.path === 'Tasks/b.md' ? { ...x, depends_on: [] } : x)));
		expect(store.getByPath('Tasks/a.md')?.blocks).toEqual([]);

		// Deleting the dependent does too.
		store.tasks.update((all) => [...all, makeTask({ path: 'Tasks/c.md', depends_on: ['Tasks/a.md'] })]);
		expect(store.getByPath('Tasks/a.md')?.blocks).toEqual(['Tasks/c.md']);
		store.tasks.update((all) => all.filter((x) => x.path !== 'Tasks/c.md'));
		expect(store.getByPath('Tasks/a.md')?.blocks).toEqual([]);
	});
});

describe('TaskStore schema guard', () => {
	function storeWith(frontmatters: Record<string, unknown>[]) {
		const files = frontmatters.map((fm, i) => ({ path: `Tasks/f${i}.md`, fm }));
		const plugin = {
			app: { metadataCache: { getFileCache: (f: { fm: Record<string, unknown> }) => ({ frontmatter: f.fm }) } },
			settings: { tasksFolder: 'Tasks' },
			log: () => undefined,
			logError: () => undefined,
			register: () => undefined,
			registerEvent: () => undefined,
		} as any;
		const store = new TaskStore(plugin);
		(store as unknown as { assessSchema(files: unknown[]): void }).assessSchema(files);
		return store;
	}

	it('blocks writes in a vault the migration script has not touched', () => {
		const store = storeWith([{ type: 'task', name: 'Old' }, { type: 'project', name: 'Old P' }]);
		expect(store.writesBlocked).toBe(true);
		expect(store.vaultSchema).toEqual({ kind: 'unmigrated', legacy: 2 });
	});

	it('allows writes once migrated, even with a stray old-format note', () => {
		const store = storeWith([{ ttask_type: 'task', ttask_name: 'New' }, { type: 'task', name: 'Stray' }]);
		expect(store.writesBlocked).toBe(false);
		expect(store.vaultSchema.kind).toBe('stray-legacy');
		expect(storeWith([{ ttask_type: 'task', ttask_name: 'New' }]).vaultSchema).toEqual({ kind: 'ok' });
	});
});

describe('TaskStore.update rename → alias refresh', () => {
	function storeWithFakeWriter(applies: boolean) {
		const store = createStore();
		store.tasks.set([makeTask({ name: 'Old name' })]);
		(store as any).writer = {
			update: async (path: string, updates: Partial<Task>) => {
				if (!applies) return; // a failed write leaves the store untouched
				store.tasks.update((all) => all.map((t) => (t.path === path ? { ...t, ...updates } : t)));
			},
		};
		const realias = vi.spyOn(store.relationships, 'rewriteRelationshipAliases').mockResolvedValue();
		return { store, realias };
	}

	it('re-aliases inbound links once a rename lands', async () => {
		const { store, realias } = storeWithFakeWriter(true);
		await store.update('Tasks/abc123-task.md', { name: 'New name' });
		expect(realias).toHaveBeenCalledWith('Tasks/abc123-task.md', 'New name');
	});

	it('does nothing when the name is unchanged or not part of the update', async () => {
		const { store, realias } = storeWithFakeWriter(true);
		await store.update('Tasks/abc123-task.md', { name: 'Old name' });
		await store.update('Tasks/abc123-task.md', { priority: 'High' });
		expect(realias).not.toHaveBeenCalled();
	});

	it('does nothing when the write failed', async () => {
		const { store, realias } = storeWithFakeWriter(false);
		await store.update('Tasks/abc123-task.md', { name: 'New name' });
		expect(realias).not.toHaveBeenCalled();
	});
});

describe('TaskStore.whenLoaded', () => {
	beforeEach(() => { vi.stubGlobal('window', globalThis); });
	afterEach(() => { vi.unstubAllGlobals(); });

	const settled = async (promise: Promise<void>) => {
		let done = false;
		void promise.then(() => { done = true; });
		await Promise.resolve();
		await Promise.resolve();
		return () => done;
	};

	it('resolves at once for a task it already holds', async () => {
		const store = createStore();
		store.tasks.set([makeTask()]);
		expect((await settled(store.whenLoaded('Tasks/abc123-task.md')))()).toBe(true);
	});

	it('waits for the task to arrive, and gives up after the timeout', async () => {
		vi.useFakeTimers();
		try {
			const store = createStore();
			const arriving = await settled(store.whenLoaded('Tasks/abc123-task.md'));
			expect(arriving()).toBe(false);
			store.tasks.set([makeTask()]);
			await vi.advanceTimersByTimeAsync(0);
			expect(arriving()).toBe(true);

			const missing = await settled(store.whenLoaded('Tasks/nope.md', 500));
			await vi.advanceTimersByTimeAsync(499);
			expect(missing()).toBe(false);
			await vi.advanceTimersByTimeAsync(1);
			expect(missing()).toBe(true);
		} finally {
			vi.useRealTimers();
		}
	});
});
