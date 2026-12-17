import { describe, expect, it } from 'vitest';
import type { Task } from '../types';
import type { ResolvedTaskDate } from '../store/taskSchedule';
import { computeImpediments, type ImpedimentStatuses } from './taskImpediment';
import { buildTodayPlan } from './todayPlan';

const TODAY = '2026-12-09';
const STATUSES: ImpedimentStatuses = { blockStatus: 'Blocked', holdStatus: 'Hold', futureStatus: 'Future' };

function task(id: string, overrides: Partial<Task> = {}): Task {
	return {
		id,
		slug: id,
		path: `Tasks/${id}.md`,
		type: 'task',
		name: `Task ${id}`,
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
		created: '2026-11-01',
		completed: null,
		repeat: null,
		notes: '',
		is_complete: false,
		is_inbox: false,
		status_changed: null,
		...overrides,
	};
}

function day(iso: string): Date {
	return new Date(`${iso}T00:00:00`);
}

function plan(tasks: Task[], schedule = new Map<string, ResolvedTaskDate>(), nextUpLimit?: number) {
	return buildTodayPlan({
		tasks,
		allTasks: tasks,
		schedule,
		impediments: computeImpediments(tasks, STATUSES),
		startStatus: 'In Progress',
		today: TODAY,
		slipThresholdDays: 7,
		nextUpLimit,
	});
}

const names = (tasks: Task[]) => tasks.map((t) => t.id);

describe('buildTodayPlan — sections', () => {
	it('lists in-progress work once, never again under Due', () => {
		const p = plan([
			task('a', { status: 'In Progress', due_date: '2026-12-01' }),
			task('b', { due_date: '2026-12-01' }),
			task('c', { due_date: TODAY }),
		]);
		expect(names(p.inProgress)).toEqual(['a']);
		expect(names(p.overdue)).toEqual(['b']);
		expect(p.overdueCount).toBe(2);
		expect(p.slippedCount).toBe(2);
		expect(names(p.dueToday)).toEqual(['c']);
	});

	it('never calls a projection due: ready work belongs to Next up', () => {
		const schedule = new Map([['Tasks/p.md', { start: day(TODAY), end: day(TODAY), isInferred: true, tentative: false }]]);
		const p = plan([task('p')], schedule);
		expect(p.overdue).toEqual([]);
		expect(p.dueToday).toEqual([]);
		expect(names(p.nextUp)).toEqual(['p']);
	});

	it('counts a plan that ran out long enough ago as slipped, not overdue', () => {
		const slipped = (from: string) => plan([task('p')], new Map([
			['Tasks/p.md', { start: day(TODAY), end: day(TODAY), isInferred: true, tentative: false, slippedFrom: day(from) }],
		]));
		expect(slipped('2026-12-02')).toMatchObject({ overdueCount: 0, slippedCount: 1 });
		expect(slipped('2026-12-03').slippedCount).toBe(0);
	});

	it('orders overdue most-late first', () => {
		const p = plan([
			task('recent', { due_date: '2026-12-08' }),
			task('oldest', { due_date: '2026-11-01' }),
		]);
		expect(names(p.overdue)).toEqual(['oldest', 'recent']);
	});

	it('leaves closed tasks out of every section', () => {
		const p = plan([
			task('done', { is_complete: true, status: 'Completed', due_date: TODAY }),
			task('dropped', { is_cancelled: true, status: 'Cancelled', due_date: TODAY }),
		]);
		expect(p.dueToday).toEqual([]);
		expect(p.nextUp).toEqual([]);
	});
});

