import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyFilter, applySort, applyGroup, applyQuery } from './engine';
import type { Task } from '../types';
import type { FilterSpec, QuerySpec, SortSpec } from './types';
import type { ResolvedTaskDate } from '../store/graph/taskGraphDates';

beforeEach(() => {
	vi.useRealTimers();
});

afterEach(() => {
	vi.useRealTimers();
});

// ── Fixture ───────────────────────────────────────────────────────────────────

function makeTask(overrides: Partial<Task> = {}): Task {
	return {
		id: 'abc123',
		slug: 'task',
		path: 'Tasks/abc123-task.md',
		type: 'task',
		name: 'Default task',
		area: 'engineering',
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
		is_inbox: false,
		status_changed: null,
		...overrides,
	};
}

// ── applyFilter ───────────────────────────────────────────────────────────────

describe('applyFilter', () => {
	describe('is / is_not', () => {
		it('filters by exact area match', () => {
			const tasks = [
				makeTask({ area: 'engineering' }),
				makeTask({ area: 'general' }),
				makeTask({ area: null }),
			];
			const spec: FilterSpec = { logic: 'and', conditions: [{ field: 'area', operator: 'is', value: 'engineering' }] };
			expect(applyFilter(tasks, spec).map(t => t.area)).toEqual(['engineering']);
		});

		it('filters by is_not', () => {
			const tasks = [makeTask({ status: 'Active' }), makeTask({ status: 'Blocked' })];
			const spec: FilterSpec = { logic: 'and', conditions: [{ field: 'status', operator: 'is_not', value: 'Blocked' }] };
			expect(applyFilter(tasks, spec)).toHaveLength(1);
			expect(applyFilter(tasks, spec)[0].status).toBe('Active');
		});

		it('filters booleans — is_complete', () => {
			const tasks = [makeTask({ is_complete: false }), makeTask({ is_complete: true })];
			const spec: FilterSpec = { logic: 'and', conditions: [{ field: 'is_complete', operator: 'is', value: true }] };
			expect(applyFilter(tasks, spec)).toHaveLength(1);
		});

		it('filters by type', () => {
			const tasks = [makeTask({ type: 'task' }), makeTask({ type: 'project' })];
			const spec: FilterSpec = { logic: 'and', conditions: [{ field: 'type', operator: 'is', value: 'project' }] };
			expect(applyFilter(tasks, spec)[0].type).toBe('project');
		});
	});

	describe('is_null / is_not_null', () => {
		it('finds tasks with no area (inbox)', () => {
			const tasks = [makeTask({ area: null }), makeTask({ area: 'engineering' })];
			const spec: FilterSpec = { logic: 'and', conditions: [{ field: 'area', operator: 'is_null' }] };
			expect(applyFilter(tasks, spec)).toHaveLength(1);
			expect(applyFilter(tasks, spec)[0].area).toBeNull();
		});

		it('finds tasks with a parent', () => {
			const tasks = [makeTask({ parent_task: null }), makeTask({ parent_task: 'Tasks/proj.md' })];
			const spec: FilterSpec = { logic: 'and', conditions: [{ field: 'parent_task', operator: 'is_not_null' }] };
			expect(applyFilter(tasks, spec)).toHaveLength(1);
		});

		it('finds tasks with no dependencies', () => {
			const tasks = [makeTask({ depends_on: [] }), makeTask({ depends_on: ['Tasks/other.md'] })];
			const spec: FilterSpec = { logic: 'and', conditions: [{ field: 'depends_on', operator: 'is_null' }] };
			expect(applyFilter(tasks, spec)).toHaveLength(1);
		});

		it('finds tasks that are blocking others', () => {
			const tasks = [makeTask({ blocks: [] }), makeTask({ blocks: ['Tasks/other.md'] })];
			const spec: FilterSpec = { logic: 'and', conditions: [{ field: 'blocks', operator: 'is_not_null' }] };
			expect(applyFilter(tasks, spec)).toHaveLength(1);
		});
	});

	describe('contains / not_contains', () => {
		it('filters tasks that depend on a specific task', () => {
			const tasks = [
				makeTask({ depends_on: ['Tasks/proj.md', 'Tasks/other.md'] }),
				makeTask({ depends_on: ['Tasks/unrelated.md'] }),
			];
			const spec: FilterSpec = { logic: 'and', conditions: [{ field: 'depends_on', operator: 'contains', value: 'Tasks/proj.md' }] };
			expect(applyFilter(tasks, spec)).toHaveLength(1);
		});

		it('not_contains excludes tasks with a label', () => {
			const tasks = [makeTask({ labels: ['bug'] }), makeTask({ labels: ['feature'] })];
			const spec: FilterSpec = { logic: 'and', conditions: [{ field: 'labels', operator: 'not_contains', value: 'bug' }] };
			expect(applyFilter(tasks, spec)).toHaveLength(1);
			expect(applyFilter(tasks, spec)[0].labels).toEqual(['feature']);
		});
	});

	describe('contains_any / contains_all', () => {
		it('contains_any — at least one label matches', () => {
			const tasks = [
				makeTask({ labels: ['bug', 'urgent'] }),
				makeTask({ labels: ['feature'] }),
				makeTask({ labels: ['docs'] }),
			];
			const spec: FilterSpec = { logic: 'and', conditions: [{ field: 'labels', operator: 'contains_any', value: ['bug', 'docs'] }] };
			expect(applyFilter(tasks, spec)).toHaveLength(2);
		});

		it('contains_all — must have every specified label', () => {
			const tasks = [
				makeTask({ labels: ['bug', 'urgent'] }),
				makeTask({ labels: ['bug'] }),
			];
			const spec: FilterSpec = { logic: 'and', conditions: [{ field: 'labels', operator: 'contains_all', value: ['bug', 'urgent'] }] };
			expect(applyFilter(tasks, spec)).toHaveLength(1);
		});
	});

	describe('before / after (date comparisons)', () => {
		it('filters tasks due before an absolute date', () => {
			const tasks = [
				makeTask({ due_date: '2026-04-10' }),
				makeTask({ due_date: '2026-05-01' }),
				makeTask({ due_date: null }),
			];
			const spec: FilterSpec = { logic: 'and', conditions: [{ field: 'due_date', operator: 'before', value: '2026-04-15' }] };
			expect(applyFilter(tasks, spec)).toHaveLength(1);
			expect(applyFilter(tasks, spec)[0].due_date).toBe('2026-04-10');
		});

		it('filters tasks due after an absolute date', () => {
			const tasks = [makeTask({ due_date: '2026-04-10' }), makeTask({ due_date: '2026-05-01' })];
			const spec: FilterSpec = { logic: 'and', conditions: [{ field: 'due_date', operator: 'after', value: '2026-04-15' }] };
			expect(applyFilter(tasks, spec)).toHaveLength(1);
			expect(applyFilter(tasks, spec)[0].due_date).toBe('2026-05-01');
		});

		it('resolves relative date "today"', () => {
			vi.setSystemTime(new Date('2026-04-24T12:00:00'));
			const tasks = [makeTask({ due_date: '2026-04-23' }), makeTask({ due_date: '2026-04-25' })];
			const spec: FilterSpec = { logic: 'and', conditions: [{ field: 'due_date', operator: 'before', value: 'today' }] };
			expect(applyFilter(tasks, spec)).toHaveLength(1);
			vi.useRealTimers();
		});

		it('resolves relative date "+7d"', () => {
			vi.setSystemTime(new Date('2026-04-24T12:00:00'));
			const tasks = [
				makeTask({ due_date: '2026-04-28' }), // +4d — within range
				makeTask({ due_date: '2026-05-05' }), // +11d — outside
			];
			const spec: FilterSpec = { logic: 'and', conditions: [{ field: 'due_date', operator: 'before', value: '+7d' }] };
			expect(applyFilter(tasks, spec)).toHaveLength(1);
			vi.useRealTimers();
		});
	});

	describe('on_or_after / on_or_before (inclusive date comparisons)', () => {
		it('includes the boundary date for on_or_after', () => {
			const tasks = [
				makeTask({ due_date: '2026-04-14' }),
				makeTask({ due_date: '2026-04-15' }),
				makeTask({ due_date: '2026-04-16' }),
			];
			const spec: FilterSpec = { logic: 'and', conditions: [{ field: 'due_date', operator: 'on_or_after', value: '2026-04-15' }] };
			expect(applyFilter(tasks, spec).map(t => t.due_date)).toEqual(['2026-04-15', '2026-04-16']);
		});

		it('includes the boundary date for on_or_before', () => {
			const tasks = [
				makeTask({ due_date: '2026-04-14' }),
				makeTask({ due_date: '2026-04-15' }),
				makeTask({ due_date: '2026-04-16' }),
			];
			const spec: FilterSpec = { logic: 'and', conditions: [{ field: 'due_date', operator: 'on_or_before', value: '2026-04-15' }] };
			expect(applyFilter(tasks, spec).map(t => t.due_date)).toEqual(['2026-04-14', '2026-04-15']);
		});

		it('combines on_or_after + on_or_before as an inclusive date range', () => {
			const tasks = [
				makeTask({ due_date: '2026-04-09' }),
				makeTask({ due_date: '2026-04-10' }),
				makeTask({ due_date: '2026-04-15' }),
				makeTask({ due_date: '2026-04-20' }),
				makeTask({ due_date: '2026-04-21' }),
			];
			const spec: FilterSpec = {
				logic: 'and',
				conditions: [
					{ field: 'due_date', operator: 'on_or_after', value: '2026-04-10' },
					{ field: 'due_date', operator: 'on_or_before', value: '2026-04-20' },
				],
			};
			expect(applyFilter(tasks, spec).map(t => t.due_date)).toEqual(['2026-04-10', '2026-04-15', '2026-04-20']);
		});

		it('excludes tasks with no date', () => {
			const tasks = [makeTask({ due_date: null }), makeTask({ due_date: '2026-04-15' })];
			const spec: FilterSpec = { logic: 'and', conditions: [{ field: 'due_date', operator: 'on_or_after', value: '2026-04-01' }] };
			expect(applyFilter(tasks, spec)).toHaveLength(1);
		});
	});

	describe('within_days', () => {
		it('matches tasks due within N days from today', () => {
			vi.setSystemTime(new Date('2026-04-24T12:00:00'));
			const tasks = [
				makeTask({ due_date: '2026-04-26' }), // +2d — in range
				makeTask({ due_date: '2026-05-10' }), // +16d — out of range
				makeTask({ due_date: null }),           // no date — excluded
			];
			const spec: FilterSpec = { logic: 'and', conditions: [{ field: 'due_date', operator: 'within_days', value: 7 }] };
			expect(applyFilter(tasks, spec)).toHaveLength(1);
			vi.useRealTimers();
		});
	});

	describe('is / is_not with relative dates', () => {
		it('is "today" matches a task due today', () => {
			vi.setSystemTime(new Date('2026-04-24T12:00:00'));
			const tasks = [
				makeTask({ due_date: '2026-04-24' }),
				makeTask({ due_date: '2026-04-25' }),
				makeTask({ due_date: null }),
			];
			const spec: FilterSpec = { logic: 'and', conditions: [{ field: 'due_date', operator: 'is', value: 'today' }] };
			const result = applyFilter(tasks, spec);
			expect(result).toHaveLength(1);
			expect(result[0].due_date).toBe('2026-04-24');
			vi.useRealTimers();
		});

		it('is_not "today" excludes a task due today', () => {
			vi.setSystemTime(new Date('2026-04-24T12:00:00'));
			const tasks = [
				makeTask({ due_date: '2026-04-24' }),
				makeTask({ due_date: '2026-04-25' }),
			];
			const spec: FilterSpec = { logic: 'and', conditions: [{ field: 'due_date', operator: 'is_not', value: 'today' }] };
			const result = applyFilter(tasks, spec);
			expect(result).toHaveLength(1);
			expect(result[0].due_date).toBe('2026-04-25');
			vi.useRealTimers();
		});

		it('is "+1d" matches a task due tomorrow', () => {
			vi.setSystemTime(new Date('2026-04-24T12:00:00'));
			const tasks = [makeTask({ due_date: '2026-04-24' }), makeTask({ due_date: '2026-04-25' })];
			const spec: FilterSpec = { logic: 'and', conditions: [{ field: 'due_date', operator: 'is', value: '+1d' }] };
			const result = applyFilter(tasks, spec);
			expect(result).toHaveLength(1);
			expect(result[0].due_date).toBe('2026-04-25');
			vi.useRealTimers();
		});

		it('is with a non-relative string still compares literally', () => {
			const tasks = [makeTask({ status: 'Active' }), makeTask({ status: 'Blocked' })];
			const spec: FilterSpec = { logic: 'and', conditions: [{ field: 'status', operator: 'is', value: 'Active' }] };
			const result = applyFilter(tasks, spec);
			expect(result).toHaveLength(1);
			expect(result[0].status).toBe('Active');
		});
	});

	describe('AND / OR logic', () => {
		it('AND — all conditions must pass', () => {
			const tasks = [
				makeTask({ area: 'engineering', status: 'Active' }),
				makeTask({ area: 'engineering', status: 'Blocked' }),
				makeTask({ area: 'general', status: 'Active' }),
			];
			const spec: FilterSpec = {
				logic: 'and',
				conditions: [
					{ field: 'area', operator: 'is', value: 'engineering' },
					{ field: 'status', operator: 'is', value: 'Active' },
				],
			};
			expect(applyFilter(tasks, spec)).toHaveLength(1);
		});

		it('OR — any condition may pass', () => {
			const tasks = [
				makeTask({ status: 'Active' }),
				makeTask({ status: 'Blocked' }),
				makeTask({ status: 'Done' }),
			];
			const spec: FilterSpec = {
				logic: 'or',
				conditions: [
					{ field: 'status', operator: 'is', value: 'Active' },
					{ field: 'status', operator: 'is', value: 'Done' },
				],
			};
			expect(applyFilter(tasks, spec)).toHaveLength(2);
		});

		it('nested groups — AND containing an OR', () => {
			const tasks = [
				makeTask({ area: 'engineering', status: 'Active' }),
				makeTask({ area: 'engineering', status: 'Blocked' }),
				makeTask({ area: 'general', status: 'Active' }),
			];
			const spec: FilterSpec = {
				logic: 'and',
				conditions: [
					{ field: 'area', operator: 'is', value: 'engineering' },
					{
						logic: 'or',
						conditions: [
							{ field: 'status', operator: 'is', value: 'Active' },
							{ field: 'status', operator: 'is', value: 'Blocked' },
						],
					},
				],
			};
			expect(applyFilter(tasks, spec)).toHaveLength(2);
		});

		it('empty conditions group matches everything', () => {
			const tasks = [makeTask(), makeTask()];
			const spec: FilterSpec = { logic: 'and', conditions: [] };
			expect(applyFilter(tasks, spec)).toHaveLength(2);
		});
	});

	describe('search pre-filter', () => {
		it('filters by name substring (case-insensitive)', () => {
			const tasks = [makeTask({ name: 'Fix auth bug' }), makeTask({ name: 'Write tests' })];
			expect(applyFilter(tasks, { logic: 'and', conditions: [] }, 'auth')).toHaveLength(1);
		});

		it('filters by notes substring', () => {
			const tasks = [makeTask({ notes: 'See ticket #123' }), makeTask({ notes: '' })];
			expect(applyFilter(tasks, { logic: 'and', conditions: [] }, 'ticket')).toHaveLength(1);
		});

		it('filters by hash prefix under the # sigil, ignoring name and notes', () => {
			const tasks = [
				makeTask({ id: 'a1b2c3', name: 'Fix roof' }),
				makeTask({ id: '999999', name: 'Mentions a1b2c3' }),
			];
			const result = applyFilter(tasks, { logic: 'and', conditions: [] }, '#a1b');
			expect(result.map(t => t.name)).toEqual(['Fix roof']);
		});

		it('ORs a bare hash prefix with the name/notes match', () => {
			const tasks = [
				makeTask({ id: 'a1b2c3', name: 'Fix roof' }),
				makeTask({ id: '999999', name: 'Mentions a1b2c3' }),
				makeTask({ id: '888888', name: 'Unrelated' }),
			];
			const result = applyFilter(tasks, { logic: 'and', conditions: [] }, 'a1b2c3');
			expect(result.map(t => t.name)).toEqual(['Fix roof', 'Mentions a1b2c3']);
		});

		it('still applies filter conditions on top of a hash search', () => {
			const tasks = [
				makeTask({ id: 'a1b2c3', name: 'Fix roof', status: 'Done' }),
				makeTask({ id: 'a1b2ff', name: 'Fix gutter', status: 'Active' }),
			];
			const result = applyFilter(
				tasks,
				{ logic: 'and', conditions: [{ field: 'status', operator: 'is', value: 'Active' }] },
				'#a1b2',
			);
			expect(result.map(t => t.name)).toEqual(['Fix gutter']);
		});
	});
});

