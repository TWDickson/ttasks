import { describe, expect, it, vi } from 'vitest';
import type { Task } from '../types';
import type { ResolvedTaskDate } from '../store/taskSchedule';
import { buildTaskSchedule } from '../store/taskSchedule';
import {
	applyCatchUpDecisions, buildCatchUpQueue, catchUpDateChoices, chainConflicts, countWrites, dateField, decisionChanges, previewDecisions,
	type StagedDecision,
} from './catchUpPlan';

const TODAY = '2026-12-09'; // a Wednesday
const POLICY = { start: 'In Progress', completion: 'Completed', cancelled: 'Cancelled' };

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

function queue(tasks: Task[], extra: { schedule?: Map<string, ResolvedTaskDate>; paths?: string[] } = {}) {
	return buildCatchUpQueue({
		allTasks: tasks,
		schedule: extra.schedule ?? new Map(),
		startStatus: 'In Progress',
		today: TODAY,
		staleThresholdDays: 7,
		paths: extra.paths,
	});
}

describe('buildCatchUpQueue — who needs catching up', () => {
	it('picks up slipped, stale and finished-but-never-ticked tasks', () => {
		const q = queue([
			task('slipped', { due_date: '2026-12-01' }),
			task('stale', { status: 'In Progress', status_changed: '2026-11-20' }),
			task('fresh', { status: 'In Progress', status_changed: '2026-12-08' }),
			task('finished'),
			task('downstream', { depends_on: ['Tasks/finished.md'], is_complete: true, status: 'Completed' }),
			task('fine', { due_date: '2026-12-20' }),
		]);
		expect(q.map((item) => [item.task.id, item.reasons])).toEqual([
			['slipped', ['slipped']],
			['finished', ['finished']],
			['stale', ['stale']],
		]);
		expect(q.find((item) => item.task.id === 'stale')?.staleDays).toBe(19);
	});

	it('does not flag a task just for having no project', () => {
		expect(queue([task('loose')])).toEqual([]);
	});

	it('takes the first unfinished task of a chain whose plan ran out, and nothing behind it', () => {
		const tasks = [
			task('done', { is_complete: true, status: 'Completed', completed: '2026-11-20' }),
			task('first', { depends_on: ['Tasks/done.md'], estimated_days: 3 }),
			task('second', { depends_on: ['Tasks/first.md'], estimated_days: 1 }),
			task('parked', { depends_on: ['Tasks/done.md'], status: 'Hold' }),
			task('recent', { start_date: '2026-12-07', estimated_days: 1 }),
		];
		const statuses = { startStatus: 'In Progress', blockStatus: 'Blocked', holdStatus: 'Hold', futureStatus: 'Future' };
		const q = queue(tasks, { schedule: buildTaskSchedule(tasks, { today: TODAY, statuses }) });
		expect(q.map((item) => item.task.id)).toEqual(['first']);
		// The finish its plan gave, not today's projection.
		expect(q[0]).toMatchObject({ reasons: ['slipped'], due: '2026-11-23', projected: true });
	});

	it('skips cancelled tasks', () => {
		expect(queue([task('dropped', { status: 'Cancelled', is_cancelled: true, due_date: '2026-12-01' })])).toEqual([]);
	});

	it('narrows to the given paths', () => {
		const q = queue([task('a', { due_date: '2026-12-01' }), task('b', { due_date: '2026-12-01' })], { paths: ['Tasks/b.md'] });
		expect(q.map((item) => item.task.id)).toEqual(['b']);
	});
});