describe('buildTodayPlan — Next up', () => {
	it('only offers ready work', () => {
		const blocker = task('blocker');
		const p = plan([
			blocker,
			task('waits', { depends_on: ['Tasks/blocker.md'] }),
			task('held', { status: 'Hold' }),
			task('under-held', { depends_on: ['Tasks/held.md'] }),
			task('later', { start_date: '2026-12-20' }),
		]);
		expect(names(p.nextUp)).toEqual(['blocker']);
	});

	it('ranks dated above undated, then priority, then what it unblocks', () => {
		const p = plan([
			task('undated-high', { priority: 'High' }),
			task('dated-low', { priority: 'Low', due_date: '2026-12-20' }),
			task('dated-high', { priority: 'High', due_date: '2026-12-30' }),
			task('undated-key', { priority: 'Medium' }),
			task('undated-plain', { priority: 'Medium' }),
			task('dependent', { depends_on: ['Tasks/undated-key.md'] }),
		]);
		expect(names(p.nextUp)).toEqual(['dated-high', 'dated-low', 'undated-high', 'undated-key', 'undated-plain']);
	});

	it('caps the list but reports how many were ready', () => {
		const p = plan(['a', 'b', 'c', 'd'].map((id) => task(id)), new Map(), 2);
		expect(p.nextUp).toHaveLength(2);
		expect(p.readyCount).toBe(4);
	});

	it('does not repeat a task already listed as due', () => {
		const p = plan([task('due', { due_date: TODAY }), task('free')]);
		expect(names(p.nextUp)).toEqual(['free']);
	});
});

describe('buildTodayPlan — projects', () => {
	const project = task('proj', { type: 'project', name: 'Relaunch' });
	const parent = '[[Tasks/proj|Relaunch]]';

	it('counts progress and names the next ready task', () => {
		const p = plan([
			project,
			task('done', { parent_task: parent, is_complete: true, status: 'Completed' }),
			task('dropped', { parent_task: parent, is_cancelled: true, status: 'Cancelled' }),
			task('first', { parent_task: parent, priority: 'High' }),
			task('second', { parent_task: parent, depends_on: ['Tasks/first.md'] }),
		]);
		expect(p.projects).toHaveLength(1);
		const card = p.projects[0];
		expect(card.done).toBe(1);
		expect(card.total).toBe(3);
		expect(card.next?.id).toBe('first');
	});

	it('flags what needs attention, in a fixed order', () => {
		const schedule = new Map([['Tasks/risky.md', { start: day('2026-12-10'), end: day('2026-12-15'), isInferred: true, tentative: false, atRiskFinish: day('2026-12-15') }]]);
		const p = plan([
			project,
			task('late', { parent_task: parent, due_date: '2026-12-01' }),
			task('stuck', { parent_task: parent, status: 'Blocked' }),
			task('paused', { parent_task: parent, status: 'Hold' }),
			task('risky', { parent_task: parent, due_date: '2026-12-12' }),
			task('doing', { parent_task: parent, status: 'In Progress' }),
		], schedule);
		const flags = p.projects[0].flags.map((f) => [f.kind, names(f.tasks)]);
		expect(flags).toEqual([
			['overdue', ['late']],
			['blocked', ['stuck']],
			['at-risk', ['risky']],
			['held', ['paused']],
			['in-progress', ['doing']],
		]);
	});

	it('shows no projects when none are open', () => {
		const p = plan([task('proj', { type: 'project', is_complete: true, status: 'Completed' })]);
		expect(p.projects).toEqual([]);
	});

	it('puts projects with overdue work first', () => {
		const calm = task('calm', { type: 'project', name: 'A calm one' });
		const p = plan([
			calm,
			project,
			task('late', { parent_task: parent, due_date: '2026-12-01' }),
		]);
		expect(p.projects.map((c) => c.project.id)).toEqual(['proj', 'calm']);
	});
});

describe('buildTodayPlan — Check back', () => {
	it('lists parked work whose date has come, oldest first, and not what is already under Due', () => {
		const p = plan([
			task('today', { status: 'Hold', check_back: TODAY }),
			task('late', { status: 'Blocked', check_back: '2026-12-01' }),
			task('ahead', { status: 'Hold', check_back: '2026-12-10' }),
			task('due', { status: 'Hold', check_back: TODAY, due_date: TODAY }),
			task('project', { type: 'project', status: 'Future', check_back: '2026-12-02' }),
		]);
		expect(names(p.checkBack)).toEqual(['late', 'project', 'today']);
		expect(names(p.dueToday)).toEqual(['due']);
	});
});
