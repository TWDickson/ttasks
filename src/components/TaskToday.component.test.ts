// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/svelte';
import { writable, type Writable } from 'svelte/store';
import TaskToday from './TaskToday.svelte';
import type { Task } from '../types';
import type { TaskGroup } from '../query/types';
import { buildBadgePalette } from '../utils/badgePalette';
import { computeImpediments } from '../query/taskImpediment';
import { localDateString, addDaysLocal } from '../utils/dateUtils';

const TODAY = localDateString();

function buildTask(id: string, overrides: Partial<Task> = {}): Task {
	return {
		id,
		slug: id,
		path: `Tasks/${id}.md`,
		name: `Task ${id}`,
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

function renderToday(tasks: Task[], extra: { onCatchUp?: (paths?: string[]) => void; onOpen?: (path: string) => void; onStart?: (path: string) => void } = {}) {
	const groups = writable<TaskGroup[]>([{ key: 'all', tasks }]);
	const activeTaskPath: Writable<string | null> = writable(null);
	render(TaskToday, {
		props: {
			groups,
			allTasks: tasks,
			schedule: new Map(),
			impediments: computeImpediments(tasks, { blockStatus: 'Blocked', holdStatus: 'Hold', futureStatus: 'Future' }),
			slipThresholdDays: 7,
			startStatus: 'In Progress',
			palette: buildBadgePalette({}),
			activeTaskPath,
			onOpen: extra.onOpen ?? vi.fn(),
			onCatchUp: extra.onCatchUp,
			onStart: extra.onStart,
		},
	});
}

const yesterday = addDaysLocal(TODAY, -1);

describe('TaskToday.svelte', () => {
	it('shows the empty state when nothing is on', () => {
		renderToday([]);
		expect(screen.getByText('Nothing on for today.')).toBeInTheDocument();
	});

	it('renders the sections in order: projects, in progress, due, next up', () => {
		renderToday([
			buildTask('proj', { type: 'project', name: 'Relaunch' }),
			buildTask('doing', { status: 'In Progress', name: 'Doing it' }),
			buildTask('late', { due_date: yesterday, name: 'Late one' }),
			buildTask('free', { name: 'Free one' }),
		]);
		const headings = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent?.replace(/\d.*$/, '').trim());
		expect(headings).toEqual(['Open projects', 'In progress', 'Due', 'Next up']);
		expect(screen.getByText('Late one')).toBeInTheDocument();
	});

	it('starts a Next up task from its row, and ignores the second half of a double-click', async () => {
		const onStart = vi.fn();
		const onOpen = vi.fn();
		renderToday([
			buildTask('a', { name: 'Alpha' }),
			buildTask('b', { name: 'Beta' }),
			buildTask('doing', { status: 'In Progress', name: 'Doing it' }),
		], { onStart, onOpen });
		expect(screen.getAllByRole('button', { name: /^Start / })).toHaveLength(2);
		await fireEvent.click(screen.getByRole('button', { name: 'Start “Alpha”' }));
		await fireEvent.click(screen.getByRole('button', { name: 'Start “Beta”' }));
		expect(onStart.mock.calls).toEqual([['Tasks/a.md']]);
		expect(onOpen).not.toHaveBeenCalled();
	});

	it('caps overdue at three with a Show all toggle', async () => {
		renderToday(['a', 'b', 'c', 'd'].map((id) => buildTask(id, { due_date: yesterday, name: `Late ${id}` })));
		expect(screen.queryByText('Late d')).not.toBeInTheDocument();
		await fireEvent.click(screen.getByRole('button', { name: 'Show all 4' }));
		expect(screen.getByText('Late d')).toBeInTheDocument();
	});

	it('a project count toggles a panel listing those tasks', async () => {
		const parent = '[[Tasks/proj|Relaunch]]';
		renderToday([
			buildTask('proj', { type: 'project', name: 'Relaunch' }),
			buildTask('stuck', { parent_task: parent, status: 'Blocked', name: 'Stuck task' }),
		]);
		expect(screen.queryByText('Relaunch · 1 blocked')).not.toBeInTheDocument();
		const count = screen.getByRole('button', { name: '1 blocked' });
		await fireEvent.click(count);
		expect(screen.getByText('Relaunch · 1 blocked')).toBeInTheDocument();
		expect(count).toHaveAttribute('aria-pressed', 'true');
		await fireEvent.click(count);
		expect(screen.queryByText('Relaunch · 1 blocked')).not.toBeInTheDocument();
	});

	it('offers catch-up for overdue work, narrowed from a project card', async () => {
		const onCatchUp = vi.fn();
		const parent = '[[Tasks/proj|Relaunch]]';
		renderToday([
			buildTask('proj', { type: 'project', name: 'Relaunch' }),
			buildTask('late', { parent_task: parent, due_date: yesterday }),
		], { onCatchUp });
		await fireEvent.click(screen.getByRole('button', { name: 'Catch up on 1 slipped' }));
		expect(onCatchUp).toHaveBeenLastCalledWith();
		await fireEvent.click(screen.getByRole('button', { name: '1 overdue' }));
		await fireEvent.click(screen.getByRole('button', { name: 'Catch up on these' }));
		expect(onCatchUp).toHaveBeenLastCalledWith(['Tasks/late.md']);
	});
});