describe('buildCatchUpQueue — order', () => {
	const projA = task('pa', { type: 'project', name: 'Alpha' });
	const projB = task('pb', { type: 'project', name: 'Beta' });

	it('goes project by project, no project last', () => {
		const q = queue([
			projA, projB,
			task('loose', { due_date: '2026-12-01' }),
			task('b1', { parent_task: '[[Tasks/pb|Beta]]', due_date: '2026-12-01' }),
			task('a1', { parent_task: '[[Tasks/pa|Alpha]]', due_date: '2026-12-05' }),
		]);
		expect(q.map((item) => item.task.id)).toEqual(['a1', 'b1', 'loose']);
		expect(q[0].project?.name).toBe('Alpha');
	});

	it('puts upstream tasks before the ones that wait on them', () => {
		const parent = '[[Tasks/pa|Alpha]]';
		const q = queue([
			projA,
			task('down', { parent_task: parent, due_date: '2026-11-01', depends_on: ['Tasks/up.md'] }),
			task('up', { parent_task: parent, due_date: '2026-12-05' }),
		]);
		expect(q.map((item) => item.task.id)).toEqual(['up', 'down']);
		expect(q[0].waitingCount).toBe(1);
	});

	it('survives a dependency cycle', () => {
		const q = queue([
			task('x', { due_date: '2026-12-01', depends_on: ['Tasks/y.md'] }),
			task('y', { due_date: '2026-12-01', depends_on: ['Tasks/x.md'] }),
		]);
		expect(q).toHaveLength(2);
	});
});

describe('catchUpDateChoices', () => {
	it('offers tomorrow, the coming Monday and two weeks out', () => {
		expect(catchUpDateChoices(TODAY)).toEqual({
			tomorrow: '2026-12-10',
			nextMonday: '2026-12-14',
			inTwoWeeks: '2026-12-23',
		});
	});

	it('on a Monday, next Monday is a week away', () => {
		expect(catchUpDateChoices('2026-12-07').nextMonday).toBe('2026-12-14');
	});
});

describe('applyCatchUpDecisions', () => {
	it('writes each decision through the matching store call and skips skips', async () => {
		const tasks = new Map(['a', 'b', 'c', 'd', 'e'].map((id) => [`Tasks/${id}.md`, task(id, { due_date: '2026-12-01' })]));
		const deps = {
			policy: POLICY,
			getTask: (path: string) => tasks.get(path),
			complete: vi.fn(async () => null),
			update: vi.fn(async () => {}),
			setStatus: vi.fn(async () => {}),
		};
		const staged = [
			{ path: 'Tasks/a.md', decision: { kind: 'done' as const } },
			{ path: 'Tasks/b.md', decision: { kind: 'date' as const, date: '2026-12-14' } },
			{ path: 'Tasks/c.md', decision: { kind: 'clear-date' as const } },
			{ path: 'Tasks/d.md', decision: { kind: 'status' as const, status: 'Hold' } },
			{ path: 'Tasks/e.md', decision: { kind: 'skip' as const } },
		];
		expect(countWrites(staged)).toBe(4);
		const result = await applyCatchUpDecisions(staged, deps);
		expect(result).toEqual({ applied: 4, failed: 0 });
		expect(deps.complete).toHaveBeenCalledWith(tasks.get('Tasks/a.md'));
		expect(deps.update).toHaveBeenCalledWith('Tasks/b.md', { due_date: '2026-12-14' });
		expect(deps.update).toHaveBeenCalledWith('Tasks/c.md', { due_date: null, due_time: null });
		expect(deps.setStatus).toHaveBeenCalledWith(tasks.get('Tasks/d.md'), 'Hold');
	});

	it('keeps going past a missing task or a failed write', async () => {
		const deps = {
			policy: POLICY,
			getTask: (path: string) => (path === 'Tasks/gone.md' ? undefined : task('ok')),
			complete: vi.fn(async () => { throw new Error('disk'); }),
			update: vi.fn(async () => {}),
			setStatus: vi.fn(async () => {}),
		};
		const result = await applyCatchUpDecisions([
			{ path: 'Tasks/gone.md', decision: { kind: 'clear-date' } },
			{ path: 'Tasks/ok.md', decision: { kind: 'done' } },
			{ path: 'Tasks/ok.md', decision: { kind: 'date', date: '2026-12-10' } },
		], deps);
		expect(result).toEqual({ applied: 1, failed: 2 });
	});
});