// ── applySort ─────────────────────────────────────────────────────────────────

describe('applySort', () => {
	it('sorts by due_date ascending (nulls last)', () => {
		const tasks = [
			makeTask({ due_date: '2026-05-01' }),
			makeTask({ due_date: null }),
			makeTask({ due_date: '2026-04-10' }),
		];
		const sort: SortSpec = [{ field: 'due_date', direction: 'asc' }];
		const result = applySort(tasks, sort).map(t => t.due_date);
		expect(result).toEqual(['2026-04-10', '2026-05-01', null]);
	});

	it('sorts by due_date descending (nulls last)', () => {
		const tasks = [
			makeTask({ due_date: '2026-04-10' }),
			makeTask({ due_date: null }),
			makeTask({ due_date: '2026-05-01' }),
		];
		const sort: SortSpec = [{ field: 'due_date', direction: 'desc' }];
		const result = applySort(tasks, sort).map(t => t.due_date);
		expect(result).toEqual(['2026-05-01', '2026-04-10', null]);
	});

	it('sorts priority High → Medium → Low → None regardless of direction', () => {
		const tasks = [
			makeTask({ priority: 'None' }),
			makeTask({ priority: 'Medium' }),
			makeTask({ priority: 'High' }),
			makeTask({ priority: 'Low' }),
		];
		const sort: SortSpec = [{ field: 'priority', direction: 'asc' }];
		const result = applySort(tasks, sort).map(t => t.priority);
		expect(result).toEqual(['High', 'Medium', 'Low', 'None']);
	});

	it('applies secondary sort when primary values are equal', () => {
		const tasks = [
			makeTask({ due_date: '2026-04-10', name: 'Z task' }),
			makeTask({ due_date: '2026-04-10', name: 'A task' }),
		];
		const sort: SortSpec = [
			{ field: 'due_date', direction: 'asc' },
			{ field: 'name', direction: 'asc' },
		];
		const result = applySort(tasks, sort).map(t => t.name);
		expect(result).toEqual(['A task', 'Z task']);
	});

	it('sorts by name alphabetically', () => {
		const tasks = [makeTask({ name: 'Zebra' }), makeTask({ name: 'Apple' })];
		const sort: SortSpec = [{ field: 'name', direction: 'asc' }];
		expect(applySort(tasks, sort)[0].name).toBe('Apple');
	});

	it('sorts by completed date descending — most recently completed first, nulls last', () => {
		const tasks = [
			makeTask({ completed: '2026-04-10', is_complete: true }),
			makeTask({ completed: null,         is_complete: false }),
			makeTask({ completed: '2026-04-28', is_complete: true }),
		];
		const sort: SortSpec = [{ field: 'completed', direction: 'desc' }];
		const result = applySort(tasks, sort).map(t => t.completed);
		expect(result).toEqual(['2026-04-28', '2026-04-10', null]);
	});

	it('returns original order when sort spec is empty', () => {
		const tasks = [makeTask({ name: 'B' }), makeTask({ name: 'A' })];
		expect(applySort(tasks, []).map(t => t.name)).toEqual(['B', 'A']);
	});
});

