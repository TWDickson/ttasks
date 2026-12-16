// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { buildStatusPolicy } from '../settings/statusPolicy';
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { writable, type Writable } from 'svelte/store';

vi.mock('obsidian', async () => {
	const actual = await vi.importActual<typeof import('obsidian')>('obsidian');
	class Menu {
		addItem(cb: (item: { setTitle: () => any; setIcon: () => any; onClick: () => any }) => void) {
			const item = {
				setTitle: () => item,
				setIcon: () => item,
				onClick: () => item,
			};
			cb(item);
			return this;
		}
		showAtMouseEvent() {}
	}
	return { ...actual, Menu };
});

import TaskBoard from './TaskBoard.svelte';
import type { Task } from '../types';
import type { ArchivedTask } from '../store/archivedTask';

type ModeListener = (value: string | null) => void;

function createTrackedModeStore(initial: string | null = null) {
	let value = initial;
	const listeners = new Set<ModeListener>();
	const setHistory: Array<string | null> = [];

	return {
		subscribe(listener: ModeListener) {
			listeners.add(listener);
			listener(value);
			return () => {
				listeners.delete(listener);
			};
		},
		set(next: string | null) {
			value = next;
			setHistory.push(next);
			for (const listener of [...listeners]) listener(next);
		},
		countSubscribers() {
			return listeners.size;
		},
		countNullResets() {
			return setHistory.filter((entry) => entry === null).length;
		},
		clearHistory() {
			setHistory.length = 0;
		},
	};
}

function buildPlugin(activeViewMode: ReturnType<typeof createTrackedModeStore>) {
	const activeTaskPath: Writable<string | null> = writable(null);
	const focusedTaskPath: Writable<string | null> = writable(null);

	return {
		app: {},
		settings: {
			customViews: [],
			statuses: ['Active', 'Blocked', 'Done'],
			statusColors: {},
			areaColors: {},
			labelColors: {},
			areas: [],
			labelValues: [],
			completionStatus: 'Done',
			logbookRendererMode: 'list',
			kanbanCardFields: ['area', 'labels'],
			quickActions: { blockStatus: 'Blocked' },
			fabPosition: 'hidden',
		},
		// Mirrors TTasksPlugin.statusPolicy: resolved from this fake's settings.
		get statusPolicy() { return buildStatusPolicy(this.settings); },
		taskStore: {
			tasks: writable([]),
			openDetail: vi.fn(),
			restore: vi.fn(async () => {}),
			update: vi.fn(async () => {}),
			delete: vi.fn(async () => {}),
			updateParentTask: vi.fn(async () => {}),
			completeAndRecur: vi.fn(async () => null),
			addDependency: vi.fn(async () => {}),
			removeDependency: vi.fn(async () => {}),
			openFile: vi.fn(),
			updateNotes: vi.fn(async (_path: string, notes: string) => notes),
			getByPath: vi.fn(() => null),
		},
		scanEngine: {
			tasks: writable([]),
		},
		archiveService: {
			archiveTask: vi.fn(async () => {}),
		},
		activeTaskPath,
		focusedTaskPath,
		activeViewMode,
		saveSettings: vi.fn(async () => {}),
		openPluginSettings: vi.fn(),
		showTaskContextMenu: vi.fn(),
		triggerTaskHoverPreview: vi.fn(),
	};
}

