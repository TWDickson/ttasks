import { describe, expect, it } from 'vitest';
import type { Task } from '../types';
import { buildTaskSchedule, checkBackState, effectiveDueDate, forecastDate, resolveAtRiskFinish, resolveProjectedSchedule, resolveInferredDueDate } from './taskSchedule';
import type { ResolvedTaskDate } from './graph/taskGraphDates';

const TODAY = '2026-04-01';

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
		tentative: false,
	};
}

describe('buildTaskSchedule', () => {
	it('memoizes on the tasks array identity', () => {
		const tasks = [makeTask({ path: 'Tasks/a.md', name: 'A', due_date: '2026-04-05' })];
		const first = buildTaskSchedule(tasks, { today: TODAY });
		const second = buildTaskSchedule(tasks, { today: TODAY });
		expect(second).toBe(first);
	});

	it('recomputes for a new array identity', () => {
		const a = [makeTask({ path: 'Tasks/a.md', name: 'A', due_date: '2026-04-05' })];
		const b = [makeTask({ path: 'Tasks/a.md', name: 'A', due_date: '2026-04-05' })];
		expect(buildTaskSchedule(b, { today: TODAY })).not.toBe(buildTaskSchedule(a, { today: TODAY }));
	});

	it('recomputes when the day or the status names change', () => {
		const tasks = [makeTask({ path: 'Tasks/a.md', name: 'A', estimated_days: 1 })];
		const statuses = { startStatus: 'In Progress', blockStatus: 'Blocked', holdStatus: 'Hold', futureStatus: 'Future' };
		const first = buildTaskSchedule(tasks, { today: TODAY, statuses });
		expect(buildTaskSchedule(tasks, { today: TODAY, statuses: { ...statuses } })).toBe(first);
		expect(buildTaskSchedule(tasks, { today: TODAY, statuses: { ...statuses, futureStatus: null } })).not.toBe(first);
		expect(buildTaskSchedule(tasks, { today: '2026-04-02', statuses })).not.toBe(first);
	});

	it('reuses the cache for the same calendar-config signature', () => {
		const tasks = [makeTask({ path: 'Tasks/a.md', name: 'A', due_date: '2026-04-05' })];
		const config = { holidays: ['2026-04-06'], areaWorkweek: { Work: true } };
		const first = buildTaskSchedule(tasks, { today: TODAY, calendarConfig: config });
		const second = buildTaskSchedule(tasks, { today: TODAY, calendarConfig: { holidays: ['2026-04-06'], areaWorkweek: { Work: true } } });
		expect(second).toBe(first);
	});

	it('invalidates the cache when the calendar config changes', () => {
		const tasks = [makeTask({ path: 'Tasks/a.md', name: 'A', due_date: '2026-04-05' })];
		const first = buildTaskSchedule(tasks, { today: TODAY, calendarConfig: { holidays: [], areaWorkweek: {} } });
		const second = buildTaskSchedule(tasks, { today: TODAY, calendarConfig: { holidays: ['2026-04-06'], areaWorkweek: {} } });
		expect(second).not.toBe(first);
	});

	it('invalidates the cache when recurring holidays change', () => {
		const tasks = [makeTask({ path: 'Tasks/a.md', name: 'A', due_date: '2026-04-05' })];
		const first = buildTaskSchedule(tasks, { today: TODAY, calendarConfig: { holidays: [], recurringHolidays: [], areaWorkweek: {} } });
		const second = buildTaskSchedule(tasks, { today: TODAY, calendarConfig: { holidays: [], recurringHolidays: ['04-06'], areaWorkweek: {} } });
		expect(second).not.toBe(first);
	});

	it('propagates dates through a dependency chain', () => {
		const tasks = [
			makeTask({ path: 'Tasks/a.md', name: 'A', start_date: '2026-04-01', due_date: '2026-04-03' }),
			makeTask({ path: 'Tasks/b.md', name: 'B', depends_on: ['Tasks/a'], estimated_days: 2 }),
		];
		const schedule = buildTaskSchedule(tasks, { today: TODAY });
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
		const schedule = buildTaskSchedule([a, b, c], { today: TODAY });
		expect(resolveAtRiskFinish(b, schedule.get(b.path))).toBe('2026-04-13');
		// Listed under its own due date…
		expect(effectiveDueDate(b, schedule.get(b.path))).toBe('2026-04-11');
		// …while C plans from the realistic finish.
		expect(effectiveDueDate(c, schedule.get(c.path))).toBe('2026-04-14');
	});

	it('is not at risk when the work fits before the due date', () => {
		const b = makeTask({ path: 'Tasks/b.md', name: 'B', depends_on: ['Tasks/a'], due_date: '2026-04-15', estimated_days: 3 });
		const schedule = buildTaskSchedule([a, b], { today: TODAY });
		expect(resolveAtRiskFinish(b, schedule.get(b.path))).toBeNull();
		expect(schedule.get(b.path)?.end).toEqual(new Date('2026-04-15T00:00:00'));
	});

	it('counts the estimate and an explicit start too, with no dependency involved', () => {
		const pinned = makeTask({ path: 'Tasks/b.md', name: 'B', start_date: '2026-04-08', due_date: '2026-04-09', estimated_days: 5 });
		const lone = makeTask({ path: 'Tasks/d.md', name: 'D', due_date: '2026-04-02', estimated_days: 5 });
		const unsized = makeTask({ path: 'Tasks/e.md', name: 'E', due_date: '2026-03-20' });
		const schedule = buildTaskSchedule([pinned, lone, unsized], { today: TODAY });
		expect(resolveAtRiskFinish(pinned, schedule.get(pinned.path))).toBe('2026-04-12');
		expect(resolveAtRiskFinish(lone, schedule.get(lone.path))).toBe('2026-04-05');
		// Already late with nothing in its way: overdue, not at risk.
		expect(resolveAtRiskFinish(unsized, schedule.get(unsized.path))).toBeNull();
	});

	it('is never at risk once complete', () => {
		const b = makeTask({ path: 'Tasks/b.md', name: 'B', depends_on: ['Tasks/a'], due_date: '2026-04-05', is_complete: true, completed: '2026-04-12' });
		const schedule = buildTaskSchedule([a, b], { today: TODAY });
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

describe('check-back dates', () => {
	const parked = (overrides: Partial<Task>) => makeTask({ path: 'Tasks/p.md', name: 'P', status: 'Hold', ...overrides });

	it('is due from its day on, and never on closed work', () => {
		expect(checkBackState(parked({ check_back: '2026-04-02' }), TODAY)).toBe('upcoming');
		expect(checkBackState(parked({ check_back: TODAY }), TODAY)).toBe('due');
		expect(checkBackState(parked({ check_back: '2026-03-01' }), TODAY)).toBe('due');
		expect(checkBackState(parked({ check_back: TODAY, is_cancelled: true }), TODAY)).toBeNull();
		expect(checkBackState(parked({}), TODAY)).toBeNull();
	});

	it('Forecast lists the task then, or on an earlier due date; a passed one counts as today', () => {
		expect(forecastDate(parked({ check_back: '2026-04-08' }), undefined, TODAY)).toBe('2026-04-08');
		expect(forecastDate(parked({ check_back: '2026-04-08', due_date: '2026-04-20' }), undefined, TODAY)).toBe('2026-04-08');
		expect(forecastDate(parked({ check_back: '2026-04-08', due_date: '2026-04-05' }), undefined, TODAY)).toBe('2026-04-05');
		expect(forecastDate(parked({ check_back: '2026-03-01' }), undefined, TODAY)).toBe(TODAY);
	});

	it('never moves the schedule', () => {
		const dates = (check_back: string | null) => [...buildTaskSchedule([
			parked({ check_back }), makeTask({ path: 'Tasks/q.md', name: 'Q', depends_on: ['Tasks/p.md'] }),
		], { today: TODAY })].map(([path, entry]) => [path, entry.start, entry.end]);
		expect(dates('2026-05-01')).toEqual(dates(null));
	});
});
