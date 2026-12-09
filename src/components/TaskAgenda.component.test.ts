// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/svelte';
import { writable, type Writable } from 'svelte/store';
import TaskAgenda from './TaskAgenda.svelte';
import type { Task } from '../types';
import type { TaskGroup } from '../query/types';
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
		area: null,
		labels: [],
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

function renderAgenda(groupList: TaskGroup[], options: { selectable?: boolean; onSelect?: (path: string) => void } = {}) {
	const groups = writable<TaskGroup[]>(groupList);
	const activeTaskPath: Writable<string | null> = writable(null);
	render(TaskAgenda, {
		props: {
			groups,
			palette: buildBadgePalette({}),
			activeTaskPath,
			onOpen: vi.fn(),
			selectable: options.selectable ?? false,
			onSelect: options.onSelect,
		},
	});
}

describe('TaskAgenda.svelte', () => {
	it('renders a known bucket with its friendly label', () => {
		renderAgenda([{ key: 'today', tasks: [buildTask({ name: 'Due today' })] }]);
		expect(screen.getByText('Today')).toBeInTheDocument();
		expect(screen.getByText('Due today')).toBeInTheDocument();
	});

	it('renders an unrecognized bucket key with the raw key and still shows its tasks', () => {
		renderAgenda([{ key: 'someday', tasks: [buildTask({ name: 'Future task' })] }]);
		expect(screen.getByText('someday')).toBeInTheDocument();
		expect(screen.getByText('Future task')).toBeInTheDocument();
	});

	// Selection support mirrors TaskList/TaskRow so both views render the same
	// row shape (with or without the checkbox column) instead of drifting.
	it('shows a selection checkbox per row when selectable, matching the List view', () => {
		renderAgenda([{ key: 'today', tasks: [buildTask({ name: 'Selectable task' })] }], { selectable: true });
		expect(screen.getByRole('checkbox', { name: 'Select task' })).toBeInTheDocument();
	});

	it('renders no checkbox when not selectable', () => {
		renderAgenda([{ key: 'today', tasks: [buildTask({ name: 'Plain task' })] }]);
		expect(screen.queryByRole('checkbox')).toBeNull();
	});
});

describe('TaskAgenda.svelte — Forecast mode', () => {
	function renderForecast(groupList: TaskGroup[], extra: { onOpenToday?: () => void; onCatchUp?: (paths?: string[]) => void } = {}) {
		render(TaskAgenda, {
			props: {
				groups: writable<TaskGroup[]>(groupList),
				palette: buildBadgePalette({}),
				activeTaskPath: writable<string | null>(null),
				onOpen: vi.fn(),
				forecast: true,
				...extra,
			},
		});
	}

	it('folds overdue and no-date into strips and points Today at the Today view', async () => {
		const onOpenToday = vi.fn();
		renderForecast([
			{ key: 'overdue', tasks: [buildTask({ path: 'a.md', name: 'Slipped' })] },
			{ key: 'today', tasks: [buildTask({ path: 'b.md', name: 'Due now' })] },
			{ key: 'tomorrow', tasks: [buildTask({ path: 'c.md', name: 'Ahead' })] },
			{ key: 'no-date', tasks: [buildTask({ path: 'd.md', name: 'Someday' })] },
		], { onOpenToday });
		expect(screen.getByText('Ahead')).toBeInTheDocument();
		expect(screen.getByText('1 overdue')).toBeInTheDocument();
		expect(screen.queryByText('Slipped')).not.toBeInTheDocument();
		expect(screen.queryByText('Due now')).not.toBeInTheDocument();
		expect(screen.queryByText('Someday')).not.toBeInTheDocument();
		await fireEvent.click(screen.getByRole('button', { name: 'Open Today' }));
		expect(onOpenToday).toHaveBeenCalled();
	});

	it('Show opens a folded bucket and Triage hands its tasks to catch-up', async () => {
		const onCatchUp = vi.fn();
		renderForecast([{ key: 'overdue', tasks: [buildTask({ path: 'a.md', name: 'Slipped' })] }], { onCatchUp });
		await fireEvent.click(screen.getByRole('button', { name: 'Show' }));
		expect(screen.getByText('Slipped')).toBeInTheDocument();
		await fireEvent.click(screen.getByRole('button', { name: 'Triage' }));
		expect(onCatchUp).toHaveBeenCalledWith(['a.md']);
	});

	it('says nothing is scheduled when only folded buckets have tasks', () => {
		renderForecast([{ key: 'no-date', tasks: [buildTask({ path: 'd.md' })] }]);
		expect(screen.getByText('Nothing scheduled ahead.')).toBeInTheDocument();
	});
});
