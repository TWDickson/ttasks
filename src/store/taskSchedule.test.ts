import { describe, expect, it } from 'vitest';
import type { Task } from '../types';
import { buildTaskSchedule, effectiveDueDate, resolveAtRiskFinish, resolveProjectedSchedule, resolveInferredDueDate } from './taskSchedule';
import type { ResolvedTaskDate } from './graph/taskGraphDates';

function makeTask(overrides: Partial<Task> & Pick<Task, 'path' | 'name'>): Task {
	return {
		id: overrides.path.slice(0, 6),
		slug: 'task',
		type: 'task',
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
		is_inbox: false,
		status_changed: null,
		...overrides,
	};
}

function resolvedDate(start: string, end: string, isInferred: boolean): ResolvedTaskDate {
	return {
		start: new Date(`${start}T00:00:00`),
		end: new Date(`${end}T00:00:00`),
		isInferred,
	};
}

describe('buildTaskSchedule', () => {
	it('memoizes on the tasks array identity', () => {
		const tasks = [makeTask({ path: 'Tasks/a.md', name: 'A', due_date: '2026-04-05' })];
		const first = buildTaskSchedule(tasks);
		const second = buildTaskSchedule(tasks);
		expect(second).toBe(first);
	});

	it('recomputes for a new array identity', () => {
		const a = [makeTask({ path: 'Tasks/a.md', name: 'A', due_date: '2026-04-05' })];
		const b = [makeTask({ path: 'Tasks/a.md', name: 'A', due_date: '2026-04-05' })];
		expect(buildTaskSchedule(b)).not.toBe(buildTaskSchedule(a));
	});

	it('does not cache when allTasks options are passed', () => {
		const tasks = [makeTask({ path: 'Tasks/a.md', name: 'A', due_date: '2026-04-05' })];
		const withOptions = buildTaskSchedule(tasks, { allTasks: tasks });
		const cached = buildTaskSchedule(tasks);
		expect(withOptions).not.toBe(cached);
	});

	it('reuses the cache for the same calendar-config signature', () => {
		const tasks = [makeTask({ path: 'Tasks/a.md', name: 'A', due_date: '2026-04-05' })];
		const config = { holidays: ['2026-04-06'], areaWorkweek: { Work: true } };
		const first = buildTaskSchedule(tasks, { calendarConfig: config });
		const second = buildTaskSchedule(tasks, { calendarConfig: { holidays: ['2026-04-06'], areaWorkweek: { Work: true } } });
		expect(second).toBe(first);
	});

	it('invalidates the cache when the calendar config changes', () => {
		const tasks = [makeTask({ path: 'Tasks/a.md', name: 'A', due_date: '2026-04-05' })];
		const first = buildTaskSchedule(tasks, { calendarConfig: { holidays: [], areaWorkweek: {} } });
		const second = buildTaskSchedule(tasks, { calendarConfig: { holidays: ['2026-04-06'], areaWorkweek: {} } });
		expect(second).not.toBe(first);
	});

	it('invalidates the cache when recurring holidays change', () => {
		const tasks = [makeTask({ path: 'Tasks/a.md', name: 'A', due_date: '2026-04-05' })];
		const first = buildTaskSchedule(tasks, { calendarConfig: { holidays: [], recurringHolidays: [], areaWorkweek: {} } });
		const second = buildTaskSchedule(tasks, { calendarConfig: { holidays: [], recurringHolidays: ['04-06'], areaWorkweek: {} } });
		expect(second).not.toBe(first);
	});

	it('propagates dates through a dependency chain', () => {
		const tasks = [
			makeTask({ path: 'Tasks/a.md', name: 'A', start_date: '2026-04-01', due_date: '2026-04-03' }),
			makeTask({ path: 'Tasks/b.md', name: 'B', depends_on: ['Tasks/a'], estimated_days: 2 }),
		];
		const schedule = buildTaskSchedule(tasks);
		expect(schedule.has('Tasks/b.md')).toBe(true);
		expect(schedule.get('Tasks/b.md')?.isInferred).toBe(true);
	});
});

