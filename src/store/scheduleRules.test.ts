import { describe, expect, it } from 'vitest';
import type { Task } from '../types';
import { computeImpediments } from '../query/taskImpediment';
import { buildTodayPlan } from '../query/todayPlan';
import { formatDateISO } from '../utils/dateUtils';
import { statusFlags } from '../utils/taskClosed';
import { buildTaskSchedule, dueState, effectiveDueDate, resolveAtRiskFinish } from './taskSchedule';

/**
 * The scheduling rules as a user would state them (2026-12-17), one test per
 * acceptance case. Work skips weekends here; there are no holidays.
 */
const THURSDAY = '2026-12-17';
const STATUSES = { startStatus: 'In Progress', blockStatus: 'Blocked', holdStatus: 'Hold', futureStatus: 'Future' };

function task(id: string, overrides: Partial<Task> = {}): Task {
	const status = overrides.status ?? 'Active';
	return {
		id, slug: id, path: `Tasks/${id}.md`, type: 'task', name: id, area: 'Work', status, priority: 'None',
		labels: [], parent_task: null, depends_on: [], blocks: [], blocked_reason: '', assigned_to: '', source: '',
		start_date: null, due_date: null, due_time: null, estimated_days: null, created: '2026-09-01', completed: null,
		repeat: null, notes: '', is_inbox: false, status_changed: '2026-09-01',
		...statusFlags(status, { completion: 'Done', cancelled: 'Cancelled' }),
		...overrides,
	};
}
const after = (...ids: string[]) => ids.map((id) => `Tasks/${id}.md`);
const done = (id: string, completed: string) => task(id, { status: 'Done', completed });

function scheduleOf(tasks: Task[], today = THURSDAY) {
	return buildTaskSchedule(tasks, { today, statuses: STATUSES, calendarConfig: { holidays: [], areaWorkweek: { Work: true } } });
}
/** "start – end" for one task, or null when it has no dates. */
function datesOf(tasks: Task[], id: string, today = THURSDAY): string | null {
	const found = scheduleOf(tasks, today).get(`Tasks/${id}.md`);
	return found ? `${formatDateISO(found.start)} – ${formatDateISO(found.end)}` : null;
}
function todayOf(tasks: Task[]) {
	return buildTodayPlan({
		tasks, allTasks: tasks, schedule: scheduleOf(tasks), impediments: computeImpediments(tasks, STATUSES),
		startStatus: 'In Progress', today: THURSDAY, slipThresholdDays: 7,
	});
}

