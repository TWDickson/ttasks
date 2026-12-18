import { describe, expect, it } from 'vitest';
import type { Task } from '../types';
import { CLI_COMMANDS, type CliActions, type CliContext, type CliParams } from './cliCommands';

const TODAY = '2026-11-06'; // a Friday

function task(overrides: Partial<Task> & Pick<Task, 'id' | 'name'>): Task {
	const slug = overrides.name.toLowerCase().replace(/\s+/g, '-');
	return {
		slug, path: `Tasks/${overrides.id}-${slug}.md`, type: 'task', status: 'Active', priority: 'None', area: 'Work',
		labels: [], parent_task: null, depends_on: [], blocks: [], blocked_reason: '', assigned_to: '', source: '',
		start_date: null, due_date: null, due_time: null, estimated_days: null, workweek_only: false, holiday_dates: [],
		created: '2026-10-01', completed: null, status_changed: '2026-10-01', repeat: null, notes: '',
		reminder_override: null, is_complete: false, is_inbox: false, ...overrides,
	};
}

const survey = task({ id: 'a00001', name: 'Survey', status: 'Blocked', blocked_reason: 'Waiting on permit', start_date: '2026-11-02', estimated_days: 2 });
const design = task({ id: 'b00001', name: 'Design', estimated_days: 3, depends_on: [survey.path] });
const started = task({ id: 'c00001', name: 'Fix gate', status: 'In Progress', due_date: '2026-11-20' });
const urgent = task({ id: 'd00001', name: 'Pay invoice', priority: 'High', due_date: '2026-11-10' });
const later = task({ id: 'e00001', name: 'Plant bulbs', start_date: '2026-11-20' });
const parked = task({ id: 'f00001', name: 'Someday', status: 'Hold' });
const done = task({ id: 'g00001', name: 'Old', status: 'Done', is_complete: true, completed: '2026-11-01' });
const TASKS = [survey, design, started, urgent, later, parked, done];

function context(tasks: Task[] = TASKS): CliContext {
	return {
		tasks,
		views: [],
		validValues: { statuses: ['Active', 'In Progress', 'Hold', 'Blocked', 'Done'], priorities: ['High', 'Medium', 'Low', 'None'], areas: ['Work', 'Home'], labels: ['bug'] },
		derivedContext: { allTasks: tasks, today: TODAY, statuses: { startStatus: 'In Progress', blockStatus: 'Blocked', holdStatus: 'Hold', futureStatus: null }, calendarConfig: { holidays: [], areaWorkweek: { Work: true } } },
		schedule: new Map(),
		today: TODAY,
		weekStart: 1,
		now: '2026-11-06T12:00:00.000Z',
		presets: [],
		statusPolicy: { initial: 'Active', completion: 'Done', start: 'In Progress', block: 'Blocked', hold: 'Hold', future: null, cancelled: 'Cancelled' },
		folderNotes: [],
		archived: [],
	};
}

const NO_ACTIONS = new Proxy({}, { get: (_target, key) => () => { throw new Error(`guide command called actions.${String(key)}`); } }) as CliActions;

function run(id: string, params: CliParams = {}, tasks: Task[] = TASKS): string {
	const out = CLI_COMMANDS.find((command) => command.id === id)!.run(params, context(tasks), NO_ACTIONS);
	if (typeof out !== 'string') throw new Error(`${id} is asynchronous`);
	return out;
}
const json = (out: string) => JSON.parse(out);

describe('ttasks:context', () => {
	it('gives today, the status roles and the scheduling rules', () => {
		const out = json(run('ttasks:context'));
		expect(out).toMatchObject({ today: TODAY, weekday: 'Friday', week_starts_on: 'Monday', areas_skipping_weekends: ['Work'] });
		expect(out.statuses).toEqual([
			{ name: 'Active', roles: ['new'] },
			{ name: 'In Progress', roles: ['started'] },
			{ name: 'Hold', roles: ['on-hold'] },
			{ name: 'Blocked', roles: ['blocked'] },
			{ name: 'Done', roles: ['done'] },
		]);
		expect(out.rules.deadlines).toMatch(/only for a real external deadline/);
		expect(out.rules.impediments).toMatch(/^Set Blocked only on the task that is actually stuck/);
		expect(out.rules.dates).toMatch(/Today is 2026-11-06 \(Friday\)/);
		expect(out.commands.map((command: { id: string }) => command.id)).toContain('ttasks:why');
	});

	it('reads as prose with format=text', () => {
		expect(run('ttasks:context', { format: 'text' })).toMatch(/^Today is 2026-11-06 \(Friday\)\. Weeks start on Monday\./);
	});
});