describe('resolveProjectedSchedule', () => {
	it('returns null when there is no resolution', () => {
		expect(resolveProjectedSchedule({ due_date: null }, undefined)).toBeNull();
	});

	it('shows when the schedule is inferred', () => {
		const result = resolveProjectedSchedule({ due_date: null }, resolvedDate('2026-04-10', '2026-04-12', true));
		expect(result).toEqual({ start: '2026-04-10', end: '2026-04-12', isInferred: true });
	});

	it('shows when the resolved end differs from the explicit due date (e.g. estimate)', () => {
		const result = resolveProjectedSchedule({ due_date: '2026-04-10' }, resolvedDate('2026-04-08', '2026-04-12', false));
		expect(result).toMatchObject({ end: '2026-04-12', isInferred: false });
	});

	it('hides when explicit due date already matches the resolution', () => {
		expect(resolveProjectedSchedule({ due_date: '2026-04-12' }, resolvedDate('2026-04-10', '2026-04-12', false))).toBeNull();
	});
});

describe('resolveInferredDueDate', () => {
	it('returns the projected end for an incomplete, date-less task with a resolution', () => {
		expect(resolveInferredDueDate({ due_date: null, is_complete: false }, resolvedDate('2026-04-10', '2026-04-12', true))).toBe('2026-04-12');
	});

	it('returns null when the task has an explicit due date', () => {
		expect(resolveInferredDueDate({ due_date: '2026-04-10', is_complete: false }, resolvedDate('2026-04-10', '2026-04-12', true))).toBeNull();
	});

	it('returns null for a completed task', () => {
		expect(resolveInferredDueDate({ due_date: null, is_complete: true }, resolvedDate('2026-04-10', '2026-04-12', false))).toBeNull();
	});

	it('returns null when there is no resolution', () => {
		expect(resolveInferredDueDate({ due_date: null, is_complete: false }, undefined)).toBeNull();
	});
});

describe('At risk: the chain finishes after an explicit due date', () => {
	// A ends Apr 10; B can't start before Apr 11 and takes 3 days (no weekend skip).
	const a = makeTask({ path: 'Tasks/a.md', name: 'A', due_date: '2026-04-10' });

	it('records the earliest finish, keeps the due date, and schedules dependents from it', () => {
		const b = makeTask({ path: 'Tasks/b.md', name: 'B', depends_on: ['Tasks/a'], due_date: '2026-04-11', estimated_days: 3 });
		const c = makeTask({ path: 'Tasks/c.md', name: 'C', depends_on: ['Tasks/b'] });
		const schedule = buildTaskSchedule([a, b, c]);
		expect(resolveAtRiskFinish(b, schedule.get(b.path))).toBe('2026-04-13');
		// Listed under its own due date…
		expect(effectiveDueDate(b, schedule.get(b.path))).toBe('2026-04-11');
		// …while C plans from the realistic finish.
		expect(effectiveDueDate(c, schedule.get(c.path))).toBe('2026-04-14');
	});

	it('is not at risk when the work fits before the due date', () => {
		const b = makeTask({ path: 'Tasks/b.md', name: 'B', depends_on: ['Tasks/a'], due_date: '2026-04-15', estimated_days: 3 });
		const schedule = buildTaskSchedule([a, b]);
		expect(resolveAtRiskFinish(b, schedule.get(b.path))).toBeNull();
		expect(schedule.get(b.path)?.end).toEqual(new Date('2026-04-15T00:00:00'));
	});

	it('is not at risk when the start is explicit, or with no dependencies', () => {
		const pinned = makeTask({ path: 'Tasks/b.md', name: 'B', depends_on: ['Tasks/a'], start_date: '2026-04-01', due_date: '2026-04-02', estimated_days: 5 });
		const lone = makeTask({ path: 'Tasks/d.md', name: 'D', due_date: '2026-04-02', estimated_days: 5 });
		const schedule = buildTaskSchedule([a, pinned, lone]);
		expect(resolveAtRiskFinish(pinned, schedule.get(pinned.path))).toBeNull();
		expect(resolveAtRiskFinish(lone, schedule.get(lone.path))).toBeNull();
	});

	it('is never at risk once complete', () => {
		const b = makeTask({ path: 'Tasks/b.md', name: 'B', depends_on: ['Tasks/a'], due_date: '2026-04-05', is_complete: true, completed: '2026-04-12' });
		const schedule = buildTaskSchedule([a, b]);
		expect(resolveAtRiskFinish(b, schedule.get(b.path))).toBeNull();
	});
});

describe('effectiveDueDate', () => {
	it('prefers the explicit due date, then the projection, else null', () => {
		expect(effectiveDueDate({ due_date: '2026-04-09' }, resolvedDate('2026-04-01', '2026-04-20', true))).toBe('2026-04-09');
		expect(effectiveDueDate({ due_date: null }, resolvedDate('2026-04-01', '2026-04-20', true))).toBe('2026-04-20');
		expect(effectiveDueDate({ due_date: null }, undefined)).toBeNull();
	});
});
