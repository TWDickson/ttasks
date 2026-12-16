// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/svelte';
import { writable } from 'svelte/store';
import TaskList from './TaskList.svelte';
import type { Task } from '../types';
import { buildBadgePalette } from '../utils/badgePalette';

const finished = (id: string): Task => ({
	id, slug: '', path: `Tasks/${id}.md`, name: `Task ${id}`, type: 'task', status: 'Done', priority: 'None', area: null, labels: [],
	parent_task: null, depends_on: [], blocks: [], due_date: null, due_time: null, start_date: null, estimated_days: null,
	assigned_to: '', blocked_reason: '', source: '', repeat: null, notes: '', created: '2026-01-01',
	completed: '2026-03-04', status_changed: null, is_complete: true, is_inbox: false,
});

function renderList(props: { pageSize?: number; emptyMessage?: string; ids: string[] }) {
	const { ids, ...rest } = props;
	render(TaskList, { props: {
		viewId: 'logbook',
		groups: writable(ids.length ? [{ key: '2026-03', tasks: ids.map(finished) }] : []),
		statuses: ['Active', 'Done'],
		palette: buildBadgePalette({ areaColors: {}, labelColors: {}, statusColors: {} }),
		activeTaskPath: writable(null),
		onOpen: vi.fn(),
		onNewTask: vi.fn(),
		hierarchy: 'flat',
		...rest,
	} });
}
const rows = () => document.querySelectorAll('.tt-task').length;

describe('TaskList.svelte', () => {
	it('starts with a page of rows and shows more on request, under full counts', async () => {
		renderList({ ids: ['a', 'b', 'c', 'd', 'e'], pageSize: 2 });
		expect(rows()).toBe(2);
		expect(screen.getByRole('heading')).toHaveTextContent('5');
		await fireEvent.click(screen.getByRole('button', { name: 'Show more (3 left)' }));
		await fireEvent.click(screen.getByRole('button', { name: 'Show more (1 left)' }));
		expect(rows()).toBe(5);
		expect(screen.queryByRole('button', { name: /Show more/ })).toBeNull();
	});

	it('shows every row when no page size is given', () => {
		renderList({ ids: ['a', 'b', 'c'] });
		expect(rows()).toBe(3);
	});

	it('uses the given empty message instead of the first-task prompt', () => {
		renderList({ ids: [], emptyMessage: 'No finished tasks to show.' });
		expect(screen.getByText('No finished tasks to show.')).toBeInTheDocument();
		expect(screen.queryByRole('button', { name: /New task/ })).toBeNull();
	});
});
