// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/svelte';
import { writable, type Writable } from 'svelte/store';
import TaskKanban from './TaskKanban.svelte';
import type { Task } from '../types';
import type { TaskGroup } from '../query/types';
import type { KanbanCardField } from './kanbanCardFields';
import type { ResolvedTaskDate } from '../store/taskSchedule';
import { buildBadgePalette } from '../utils/badgePalette';

function buildTask(overrides: Partial<Task> = {}): Task {
	return {
		id: 'abc123',
		slug: 'test-task',
		path: 'Planner/Tasks/abc123-test-task.md',
		name: 'Test Task',
		type: 'task',
		status: 'Active',
		priority: 'None',
		area: 'Work',
		labels: ['feature'],
		parent_task: null,
		depends_on: [],
		blocks: [],
		due_date: null,
		due_time: null,
		start_date: null,
		estimated_days: null,
		assigned_to: '',
		blocked_reason: '',
		source: '',
		repeat: null,
		reminder_override: null,
		notes: '',
		created: '2026-05-22',
		completed: null,
		status_changed: '2026-05-22',
		is_complete: false,
		is_inbox: false,
		...overrides,
	};
}

function renderKanban(options: {
	kanbanCardFields?: KanbanCardField[];
	collapsedColumns?: string[];
	task?: Task;
	schedule?: Map<string, ResolvedTaskDate>;
} = {}) {
	const task = options.task ?? buildTask();
	const groups = writable<TaskGroup[]>([
		{ key: 'Active', tasks: [task] },
	]);
	const activeTaskPath: Writable<string | null> = writable(null);
	const onOpen = vi.fn();
	const onContextMenu = vi.fn();
	const onHoverPreview = vi.fn();
	const onCollapsedColumnsChange = vi.fn(async (_ids: string[]) => {});
	const setStatus = vi.fn();
	// Dependencies resolve to open tasks by default so the badge shows an open count.
	const getByPath = vi.fn((path: string) => ({ path, is_complete: false }));

	render(TaskKanban, {
		props: {
			groups,
			schedule: options.schedule,
			statuses: ['Active', 'Blocked'],
			palette: buildBadgePalette({}),
			blockStatus: 'Blocked',
			kanbanCardFields: options.kanbanCardFields ?? ['area', 'dueDate', 'labels', 'depCount'],
			activeTaskPath,
			getTaskByPath: getByPath as any,
			onSetStatus: setStatus,
			collapsedColumnIds: options.collapsedColumns ?? [],
			onCollapsedColumnsChange,
			onHoverPreview,
			onOpen,
			onContextMenu,
		},
	});

	return { onOpen, onContextMenu, onCollapsedColumnsChange, setStatus, getByPath, onHoverPreview };
}

describe('TaskKanban.svelte', () => {
	it('renders task name in card', () => {
		renderKanban();
		expect(screen.getByText('Test Task')).toBeInTheDocument();
	});

	it('shows area badge when area field is enabled', () => {
		renderKanban({ kanbanCardFields: ['area'] });
		expect(screen.getByText('Work')).toBeInTheDocument();
	});

	it('hides area badge when area field is disabled', () => {
		renderKanban({ kanbanCardFields: ['labels'] });
		expect(screen.queryByText('Work')).toBeNull();
	});

	it('shows label badges when labels field is enabled', () => {
		renderKanban({ kanbanCardFields: ['labels'] });
		expect(screen.getByText('feature')).toBeInTheDocument();
	});

	it('hides label badges when labels field is disabled', () => {
		renderKanban({ kanbanCardFields: ['area'] });
		expect(screen.queryByText('feature')).toBeNull();
	});

	it('shows dependency count badge when depCount is enabled and task has dependencies', () => {
		renderKanban({
			kanbanCardFields: ['depCount'],
			task: buildTask({ depends_on: ['Tasks/x.md'], blocks: ['Tasks/y.md'] }),
		});
		expect(screen.getByTitle('Blocked by 1 open of 1 · Unblocks 1')).toBeInTheDocument();
	});

	it('shows a projected-finish badge when a task has no due date but a resolved schedule', () => {
		const task = buildTask({ path: 'Planner/Tasks/inferred.md', due_date: null });
		const schedule = new Map<string, ResolvedTaskDate>([
			[task.path, { start: new Date('2026-06-01'), end: new Date('2026-06-05'), isInferred: true, tentative: false }],
		]);
		renderKanban({ kanbanCardFields: ['dueDate'], task, schedule });
		expect(screen.getByTitle('Projected finish, worked out from today, its dependencies and estimate')).toBeInTheDocument();
	});

	it('marks a parked task\'s projection as tentative', () => {
		const task = buildTask({ path: 'Planner/Tasks/parked.md', due_date: null });
		const schedule = new Map<string, ResolvedTaskDate>([
			[task.path, { start: new Date('2026-06-01'), end: new Date('2026-06-05'), isInferred: true, tentative: true }],
		]);
		renderKanban({ kanbanCardFields: ['dueDate'], task, schedule });
		expect(screen.getByTitle(/^Tentative:/)).toHaveClass('tt-badge-tentative');
	});

	it('omits the projected-finish badge when an explicit due date is already shown', () => {
		const task = buildTask({ path: 'Planner/Tasks/explicit.md', due_date: '2026-06-10' });
		const schedule = new Map<string, ResolvedTaskDate>([
			[task.path, { start: new Date('2026-06-01'), end: new Date('2026-06-10'), isInferred: false, tentative: false }],
		]);
		renderKanban({ kanbanCardFields: ['dueDate'], task, schedule });
		expect(screen.queryByTitle('Projected finish, worked out from today, its dependencies and estimate')).toBeNull();
	});

	it('hides card body when column starts collapsed', () => {
		renderKanban({ collapsedColumns: ['Active'] });
		expect(screen.queryByText('Test Task')).toBeNull();
		expect(screen.getByRole('button', { name: /^Expand/ })).toBeInTheDocument();
	});

	it('persists the collapsed column ids when toggling collapse', async () => {
		const { onCollapsedColumnsChange } = renderKanban({ collapsedColumns: [] });
		await fireEvent.click(screen.getAllByRole('button', { name: 'Collapse' })[0]);
		expect(onCollapsedColumnsChange).toHaveBeenCalledWith(['Active']);
	});

	it('asks for a hover preview of the card note', async () => {
		const { onHoverPreview } = renderKanban();
		await fireEvent.mouseEnter(screen.getByRole('button', { name: /test task/i }));
		expect(onHoverPreview).toHaveBeenCalledWith('Planner/Tasks/abc123-test-task.md', expect.any(MouseEvent));
	});

	it('calls onOpen when card is clicked', async () => {
		const { onOpen } = renderKanban();
		await fireEvent.click(screen.getByRole('button', { name: /test task/i }));
		expect(onOpen).toHaveBeenCalledWith('Planner/Tasks/abc123-test-task.md');
	});

	it('calls onSetStatus when status select changes', async () => {
		const { setStatus } = renderKanban();
		await fireEvent.change(screen.getByDisplayValue('Active'), { target: { value: 'Blocked' } });
		expect(setStatus).toHaveBeenCalledWith(
			expect.objectContaining({ path: 'Planner/Tasks/abc123-test-task.md' }),
			'Blocked',
		);
	});
});