// ── applyGroup ────────────────────────────────────────────────────────────────

describe('applyGroup', () => {
	it('groups by status', () => {
		const tasks = [
			makeTask({ status: 'Active' }),
			makeTask({ status: 'Blocked' }),
			makeTask({ status: 'Active' }),
		];
		const groups = applyGroup(tasks, { kind: 'field', field: 'status' });
		expect(groups).toHaveLength(2);
		expect(groups.find(g => g.key === 'Active')?.tasks).toHaveLength(2);
		expect(groups.find(g => g.key === 'Blocked')?.tasks).toHaveLength(1);
	});

	it('groups by area, using "No Area" for null', () => {
		const tasks = [
			makeTask({ area: 'engineering' }),
			makeTask({ area: null }),
			makeTask({ area: 'engineering' }),
		];
		const groups = applyGroup(tasks, { kind: 'field', field: 'area' });
		expect(groups.find(g => g.key === 'engineering')?.tasks).toHaveLength(2);
		expect(groups.find(g => g.key === 'No Area')?.tasks).toHaveLength(1);
	});

	it('groups by priority in correct order (High → Medium → Low → None)', () => {
		const tasks = [
			makeTask({ priority: 'None' }),
			makeTask({ priority: 'High' }),
			makeTask({ priority: 'Low' }),
		];
		const groups = applyGroup(tasks, { kind: 'field', field: 'priority' });
		expect(groups.map(g => g.key)).toEqual(['High', 'Low', 'None']);
	});

	it('returns a single group when grouping kind is none', () => {
		const tasks = [makeTask(), makeTask()];
		const groups = applyGroup(tasks, { kind: 'none' });
		expect(groups).toHaveLength(1);
		expect(groups[0].key).toBe('all');
		expect(groups[0].tasks).toHaveLength(2);
	});

	it('groups by parent_task path, "No Parent" for null', () => {
		const tasks = [
			makeTask({ parent_task: 'Tasks/proj.md' }),
			makeTask({ parent_task: null }),
		];
		const groups = applyGroup(tasks, { kind: 'field', field: 'parent_task' });
		expect(groups.find(g => g.key === 'Tasks/proj.md')).toBeDefined();
		expect(groups.find(g => g.key === 'No Parent')).toBeDefined();
	});

	it('groups due dates into agenda buckets in semantic order', () => {
		vi.setSystemTime(new Date('2026-04-29T12:00:00'));
		const tasks = [
			makeTask({ path: 'Tasks/overdue.md', due_date: '2026-04-28' }),
			makeTask({ path: 'Tasks/today.md', due_date: '2026-04-29' }),
			makeTask({ path: 'Tasks/tomorrow.md', due_date: '2026-04-30' }),
			makeTask({ path: 'Tasks/this-week.md', due_date: '2026-05-02' }),
			makeTask({ path: 'Tasks/next-week.md', due_date: '2026-05-08' }),
			makeTask({ path: 'Tasks/later.md', due_date: '2026-05-20' }),
			makeTask({ path: 'Tasks/no-date.md', due_date: null }),
		];

		const groups = applyGroup(tasks, { kind: 'date_buckets', field: 'due_date', preset: 'agenda' });

		expect(groups.map(g => g.key)).toEqual([
			'overdue',
			'today',
			'tomorrow',
			'this-week',
			'next-week',
			'later',
			'no-date',
		]);
	});

	describe('agenda uses calendar weeks', () => {
		const bucketOf = (today: string, due: string, weekStart: 0 | 1) => {
			const groups = applyQuery(
				[makeTask({ path: 'Tasks/x.md', due_date: due })],
				{ filter: { logic: 'and', conditions: [] }, sort: [], group: { kind: 'date_buckets', field: 'due_date', preset: 'agenda' } },
				undefined,
				{ today, weekStart },
			);
			return groups[0]?.key;
		};

		// 2026-04-29 is a Wednesday.
		it('Sunday-start: the week runs through Saturday, then next week', () => {
			expect(bucketOf('2026-04-29', '2026-05-02', 0)).toBe('this-week');
			expect(bucketOf('2026-04-29', '2026-05-03', 0)).toBe('next-week');
			expect(bucketOf('2026-04-29', '2026-05-09', 0)).toBe('next-week');
			expect(bucketOf('2026-04-29', '2026-05-10', 0)).toBe('later');
		});

		it('Monday-start: Sunday still belongs to this week', () => {
			expect(bucketOf('2026-04-29', '2026-05-03', 1)).toBe('this-week');
			expect(bucketOf('2026-04-29', '2026-05-04', 1)).toBe('next-week');
			expect(bucketOf('2026-04-29', '2026-05-10', 1)).toBe('next-week');
			expect(bucketOf('2026-04-29', '2026-05-11', 1)).toBe('later');
		});

		it('the bucket drains instead of refilling from the future', () => {
			// Friday: only Saturday is left of a Sunday-start week.
			expect(bucketOf('2026-05-01', '2026-05-02', 0)).toBe('tomorrow');
			expect(bucketOf('2026-05-01', '2026-05-03', 0)).toBe('next-week');
		});

		it('when tomorrow is already next week, This Week is empty', () => {
			// Saturday, Sunday-start week: Sunday is tomorrow and next week.
			expect(bucketOf('2026-05-02', '2026-05-03', 0)).toBe('tomorrow');
			expect(bucketOf('2026-05-02', '2026-05-05', 0)).toBe('next-week');
		});
	});

	it('promotes an active-status task into the "today" bucket regardless of due date', () => {
		vi.setSystemTime(new Date('2026-04-29T12:00:00'));
		const tasks = [
			makeTask({ path: 'Tasks/started-later.md', due_date: '2026-05-20', status: 'In Progress' }),
			makeTask({ path: 'Tasks/started-no-date.md', due_date: null, status: 'In Progress' }),
			makeTask({ path: 'Tasks/started-overdue.md', due_date: '2026-04-28', status: 'In Progress' }),
			makeTask({ path: 'Tasks/not-started.md', due_date: '2026-05-20', status: 'Active' }),
		];

		const groups = applyGroup(tasks, { kind: 'date_buckets', field: 'due_date', preset: 'agenda' }, 'In Progress');
		const byKey = (key: string) => groups.find(g => g.key === key)?.tasks.map(t => t.path) ?? [];

		expect(byKey('today')).toEqual(['Tasks/started-later.md', 'Tasks/started-no-date.md']);
		// Overdue stays overdue — a more urgent signal than "today", not demoted.
		expect(byKey('overdue')).toEqual(['Tasks/started-overdue.md']);
		expect(byKey('later')).toEqual(['Tasks/not-started.md']);
	});

	it('sorts tasks within agenda buckets by due_date then priority', () => {
		vi.setSystemTime(new Date('2026-04-29T12:00:00'));
		const tasks = [
			makeTask({ path: 'Tasks/b.md', due_date: '2026-05-02', priority: 'Low', name: 'B' }),
			makeTask({ path: 'Tasks/a.md', due_date: '2026-05-01', priority: 'None', name: 'A' }),
			makeTask({ path: 'Tasks/c.md', due_date: '2026-05-01', priority: 'High', name: 'C' }),
		];

		const groups = applyGroup(tasks, { kind: 'date_buckets', field: 'due_date', preset: 'agenda' });
		const thisWeek = groups.find(group => group.key === 'this-week');

		expect(thisWeek?.tasks.map(task => task.name)).toEqual(['C', 'A', 'B']);
	});

	it('groups completed tasks by completion date buckets', () => {
		vi.setSystemTime(new Date('2026-04-30T12:00:00'));
		const tasks = [
			makeTask({ path: 'Tasks/completed-today.md', is_complete: true, completed: '2026-04-30' }),
			makeTask({ path: 'Tasks/completed-yesterday.md', is_complete: true, completed: '2026-04-29' }),
			makeTask({ path: 'Tasks/completed-week.md', is_complete: true, completed: '2026-04-28' }),
			makeTask({ path: 'Tasks/completed-earlier.md', is_complete: true, completed: '2026-04-10' }),
			makeTask({ path: 'Tasks/completed-last-year.md', is_complete: true, completed: '2025-12-31' }),
			makeTask({ path: 'Tasks/no-completed.md', is_complete: true, completed: null }),
		];

		const groups = applyGroup(tasks, { kind: 'date_buckets', field: 'completed', preset: 'logbook' });

		expect(groups.map(g => g.key)).toEqual([
			'today',
			'yesterday',
			'last-7-days',
			'2026-04',
			'2025-12',
			'no-date',
		]);
	});

	it('sorts tasks within logbook buckets by completed_date desc then priority', () => {
		vi.setSystemTime(new Date('2026-04-30T12:00:00'));
		const tasks = [
			makeTask({ path: 'Tasks/a.md', is_complete: true, completed: '2026-04-28', priority: 'Low', name: 'A' }),
			makeTask({ path: 'Tasks/b.md', is_complete: true, completed: '2026-04-28', priority: 'High', name: 'B' }),
			makeTask({ path: 'Tasks/c.md', is_complete: true, completed: '2026-04-28', priority: 'None', name: 'C' }),
		];

		const groups = applyGroup(tasks, { kind: 'date_buckets', field: 'completed', preset: 'logbook' });
		const lastWeek = groups.find(group => group.key === 'last-7-days');

		expect(lastWeek?.tasks.map(task => task.name)).toEqual(['B', 'A', 'C']);
	});
});