describe('TaskBoard.svelte', () => {
	it('unsubscribes from activeViewMode on destroy', () => {
		const activeViewMode = createTrackedModeStore();
		const view = render(TaskBoard, {
			props: {
				// A partial BoardHost: these tests only exercise the activeViewMode wiring.
				host: buildPlugin(activeViewMode) as never,
			},
		});

		expect(activeViewMode.countSubscribers()).toBe(1);

		view.unmount();

		expect(activeViewMode.countSubscribers()).toBe(0);
	});

	it('does not duplicate activeViewMode handling across unmount/remount', () => {
		const activeViewMode = createTrackedModeStore();
		const firstMount = render(TaskBoard, {
			props: {
				// A partial BoardHost: these tests only exercise the activeViewMode wiring.
				host: buildPlugin(activeViewMode) as never,
			},
		});
		firstMount.unmount();

		const secondMount = render(TaskBoard, {
			props: {
				// A partial BoardHost: these tests only exercise the activeViewMode wiring.
				host: buildPlugin(activeViewMode) as never,
			},
		});

		activeViewMode.clearHistory();
		activeViewMode.set('kanban');

		expect(activeViewMode.countNullResets()).toBe(1);

		secondMount.unmount();
	});

	describe('Logbook with archived tasks', () => {
		const finished = (id: string, name: string, extra: Partial<Task> = {}): Task => ({
			id, slug: '', path: `Tasks/${id}.md`, name, type: 'task', status: 'Done', priority: 'None', area: null, labels: [],
			parent_task: null, depends_on: [], blocks: [], due_date: null, due_time: null, start_date: null, estimated_days: null,
			assigned_to: '', blocked_reason: '', source: '', repeat: null, notes: '', created: '2026-01-01',
			completed: '2026-03-04', status_changed: null, is_complete: true, is_inbox: false, ...extra,
		});
		const OLD: ArchivedTask = { ...finished('aaa111', 'Old archived', { path: 'Archive/2026/02/aaa111.md', completed: '2026-02-03' }), archived: true };

		function mountLogbook(archived: ArchivedTask[] = [OLD]) {
			const mode = createTrackedModeStore('logbook');
			const plugin = buildPlugin(mode);
			plugin.taskStore.tasks.set([finished('bbb222', 'Live finished')] as never);
			const service = {
				archiveTask: vi.fn(async () => {}),
				loadArchivedTasks: vi.fn(async () => archived),
				restoreTask: vi.fn(async () => {}),
			};
			const host = Object.assign(plugin, { archiveService: service, notify: vi.fn() });
			render(TaskBoard, { props: { host: host as never } });
			return { host, service, mode };
		}

		it('lists both, by month, with the archived one marked', async () => {
			mountLogbook();
			const row = (await screen.findByText('Old archived')).closest('li')!;
			expect(row).toHaveTextContent('Archived');
			expect(screen.getByText('Live finished').closest('li')).not.toHaveTextContent('Archived');
			expect(screen.getAllByRole('heading').map((h) => h.textContent?.replace(/\s+/g, ' ').trim()))
				.toEqual(['March 2026 1', 'February 2026 1']);
		});

		it('restores through the archive, opens the note itself, and offers no multi-select', async () => {
			const { host, service } = mountLogbook();
			const row = (await screen.findByText('Old archived')).closest('li')!;
			expect(row.querySelector('input[type=checkbox]')).toBeNull();

			await fireEvent.click(screen.getByText('Old archived'));
			expect(host.taskStore.openFile).toHaveBeenCalledWith(OLD.path);
			expect(host.taskStore.openDetail).not.toHaveBeenCalled();

			await fireEvent.click(screen.getByRole('button', { name: 'Restore “Old archived” from the archive' }));
			expect(service.restoreTask).toHaveBeenCalledWith(OLD.path);
			expect(host.taskStore.restore).not.toHaveBeenCalled();

			await fireEvent.click(screen.getByRole('button', { name: 'Reopen task' }));
			expect(host.taskStore.restore).toHaveBeenCalledWith('Tasks/bbb222.md');
		});

		it('searches archived names with the board search', async () => {
			mountLogbook();
			await screen.findByText('Old archived');
			await fireEvent.input(screen.getByPlaceholderText('Search tasks…'), { target: { value: 'archived' } });
			await waitFor(() => expect(screen.queryByText('Live finished')).toBeNull());
			expect(screen.getByText('Old archived')).toBeInTheDocument();
		});

		it('leaves the archive out of every other view, and never reads it there', async () => {
			const { mode, service } = mountLogbook();
			await screen.findByText('Old archived');
			service.loadArchivedTasks.mockClear();
			mode.set('list');
			await waitFor(() => expect(screen.queryByText('Old archived')).toBeNull());
			expect(service.loadArchivedTasks).not.toHaveBeenCalled();
		});

		it('starts with a page of rows and shows the rest on request', async () => {
			mountLogbook(Array.from({ length: 250 }, (_, i) => ({
				...OLD, id: `c${i}`, name: `Archived ${i}`, path: `Archive/2026/02/c${i}.md`,
			})));
			await screen.findByText('Archived 0');
			expect(document.querySelectorAll('.tt-task')).toHaveLength(200);
			await fireEvent.click(screen.getByRole('button', { name: 'Show more (51 left)' }));
			expect(document.querySelectorAll('.tt-task')).toHaveLength(251);
			expect(screen.queryByRole('button', { name: /Show more/ })).toBeNull();
		});

		it('says so when the archive cannot be read', async () => {
			const mode = createTrackedModeStore('logbook');
			const host = Object.assign(buildPlugin(mode), {
				archiveService: { loadArchivedTasks: vi.fn(async () => { throw new Error('no'); }) },
				notify: vi.fn(),
			});
			render(TaskBoard, { props: { host: host as never } });
			await waitFor(() => expect(host.notify).toHaveBeenCalledWith('TTasks: could not read the archive folder'));
		});
	});
});