describe('ttasks:next', () => {
	it('lists startable, unimpeded work: started first, then by date and priority', () => {
		const out = json(run('ttasks:next'));
		// Survey is Blocked, Design waits on it, Plant bulbs starts later, Someday is on hold.
		expect(out.tasks.map((t: { ref: string }) => t.ref)).toEqual(['c00001', 'd00001']);
		expect(out).toMatchObject({ today: TODAY, ready_total: 2, waiting_to_start: 1 });
	});

	it('lists the first task of a chain, not the one waiting on it, and says the dates are projected', () => {
		const old = task({ id: 'a00009', name: 'Old', status: 'Done', is_complete: true, completed: '2026-10-30' });
		const first = task({ id: 'b00009', name: 'First', estimated_days: 3, depends_on: [old.path] });
		const second = task({ id: 'c00009', name: 'Second', estimated_days: 1, depends_on: [first.path] });
		const out = json(run('ttasks:next', {}, [old, first, second]));
		expect(out.tasks.map((t: { ref: string }) => t.ref)).toEqual(['b00009']);
		expect(out.tasks[0]).toMatchObject({ scheduled_start: TODAY, scheduled_end: '2026-11-10', projected: true });
		expect(out.waiting_to_start).toBe(1);
	});

	it('leaves out cancelled work, and what waited on it is ready', () => {
		const dropped = task({ id: 'a00009', name: 'Dropped', status: 'Cancelled', is_cancelled: true });
		const freed = task({ id: 'b00009', name: 'Freed', depends_on: [dropped.path] });
		expect(json(run('ttasks:next', {}, [dropped, freed])).tasks.map((t: { ref: string }) => t.ref)).toEqual(['b00009']);
	});

	it('says so when nothing is ready', () => {
		expect(run('ttasks:next', { area: 'home', format: 'text' })).toBe('Nothing is ready to work on today (2026-11-06).');
	});
});