describe('which field a new date writes', () => {
	it('keeps due dates for real deadlines and started work, and else sets "not before"', () => {
		expect(dateField(task('a', { due_date: '2026-12-01' }), POLICY)).toBe('due_date');
		expect(dateField(task('a', { status: 'In Progress' }), POLICY)).toBe('due_date');
		expect(dateField(task('a'), POLICY)).toBe('start_date');
	});

	it('previews and writes the same field', async () => {
		const undated = task('a');
		const staged = [{ path: undated.path, decision: { kind: 'date' as const, date: '2026-12-14' } }];
		expect(previewDecisions([undated], staged, TODAY, POLICY)[0]).toMatchObject({ start_date: '2026-12-14', due_date: null });
		const update = vi.fn(async () => {});
		await applyCatchUpDecisions(staged, { policy: POLICY, getTask: () => undated, complete: vi.fn(), update, setStatus: vi.fn() });
		expect(update).toHaveBeenCalledWith(undated.path, { start_date: '2026-12-14' });
	});
});

describe('deciding several at once', () => {
	it('knows when a decision would change nothing', () => {
		expect(decisionChanges(task('a'), { kind: 'clear-date' })).toBe(false);
		expect(decisionChanges(task('a', { due_date: '2026-12-01' }), { kind: 'clear-date' })).toBe(true);
		expect(decisionChanges(task('a', { status: 'Hold' }), { kind: 'status', status: 'Hold' })).toBe(false);
		expect(decisionChanges(task('a'), { kind: 'skip' })).toBe(true);
	});

	function conflictsOf(tasks: Task[], staged: StagedDecision[], undecided: string[] = []): string[] {
		return chainConflicts({
			allTasks: tasks,
			staged,
			undecided: new Set(undecided),
			before: buildTaskSchedule(tasks, { today: TODAY }),
			after: buildTaskSchedule(previewDecisions(tasks, staged, TODAY, POLICY), { today: TODAY }),
		}).map((found) => found.id);
	}
	const due = (id: string, date: string): StagedDecision => ({ path: `Tasks/${id}.md`, decision: { kind: 'date', date } });

	it('warns when a shared date puts a dependent on the same day as its blocker', () => {
		const tasks = [
			task('first', { due_date: '2026-12-01' }),
			task('second', { due_date: '2026-12-02', depends_on: ['Tasks/first.md'] }),
			task('loose', { due_date: '2026-12-01' }),
		];
		const shared = ['first', 'second', 'loose'].map((id) => due(id, '2026-12-14'));
		expect(conflictsOf(tasks, shared)).toEqual(['second']);
		expect(conflictsOf(tasks, [due('first', '2026-12-14'), due('second', '2026-12-15')])).toEqual([]);
	});

	it('warns about a task outside the queue that the new date pushes out', () => {
		const tasks = [
			task('late', { due_date: '2026-12-01' }),
			task('later', { due_date: '2026-12-11', depends_on: ['Tasks/late.md'] }),
		];
		expect(conflictsOf(tasks, [due('late', '2026-12-14')])).toEqual(['later']);
		// Still to come in the queue, so it isn't named yet.
		expect(conflictsOf(tasks, [due('late', '2026-12-14')], ['Tasks/later.md'])).toEqual([]);
	});

	it('stays quiet about a task that was already at risk and was not touched', () => {
		const tasks = [
			task('late', { due_date: '2026-12-05' }),
			task('already', { due_date: '2026-12-04', depends_on: ['Tasks/late.md'] }),
			task('other', { due_date: '2026-12-01' }),
		];
		expect(conflictsOf(tasks, [due('other', '2026-12-14')])).toEqual([]);
	});

	it('has no conflict once the blocker is marked done', () => {
		const tasks = [
			task('first', { due_date: '2026-12-01' }),
			task('second', { due_date: '2026-12-02', depends_on: ['Tasks/first.md'] }),
		];
		expect(conflictsOf(tasks, [{ path: 'Tasks/first.md', decision: { kind: 'done' } }, due('second', '2026-12-10')])).toEqual([]);
	});
});