// ── applyQuery ────────────────────────────────────────────────────────────────

describe('applyQuery', () => {
	it('applies filter + sort + grouping together', () => {
		const tasks = [
			makeTask({ area: 'engineering', status: 'Active',  due_date: '2026-05-01' }),
			makeTask({ area: 'engineering', status: 'Blocked', due_date: '2026-04-10' }),
			makeTask({ area: 'general',     status: 'Active',  due_date: null }),
		];
		const query: QuerySpec = {
			filter: { logic: 'and', conditions: [{ field: 'area', operator: 'is', value: 'engineering' }] },
			sort:   [{ field: 'due_date', direction: 'asc' }],
			group:  { kind: 'field', field: 'status' },
		};
		const groups = applyQuery(tasks, query);
		// Only engineering tasks, grouped by status
		const total = groups.reduce((n, g) => n + g.tasks.length, 0);
		expect(total).toBe(2);
		expect(groups.map(g => g.key).sort()).toEqual(['Active', 'Blocked']);
	});

	it('readyFirst floats unblocked tasks above ones with an unfinished dependency', () => {
		const blocker = makeTask({ path: 'Tasks/blocker.md', name: 'Blocker', area: 'meta', is_complete: false });
		const finishedBlocker = makeTask({ path: 'Tasks/finished.md', name: 'Finished', area: 'meta', is_complete: true });
		const blockedTask = makeTask({ path: 'Tasks/blocked.md', name: 'Blocked', area: 'work', priority: 'High', depends_on: ['Tasks/blocker.md'] });
		const readyTask = makeTask({ path: 'Tasks/ready.md', name: 'Ready', area: 'work', priority: 'Low', depends_on: ['Tasks/finished.md'] });
		const tasks = [blockedTask, readyTask, blocker, finishedBlocker];

		const query: QuerySpec = {
			filter: { logic: 'and', conditions: [{ field: 'area', operator: 'is', value: 'work' }] },
			sort: [{ field: 'priority', direction: 'asc' }],
			group: { kind: 'none' },
			readyFirst: true,
		};
		const groups = applyQuery(tasks, query);
		// Priority sort alone would put Blocked (High) before Ready (Low); readyFirst overrides that.
		expect(groups[0].tasks.map((t) => t.name)).toEqual(['Ready', 'Blocked']);
	});

	it('respects limit — caps total results', () => {
		const tasks = [makeTask(), makeTask(), makeTask(), makeTask()];
		const query: QuerySpec = {
			filter:  { logic: 'and', conditions: [] },
			sort:    [],
			group:   { kind: 'none' },
			limit:   2,
		};
		const groups = applyQuery(tasks, query);
		expect(groups[0].tasks).toHaveLength(2);
	});

	it('respects limitPerGroup — caps results within each group', () => {
		const tasks = [
			makeTask({ area: 'engineering', priority: 'High',   name: 'A' }),
			makeTask({ area: 'engineering', priority: 'Low',    name: 'B' }),
			makeTask({ area: 'general',     priority: 'Medium', name: 'C' }),
		];
		const query: QuerySpec = {
			filter:       { logic: 'and', conditions: [] },
			sort:         [{ field: 'priority', direction: 'asc' }],
			group:        { kind: 'field', field: 'area' },
			limitPerGroup: 1,
		};
		const groups = applyQuery(tasks, query);
		for (const group of groups) {
			expect(group.tasks).toHaveLength(1);
		}
		// Within engineering, High priority wins
		expect(groups.find(g => g.key === 'engineering')?.tasks[0].name).toBe('A');
	});

	it('applies search before filter conditions', () => {
		const tasks = [
			makeTask({ name: 'Fix auth bug', area: 'engineering' }),
			makeTask({ name: 'Write docs',   area: 'engineering' }),
		];
		const query: QuerySpec = {
			filter:  { logic: 'and', conditions: [{ field: 'area', operator: 'is', value: 'engineering' }] },
			sort:    [],
			group:   { kind: 'none' },
			search:  'auth',
		};
		expect(applyQuery(tasks, query)[0].tasks).toHaveLength(1);
	});

	it('supports agenda bucket grouping through QuerySpec', () => {
		vi.setSystemTime(new Date('2026-04-29T12:00:00'));
		const tasks = [
			makeTask({ path: 'Tasks/today.md', due_date: '2026-04-29' }),
			makeTask({ path: 'Tasks/later.md', due_date: '2026-05-20' }),
		];
		const query: QuerySpec = {
			filter: { logic: 'and', conditions: [] },
			sort: [],
			group: { kind: 'date_buckets', field: 'due_date', preset: 'agenda' },
		};

		const groups = applyQuery(tasks, query);

		expect(groups.map(group => group.key)).toEqual(['today', 'later']);
	});

	it('buckets a task with no due date into its schedule-inferred bucket, not "no-date"', () => {
		vi.setSystemTime(new Date('2026-04-29T12:00:00'));
		const tasks = [
			makeTask({ path: 'Tasks/inferred.md', due_date: null }),
			makeTask({ path: 'Tasks/undated.md', due_date: null }),
		];
		const query: QuerySpec = {
			filter: { logic: 'and', conditions: [] },
			sort: [],
			group: { kind: 'date_buckets', field: 'due_date', preset: 'agenda' },
		};
		const schedule = new Map<string, ResolvedTaskDate>([
			['Tasks/inferred.md', { start: new Date('2026-04-29T00:00:00'), end: new Date('2026-04-29T00:00:00'), isInferred: true, tentative: false }],
		]);

		const groups = applyQuery(tasks, query, schedule);

		expect(groups.find(g => g.key === 'today')?.tasks.map(t => t.path)).toEqual(['Tasks/inferred.md']);
		expect(groups.find(g => g.key === 'no-date')?.tasks.map(t => t.path)).toEqual(['Tasks/undated.md']);
	});

	it('sorts an undated-but-inferred task by its resolved date rather than always-last', () => {
		vi.setSystemTime(new Date('2026-04-29T12:00:00'));
		const tasks = [
			makeTask({ path: 'Tasks/explicit.md', name: 'Explicit', due_date: '2026-05-02' }),
			makeTask({ path: 'Tasks/inferred.md', name: 'Inferred', due_date: null }),
		];
		const query: QuerySpec = {
			filter: { logic: 'and', conditions: [] },
			sort: [{ field: 'due_date', direction: 'asc' }],
			group: { kind: 'date_buckets', field: 'due_date', preset: 'agenda' },
		};
		const schedule = new Map<string, ResolvedTaskDate>([
			['Tasks/inferred.md', { start: new Date('2026-05-01T00:00:00'), end: new Date('2026-05-01T00:00:00'), isInferred: true, tentative: false }],
		]);

		const groups = applyQuery(tasks, query, schedule);
		const thisWeek = groups.find(g => g.key === 'this-week');

		expect(thisWeek?.tasks.map(t => t.name)).toEqual(['Inferred', 'Explicit']);
	});

	it('defaults grouped queries to sort within each group', () => {
		const tasks = [
			makeTask({ name: 'eng-low', area: 'engineering', priority: 'Low' }),
			makeTask({ name: 'gen-high', area: 'general', priority: 'High' }),
			makeTask({ name: 'eng-high', area: 'engineering', priority: 'High' }),
			makeTask({ name: 'gen-low', area: 'general', priority: 'Low' }),
		];

		const query: QuerySpec = {
			filter: { logic: 'and', conditions: [] },
			sort: [{ field: 'priority', direction: 'asc' }],
			group: { kind: 'field', field: 'area' },
		};

		const groups = applyQuery(tasks, query);
		expect(groups.find((g) => g.key === 'engineering')?.tasks.map((t) => t.name)).toEqual(['eng-high', 'eng-low']);
		expect(groups.find((g) => g.key === 'general')?.tasks.map((t) => t.name)).toEqual(['gen-high', 'gen-low']);
	});

	it('supports global sort scope for grouped queries', () => {
		const tasks = [
			makeTask({ name: 'eng-low', area: 'engineering', priority: 'Low' }),
			makeTask({ name: 'gen-high', area: 'general', priority: 'High' }),
			makeTask({ name: 'eng-high', area: 'engineering', priority: 'High' }),
			makeTask({ name: 'gen-low', area: 'general', priority: 'Low' }),
		];

		const query: QuerySpec = {
			filter: { logic: 'and', conditions: [] },
			sort: [{ field: 'priority', direction: 'asc' }],
			sortScope: 'global',
			group: { kind: 'field', field: 'area' },
			limit: 2,
		};

		const groups = applyQuery(tasks, query);
		expect(groups.find((g) => g.key === 'engineering')?.tasks.map((t) => t.name)).toEqual(['eng-high']);
		expect(groups.find((g) => g.key === 'general')?.tasks.map((t) => t.name)).toEqual(['gen-high']);
	});
});