describe('scheduling rules', () => {
	it('1. starts waiting work today, not when its dependency finished months ago', () => {
		const tasks = [done('dep', '2026-09-17'), task('t', { estimated_days: 8, depends_on: after('dep') })];
		expect(datesOf(tasks, 't')).toBe('2026-12-17 – 2026-12-28');
	});

	it('2. plans a chain with no dates from today', () => {
		const tasks = [task('x', { estimated_days: 2 }), task('y', { estimated_days: 3, depends_on: after('x') })];
		expect(datesOf(tasks, 'x')).toBe('2026-12-17 – 2026-12-18');
		expect(datesOf(tasks, 'y')).toBe('2026-12-21 – 2026-12-23');
	});

	it('3. gives a dependency with no estimate one day', () => {
		const tasks = [task('u'), task('v', { estimated_days: 1, depends_on: after('u') })];
		expect(datesOf(tasks, 'u')).toBe('2026-12-17 – 2026-12-17');
		expect(datesOf(tasks, 'v')).toBe('2026-12-18 – 2026-12-18');
	});

	it('4. reads a start date as "not before": the chain can still push it later', () => {
		const tasks = [
			task('dep', { due_date: '2026-12-28' }),
			task('t', { start_date: '2026-12-21', estimated_days: 2, depends_on: after('dep') }),
		];
		expect(datesOf(tasks, 't')).toBe('2026-12-29 – 2026-12-30');
	});

	it('5. keeps the real start of started work, and finishes it today at the earliest', () => {
		const t = task('t', { status: 'In Progress', start_date: '2026-12-01', estimated_days: 3 });
		expect(datesOf([t], 't')).toBe('2026-12-01 – 2026-12-17');
		expect(dueState(t, THURSDAY)).toBeNull();
		// With no start date, when it was started.
		expect(datesOf([{ ...t, start_date: null, status_changed: '2026-12-08' }], 't')).toBe('2026-12-08 – 2026-12-17');
	});

	it('6. keeps a due date the chain can\'t meet, and gives the earliest finish', () => {
		const t = task('t', { due_date: '2026-12-24', estimated_days: 1, depends_on: after('dep') });
		const resolved = scheduleOf([task('dep', { due_date: '2026-12-28' }), t]).get(t.path);
		expect(effectiveDueDate(t, resolved)).toBe('2026-12-24');
		expect(resolveAtRiskFinish(t, resolved)).toBe('2026-12-29');
	});

	it('7. plans what waits on an overdue task from today', () => {
		const g = task('g', { due_date: '2026-12-10' });
		const h = task('h', { estimated_days: 1, depends_on: after('g') });
		expect(dueState(g, THURSDAY)).toBe('overdue');
		expect(datesOf([g, h], 'h')).toBe('2026-12-18 – 2026-12-18');
		expect(todayOf([g, h]).overdue.map((entry) => entry.id)).toEqual(['g']);
	});

	it('8. never plans a dependent before the work it waits on', () => {
		const tasks = [
			done('dep', '2026-12-11'),
			task('a', { estimated_days: 3, depends_on: after('dep') }),
			task('b', { estimated_days: 1, depends_on: after('a') }),
		];
		expect(datesOf(tasks, 'a')).toBe('2026-12-17 – 2026-12-21');
		expect(datesOf(tasks, 'b')).toBe('2026-12-22 – 2026-12-22');
		expect(todayOf(tasks).nextUp.map((entry) => entry.id)).toEqual(['a']);
	});

	it('9. projects parked work the same way, marked tentative and kept off the day lists', () => {
		const t = task('t', { status: 'Future', estimated_days: 8, depends_on: after('dep') });
		const behind = task('behind', { depends_on: after('t') });
		const tasks = [done('dep', '2026-09-17'), t, behind];
		expect(datesOf(tasks, 't')).toBe('2026-12-17 – 2026-12-28');
		const schedule = scheduleOf(tasks);
		expect(schedule.get(t.path)?.tentative).toBe(true);
		expect(schedule.get(behind.path)?.tentative).toBe(true);
		expect(effectiveDueDate(t, schedule.get(t.path))).toBeNull();
		expect(todayOf(tasks)).toMatchObject({ dueToday: [], nextUp: [] });
		// A start date of its own is a plan, so it is listed.
		const planned = { ...t, start_date: '2026-12-21' };
		expect(effectiveDueDate(planned, scheduleOf([planned]).get(planned.path))).toBe('2026-12-30');
	});

	it('10. treats a cancelled dependency as out of the way', () => {
		const dropped = task('dropped', { status: 'Cancelled', due_date: '2026-12-30', estimated_days: 5 });
		const tasks = [dropped, task('t', { estimated_days: 1, depends_on: after('dropped') })];
		expect(datesOf(tasks, 'dropped')).toBeNull();
		expect(datesOf(tasks, 't')).toBe('2026-12-17 – 2026-12-17');
		expect(todayOf(tasks).nextUp.map((entry) => entry.id)).toEqual(['t']);
	});

	it('11. gives a task with no date, estimate or dependency no date', () => {
		expect(datesOf([task('t')], 't')).toBeNull();
		// Its only dependency being cancelled doesn't count as a chain.
		expect(datesOf([task('gone', { status: 'Cancelled' }), task('t', { depends_on: after('gone') })], 't')).toBeNull();
	});

	it('12. starts on the next working day when today isn\'t one', () => {
		expect(datesOf([task('t', { estimated_days: 1 })], 't', '2026-12-19')).toBe('2026-12-21 – 2026-12-21');
	});

	it('13. moves with the day', () => {
		const tasks = [task('t', { estimated_days: 1 })];
		expect(datesOf(tasks, 't')).toBe('2026-12-17 – 2026-12-17');
		expect(datesOf(tasks, 't', '2026-12-18')).toBe('2026-12-18 – 2026-12-18');
	});

	it('counts back from a lone due date, and says when the estimate no longer fits', () => {
		expect(datesOf([task('t', { due_date: '2026-12-30', estimated_days: 3 })], 't')).toBe('2026-12-28 – 2026-12-30');
		const tight = task('t', { due_date: '2026-12-18', estimated_days: 4 });
		expect(resolveAtRiskFinish(tight, scheduleOf([tight]).get(tight.path))).toBe('2026-12-22');
	});

	it('gives a project with only a start date no finish', () => {
		expect(datesOf([task('p', { type: 'project', start_date: '2026-12-21' })], 'p')).toBeNull();
	});
});