describe('ttasks:why', () => {
	it('explains an impeded task down its chain', () => {
		const out = json(run('ttasks:why', { id: 'b00001' }));
		expect(out.ready).toBe(false);
		expect(out.reasons[0]).toBe('It is impeded (Blocked) by Survey. Clear that, not this task.');
		expect(out.waiting_on).toEqual([expect.objectContaining({ ref: 'a00001', status: 'Blocked', blocked_reason: 'Waiting on permit' })]);
	});

	it('names what finishing a blocker unblocks', () => {
		const out = json(run('ttasks:why', { id: 'a00001' }));
		expect(out.reasons[0]).toBe('Its status is Blocked: Waiting on permit.');
		expect(out.unblocks).toEqual(['Design']);
	});

	it('explains a task that starts later', () => {
		expect(json(run('ttasks:why', { id: 'e00001' })).reasons).toEqual(['Its start date is 2026-11-20.']);
	});

	it('says when nothing is in the way', () => {
		expect(json(run('ttasks:why', { id: 'd00001' }))).toMatchObject({ ready: true, reasons: ['Nothing is holding it up; it can be worked on now.'] });
	});

	it('doesn\'t double the full stop after a reason that has one', () => {
		const held = task({ id: 'a00002', name: 'Held', status: 'Hold', blocked_reason: 'Until the review finished.' });
		expect(json(run('ttasks:why', { id: 'a00002' }, [held])).reasons[0]).toBe('Its status is Hold: Until the review finished.');
	});

	describe('dates', () => {
		// Fri Nov 6; Work skips weekends. Quotes 2 days → Nov 9; Permit 1 day → Nov 6; Build follows both.
		const quotes = task({ id: 'a10001', name: 'Quotes', status: 'In Progress', estimated_days: 2, start_date: '2026-11-06' });
		const pick = task({ id: 'a20001', name: 'Pick', estimated_days: 1, depends_on: [quotes.path] });
		const permit = task({ id: 'a30001', name: 'Permit' });
		const build = task({ id: 'a40001', name: 'Build', estimated_days: 3, depends_on: [pick.path, permit.path] });
		const all = [quotes, pick, permit, build];

		it('names the dependency that sets the start, and the work it rests on', () => {
			const out = json(run('ttasks:why', { id: 'a40001' }, all));
			expect(out.dates).toEqual({
				start: { date: '2026-11-11', set: false, because: 'Pick (a20001) finishes 2026-11-10' },
				finish: { date: '2026-11-13', set: false, because: '3 working days of work' },
				start_set_by: [{ ref: 'a20001', name: 'Pick', status: 'Active', finishes: '2026-11-10' }],
				chase: [{ ref: 'a10001', name: 'Quotes', status: 'In Progress', finishes: '2026-11-09' }],
			});
			expect(out.reasons).toEqual([
				'It waits on 2 unfinished tasks.',
				'Its start rests on Quotes (a10001, In Progress).',
			]);
		});

		it('states the start once, and says what a tentative date assumes', () => {
			const held = { ...pick, status: 'Hold', blocked_reason: 'Budget' };
			const out = run('ttasks:why', { id: 'a40001', format: 'text' }, [quotes, held, permit, build]);
			expect(out.match(/2026-11-11/g)).toHaveLength(1);
			expect(out).toContain('Starts 2026-11-11 (tentative): Pick (a20001) finishes 2026-11-10');
			expect(out).toContain('Tentative: these dates assume the parked work is picked up today.');
			expect(run('ttasks:why', { id: 'a40001', format: 'text' }, all)).not.toContain('Tentative:');
		});

		it('tells a set date from a projected one, and answers for several tasks', () => {
			const due = task({ id: 'a50001', name: 'File', due_date: '2026-11-20', start_date: '2026-11-18' });
			const out = json(run('ttasks:why', { id: 'a10001,a50001' }, [...all, due]));
			expect(out.tasks.map((entry: { task: { ref: string } }) => entry.task.ref)).toEqual(['a10001', 'a50001']);
			expect(out.tasks[0].dates.start).toEqual({ date: '2026-11-06', set: true, because: 'it has started' });
			expect(out.tasks[1].dates).toEqual({
				start: { date: '2026-11-18', set: true, because: 'its start date is 2026-11-18' },
				finish: { date: '2026-11-20', set: true, because: 'its due date is 2026-11-20' },
			});
			expect(run('ttasks:why', { id: 'a50001', format: 'text' }, [due])).toContain('Finishes 2026-11-20 (set): its due date is 2026-11-20');
		});

		it('says a finished dependency finished', () => {
			const old = task({ id: 'a60001', name: 'Survey', status: 'Done', is_complete: true, completed: TODAY });
			const after = task({ id: 'a70001', name: 'After', depends_on: [old.path] });
			const out = json(run('ttasks:why', { id: 'a70001' }, [old, after]));
			expect(out.dates.start.because).toBe('Survey (a60001) finished 2026-11-06');
			expect(out.dates.chase).toBeUndefined();
		});
	});
});

describe('check-back dates', () => {
	const due = task({ id: 'a00003', name: 'Ask vendor', status: 'Hold', blocked_reason: 'Vendor', check_back: '2026-11-05' });
	const ahead = task({ id: 'a00004', name: 'Ask council', status: 'Blocked', blocked_reason: 'Council', check_back: '2026-11-20' });

	it('ttasks:next lists the ones that have come up, apart from ready work', () => {
		const out = json(run('ttasks:next', {}, [due, ahead]));
		expect(out.tasks).toEqual([]);
		expect(out.check_back.map((entry: { ref: string }) => entry.ref)).toEqual(['a00003']);
		expect(run('ttasks:next', { format: 'text' }, [due, ahead])).toMatch(/Nothing is ready.*\nCheck back on:\n {2}a00003 .*check back 2026-11-05/s);
	});

	it('ttasks:why says when', () => {
		expect(json(run('ttasks:why', { id: 'a00004' }, [ahead])).reasons).toContain('Check back on it 2026-11-20.');
	});
});