// ── Injected clock (DT-1) ─────────────────────────────────────────────────────

describe('QueryContext.today', () => {
	afterEach(() => vi.useRealTimers());

	it('buckets against the injected date, not the wall clock', () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date('2030-01-01T12:00:00'));
		const tasks = [makeTask({ due_date: '2026-04-29' })];
		const groups = applyGroup(
			tasks,
			{ kind: 'date_buckets', field: 'due_date', preset: 'agenda' },
			null,
			undefined,
			{ today: '2026-04-29' },
		);
		expect(groups.map(g => g.key)).toEqual(['today']);
	});

	it('resolves relative filter values against the injected date', () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date('2030-01-01T12:00:00'));
		const tasks = [makeTask({ due_date: '2026-05-06' })];
		const spec: FilterSpec = {
			logic: 'and',
			conditions: [{ field: 'due_date', operator: 'is', value: '+7d' }],
		};
		expect(applyFilter(tasks, spec, undefined, undefined, { today: '2026-04-29' })).toHaveLength(1);
		expect(applyFilter(tasks, spec, undefined, undefined, { today: '2026-04-30' })).toHaveLength(0);
	});

	it('buckets the logbook against the injected date', () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date('2030-01-01T12:00:00'));
		const tasks = [makeTask({ completed: '2026-04-29' })];
		const groups = applyGroup(
			tasks,
			{ kind: 'date_buckets', field: 'completed', preset: 'logbook' },
			null,
			undefined,
			{ today: '2026-04-30' },
		);
		expect(groups.map(g => g.key)).toEqual(['yesterday']);
	});
});
