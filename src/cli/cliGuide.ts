/**
 * The `obsidian ttasks:*` commands that explain rather than list:
 * `context` (how this vault works — call it first), `next` (what can be worked
 * on now) and `why` (what is holding a task up).
 *
 * They exist because TTasks computes most of what matters: a task's dates come
 * from its dependency chain, estimate and the working calendar, and a Blocked
 * task impedes everything downstream of it. A caller who doesn't know that
 * reads a blank due date as missing data and "fixes" it, or restatuses every
 * waiting task. `context` states the rules once, in words; `next` and `why`
 * answer the questions that would otherwise need the rules applied by hand.
 *
 * Pure (boundary-listed).
 */
import type { Task } from '../types';
import type { ExportedTask } from '../integration/taskJsonExport';
import { EMPTY_EXPORT_CRITERIA, filterTasksForExport } from '../integration/taskExportFilter';
import {
	FORMAT_FLAG, WEEKDAYS, canonical, exportAll, guarded, knownAreas, listParam, outputFormat, positiveInt,
	pretty, resolveOne, stripMd, tasksFromParams, textLine, weekdayName,
	type CliCommand, type CliContext, type CliParams,
} from './cliCore';
import { isClosed } from '../utils/taskClosed';
import { isTaskReady } from '../query/taskReadiness';
import { buildTaskSchedule, checkBackState, type ResolvedTaskDate } from '../store/taskSchedule';
import { formatDateISO } from '../utils/dateUtils';

// ── ttasks:context ────────────────────────────────────────────────────────────

const ROLE_MEANINGS = {
	new: 'the status a new task starts in',
	started: 'being worked on',
	done: 'complete; ttasks:complete sets it, and a repeating task recurs',
	blocked: 'stuck on something outside the plan; impedes everything downstream; takes blocked-reason= and check-back=',
	'on-hold': 'parked on purpose; impedes everything downstream; takes blocked-reason= and check-back=',
	future: 'not near-term yet; impedes everything downstream; takes check-back=',
	cancelled: 'will not be done; closed and hidden, and holds nothing up',
} as const;

type Role = keyof typeof ROLE_MEANINGS;

function statusRoles(ctx: CliContext): Array<{ name: string; roles: Role[] }> {
	const policy = ctx.statusPolicy;
	const pointers: Array<[Role, string | null]> = [
		['new', policy.initial], ['started', policy.start], ['done', policy.completion],
		['blocked', policy.block], ['on-hold', policy.hold], ['future', policy.future], ['cancelled', policy.cancelled],
	];
	return ctx.validValues.statuses.map((name) => ({
		name,
		roles: pointers.flatMap(([role, status]) => (status === name ? [role] : [])),
	}));
}

/** The scheduling rules, in words, for this vault. Exported for tests. */
export function buildRules(ctx: CliContext): Record<string, string> {
	const { block, hold, future, completion } = ctx.statusPolicy;
	const parking = [hold, future].filter(Boolean).join(' and ');
	return {
		schedule:
			'Most tasks have no dates on purpose. TTasks schedules them itself, from today: a task starts when ' +
			'everything it depends on is done, and never earlier than today, then takes its estimate ' +
			'(estimated_days, in working days, or one day without one; areas set to skip weekends also skip ' +
			'holidays). scheduled_start and scheduled_end are that computed plan: the earliest finish, assuming ' +
			'nothing competes for the time. They move forward each day work is not done. A task with no date, ' +
			'estimate or dependency in either direction has no plan. A blank due_date or start_date is not ' +
			'missing data. Do not fill it in.',
		projections:
			'projected means scheduled_end is an estimate nobody set; only a due_date can be overdue. tentative ' +
			'means the task, or something upstream, is parked: its dates assume it is picked up today.',
		deadlines:
			'Set due-date= only for a real external deadline. It lists the task under that date, and ' +
			'everything downstream waits for it. To make work take longer, set estimated-days=. To make ' +
			'it wait for other work, set depends-on= (or add-depends-on=). Use start-date= only when work truly ' +
			'cannot begin before a date; it never makes work start earlier than its dependencies allow.',
		impediments:
			`Set ${block} only on the task that is actually stuck, with blocked-reason=${hold ? ` (${hold} takes one too)` : ''}. Every task waiting behind it ` +
			'shows impeded and impeded_by on its own. Do not restatus those tasks; they clear when the blocker ' +
			`does.${parking ? ` ${parking} propagate downstream the same way.` : ''}`,
		checking_back:
			'To look at parked work again on a day ("ask them next week"), set check-back= on it, not a due date: a due ' +
			'date tells everything downstream the work finishes then. check_back never moves the schedule. ttasks:next ' +
			'lists the ones that have come up. Move the date, or pick the work back up, which clears it.',
		derived:
			'impeded, impeded_by, in_cycle, scheduled_start, scheduled_end, projected, tentative and blocks are computed. Read them; ' +
			'nothing sets them. ttasks:why explains them for one task.',
		completion:
			`Finish work with ttasks:complete (or ttasks:update status=${completion}). A repeating task then creates ` +
			'its next instance itself. Never create the next one by hand.',
		dates:
			`Dates are local calendar dates, YYYY-MM-DD. Today is ${ctx.today} (${weekdayName(ctx.today)}). ` +
			'Work out other dates yourself. The only words accepted are today, tomorrow, and none to clear a date.',
		preview:
			'Every write accepts dry-run. It reports the result, warnings, and impact (the other tasks whose ' +
			'computed dates or impediments would move) without writing. Check impact before changing dates, ' +
			'estimates, dependencies or statuses.',
		values:
			'Statuses, areas, priorities and labels must be values listed here. Writes never invent one.',
		flags:
			'A flag is named after the output field it sets or filters, with - for _: due-date= sets due_date, ' +
			'estimated-days= sets estimated_days. List fields take add- and remove- forms (add-labels=, ' +
			'remove-depends-on=). none clears a field. id= takes several tasks (id=a1b2c3,d4e5f6) on update and complete. For different changes at once, ' +
			'put them in a JSON file and use ttasks:apply file=<path>: all are checked before any is written.',
		notes:
			'Note bodies (notes=, append-notes=) take \\n for a line break. Link to another task as [[id-slug|Name]], ' +
			'with no folder prefix; writes make any task link bare. Run ttasks:lint after a batch of writes ' +
			'(ttasks:lint fix repairs link form).',
		identity:
			'Address a task by its ref, the 6-character hash (id=a1b2c3); a unique prefix works, and so does an ' +
			'exact name when only one task has it. Names are not unique; prefer the ref.',
	};
}

function runContext(all: () => readonly CliCommand[]) {
	return (params: CliParams, ctx: CliContext): string => {
		const format = outputFormat(params, ['json', 'text'] as const);
		const calendar = ctx.derivedContext.calendarConfig;
		const workweekAreas = Object.entries(calendar?.areaWorkweek ?? {}).filter(([, on]) => on).map(([area]) => area);
		const statuses = statusRoles(ctx);
		const rules = buildRules(ctx);
		const commands = all().map((command) => ({ id: command.id, description: command.description }));
		const data = {
			today: ctx.today,
			weekday: weekdayName(ctx.today),
			week_starts_on: WEEKDAYS[ctx.weekStart],
			statuses,
			status_roles: ROLE_MEANINGS,
			priorities: ctx.validValues.priorities,
			areas: ctx.validValues.areas,
			areas_skipping_weekends: workweekAreas,
			labels: ctx.validValues.labels,
			rules,
			commands,
		};
		if (format === 'json') return pretty(data);

		const lines = [
			`Today is ${data.today} (${data.weekday}). Weeks start on ${data.week_starts_on}.`,
			'',
			'Statuses:',
			...statuses.map((status) => `  ${status.name}${status.roles.length ? ` — ${status.roles.map((role) => ROLE_MEANINGS[role]).join('; ')}` : ''}`),
			`Priorities: ${data.priorities.join(', ')}`,
			`Areas: ${data.areas.join(', ') || '(none)'}${workweekAreas.length ? ` (skipping weekends: ${workweekAreas.join(', ')})` : ''}`,
			`Labels: ${data.labels.join(', ') || '(none)'}`,
			'',
			'Rules:',
			...Object.entries(rules).map(([key, rule]) => `  ${key}: ${rule}`),
			'',
			'Commands:',
			...commands.map((command) => `  ${command.id} — ${command.description}`),
		];
		return lines.join('\n');
	};
}

// ── ttasks:next ───────────────────────────────────────────────────────────────

const PRIORITY_RANK: Record<string, number> = { High: 0, Medium: 1, Low: 2, None: 3 };

/** The tasks that can be worked on today, best first. Exported for tests. */
export function readyTasks(ctx: CliContext, pool: Task[]): { ready: Task[]; waitingToStart: number } {
	const shaped = exportAll(ctx);
	const byPath = new Map(ctx.tasks.map((task) => [task.path, task]));
	const { start, block, hold, future } = ctx.statusPolicy;
	const parked = new Set([block, hold, future].filter((status): status is string => !!status));
	let waitingToStart = 0;
	const ready = pool.filter((task) => {
		const view = shaped.get(task.path);
		if (task.type !== 'task' || isClosed(task) || parked.has(task.status) || !view) return false;
		if (view.impeded || view.in_cycle) return false;
		// Started work is workable whatever it says upstream. The rest needs its
		// dependencies done (the same test as Today's Next up) and its start date reached.
		if (task.status !== start && (!isTaskReady(task, byPath) || (task.start_date && task.start_date > ctx.today))) {
			waitingToStart++;
			return false;
		}
		return true;
	});
	const dateOf = (task: Task) => task.due_date ?? shaped.get(task.path)?.scheduled_end ?? '9999-12-31';
	ready.sort((a, b) =>
		Number(b.status === start) - Number(a.status === start)
		|| dateOf(a).localeCompare(dateOf(b))
		|| (PRIORITY_RANK[a.priority] ?? 3) - (PRIORITY_RANK[b.priority] ?? 3)
		|| a.name.localeCompare(b.name));
	return { ready, waitingToStart };
}

function runNext(params: CliParams, ctx: CliContext): string {
	const format = outputFormat(params, ['json', 'text'] as const);
	return guarded(format, () => {
		let pool = ctx.tasks;
		const areas = listParam(params, 'area');
		if (areas) {
			const wanted = new Set(canonical(areas, knownAreas(ctx), 'area'));
			pool = pool.filter((task) => task.area !== null && wanted.has(task.area));
		}
		if (params.parent) {
			const project = resolveOne(ctx, params.parent, 'parent', 'project');
			pool = filterTasksForExport(pool, { ...EMPTY_EXPORT_CRITERIA, projects: [project.path] });
		}
		const limit = positiveInt(params, 'limit') ?? 10;
		const { ready, waitingToStart } = readyTasks(ctx, pool);
		const shaped = exportAll(ctx);
		const tasks = ready.slice(0, limit).map((task) => shaped.get(task.path)!);
		const checkBack = pool
			.filter((task) => checkBackState(task, ctx.today) === 'due')
			.sort((a, b) => a.check_back!.localeCompare(b.check_back!) || a.name.localeCompare(b.name))
			.map((task) => shaped.get(task.path)!);

		if (format === 'text') {
			return [
				...(tasks.length ? tasks.map(textLine) : [`Nothing is ready to work on today (${ctx.today}).`]),
				...(ready.length > limit ? [`… ${ready.length - limit} more ready`] : []),
				...(checkBack.length ? ['Check back on:', ...checkBack.map((task) => `  ${textLine(task)}`)] : []),
			].join('\n');
		}
		return pretty({ today: ctx.today, count: tasks.length, ready_total: ready.length, waiting_to_start: waitingToStart, tasks, ...(checkBack.length ? { check_back: checkBack } : {}) });
	});
}

// ── ttasks:why ────────────────────────────────────────────────────────────────

interface WaitNode {
	ref: string;
	name: string;
	status: string;
	blocked_reason?: string;
	scheduled_end?: string;
	waiting_on?: WaitNode[];
}

const MAX_DEPTH = 8;

/** A sentence ending in someone else's text: add the full stop only if it lacks one. */
const sentence = (text: string): string => (/[.!?…]$/.test(text.trim()) ? text.trim() : `${text.trim()}.`);

interface DateSetter {
	ref: string;
	name: string;
	status: string;
	finishes: string;
}

/**
 * Why an open task's dates are what they are, from the schedule's own record
 * (`startSetBy`): nothing about scheduling is decided here. `start_set_by` is the
 * dependency (or several finishing the same day) that sets the start, and
 * `chase` follows those back to the unfinished work the date really rests on.
 */
function explainDates(task: Task, ctx: CliContext, schedule: Map<string, ResolvedTaskDate>) {
	const dates = schedule.get(task.path);
	const setBy = dates?.startSetBy;
	if (!dates || !setBy || isClosed(task)) return null;
	const byPath = new Map(ctx.tasks.map((entry) => [entry.path, entry]));
	const start = formatDateISO(dates.start);
	const end = formatDateISO(dates.end);
	const setter = (path: string): DateSetter[] => {
		const entry = byPath.get(path);
		const finish = schedule.get(path)?.end;
		return entry && finish ? [{ ref: entry.id, name: entry.name, status: entry.status, finishes: formatDateISO(finish) }] : [];
	};

	const direct = setBy.kind === 'chain' ? setBy.paths.flatMap(setter) : [];
	const roots = new Map<string, DateSetter>();
	const seen = new Set<string>();
	const walk = (path: string): void => {
		if (seen.has(path)) return;
		seen.add(path);
		const entry = byPath.get(path);
		if (!entry || isClosed(entry)) return;
		const upstream = schedule.get(path)?.startSetBy;
		const open = upstream?.kind === 'chain' ? upstream.paths.filter((dep) => !isClosed(byPath.get(dep)!)) : [];
		if (open.length) open.forEach(walk);
		else for (const root of setter(path)) roots.set(path, root);
	};
	if (setBy.kind === 'chain') setBy.paths.forEach(walk);

	const named = (entry: DateSetter) => `${entry.name} (${entry.ref})`;
	const finished = direct.every((entry) => ctx.tasks.some((other) => other.id === entry.ref && other.is_complete));
	const startBecause = {
		chain: `${direct.map(named).join(' and ')} ${finished ? 'finished' : direct.length === 1 ? 'finishes' : 'finish'} ${direct[0]?.finishes ?? ''}`,
		start_date: `its start date is ${task.start_date}`,
		due_date: `it is due ${task.due_date}, counting back its estimate`,
		started: 'it has started',
		today: 'nothing holds it back, and unfinished work is planned from today',
	}[setBy.kind];

	const days = task.estimated_days && task.estimated_days > 0 ? task.estimated_days : null;
	const effort = days ? `${days} working day${days === 1 ? '' : 's'} of work` : 'no estimate, so one day of work';
	const endBecause = dates.atRiskFinish ? `${effort}; that is after its due date ${task.due_date}`
		: task.due_date ? `its due date is ${task.due_date}`
			: effort;
	const chase = [...roots.values()];
	return {
		start: { date: start, set: setBy.kind === 'start_date' || (setBy.kind === 'started' && task.start_date === start), because: startBecause },
		finish: { date: end, set: task.due_date === end, because: endBecause },
		...(direct.length ? { start_set_by: direct } : {}),
		...(chase.length ? { chase } : {}),
	};
}

/** The unfinished chain a task waits on, as a tree. Shared subtrees repeat; loops stop. */
function waitTree(task: Task, byPath: Map<string, Task>, shaped: Map<string, ExportedTask>, seen: Set<string>, depth: number): WaitNode[] {
	if (depth >= MAX_DEPTH) return [];
	return task.depends_on.flatMap((dep) => {
		const upstream = byPath.get(stripMd(dep));
		if (!upstream || isClosed(upstream) || seen.has(upstream.path)) return [];
		const next = new Set(seen).add(upstream.path);
		const node: WaitNode = { ref: upstream.id, name: upstream.name, status: upstream.status };
		if (upstream.blocked_reason) node.blocked_reason = upstream.blocked_reason;
		const end = shaped.get(upstream.path)?.scheduled_end;
		if (end) node.scheduled_end = end;
		const children = waitTree(upstream, byPath, shaped, next, depth + 1);
		if (children.length) node.waiting_on = children;
		return [node];
	});
}

/** Why a task can or can't be worked on today. Exported for tests. */
export function explainTask(ctx: CliContext, task: Task) {
	const shaped = exportAll(ctx);
	const view = shaped.get(task.path)!;
	const byPath = new Map(ctx.tasks.map((entry) => [stripMd(entry.path), entry]));
	const { block, hold, future } = ctx.statusPolicy;
	const reasons: string[] = [];
	const dates = explainDates(task, ctx, buildTaskSchedule(ctx.tasks, ctx.derivedContext));

	if (task.is_complete) reasons.push(`It is complete (${task.status}${task.completed ? `, ${task.completed}` : ''}).`);
	else if (task.is_cancelled) reasons.push(`It is closed without being done (${task.status}).`);
	if (task.status === block || (hold && task.status === hold)) {
		reasons.push(sentence(`Its status is ${task.status}${task.blocked_reason ? `: ${task.blocked_reason}` : ', with no reason given'}`));
	} else if (task.status === future) reasons.push(`Its status is ${task.status}.`);
	if (checkBackState(task, ctx.today)) reasons.push(`Check back on it ${task.check_back}.`);
	if (view.impeded) reasons.push(`It is impeded (${view.impeded}) by ${(view.impeded_by ?? []).join(', ') || 'an upstream task'}. Clear that, not this task.`);
	if (view.in_cycle) reasons.push('It is in a dependency loop, so it has no schedule. Remove one of the dependencies.');
	const waitingOn = isClosed(task) ? [] : waitTree(task, byPath, shaped, new Set([task.path]), 0);
	if (waitingOn.length) reasons.push(`It waits on ${waitingOn.length} unfinished task${waitingOn.length === 1 ? '' : 's'}.`);
	if (!isClosed(task) && task.status !== ctx.statusPolicy.start) {
		const notBefore = task.start_date && task.start_date > ctx.today ? task.start_date : null;
		if (notBefore) reasons.push(`Its start date is ${notBefore}.`);
		const startsOn = view.scheduled_start;
		if (waitingOn.length && startsOn && startsOn > (notBefore ?? ctx.today)) {
			const from = dates?.start_set_by ? `after ${dates.start.because}` : 'when the work before it is done';
			reasons.push(`The schedule starts it on ${startsOn}, ${from}${view.tentative ? ' (tentative: if the parked work were picked up today)' : ''}.`);
			// Only worth saying when it is further back than the dependency just named.
			const chase = (dates?.chase ?? []).filter((root) => !dates?.start_set_by?.some((direct) => direct.ref === root.ref));
			if (chase.length) reasons.push(`That rests on ${chase.map((root) => `${root.name} (${root.ref}, ${root.status})`).join(' and ')}.`);
		}
	}

	const unblocks = ctx.tasks
		.filter((other) => !isClosed(other) && other.depends_on.some((dep) => stripMd(dep) === stripMd(task.path)))
		.map((other) => other.name);

	return {
		today: ctx.today,
		task: { ref: task.id, name: task.name, status: task.status },
		ready: reasons.length === 0,
		reasons: reasons.length ? reasons : ['Nothing is holding it up; it can be worked on now.'],
		...(waitingOn.length ? { waiting_on: waitingOn } : {}),
		...(view.scheduled_start ? { scheduled_start: view.scheduled_start } : {}),
		...(view.scheduled_end ? { scheduled_end: view.scheduled_end } : {}),
		...(view.projected ? { projected: true } : {}),
		...(view.tentative ? { tentative: true } : {}),
		...(dates ? { dates } : {}),
		...(unblocks.length ? { unblocks } : {}),
	};
}

function treeLines(nodes: WaitNode[], indent: string): string[] {
	return nodes.flatMap((node) => [
		`${indent}${node.ref}  ${node.status}  ${node.name}${node.blocked_reason ? ` (${node.blocked_reason})` : ''}${node.scheduled_end ? ` · ends ${node.scheduled_end}` : ''}`,
		...treeLines(node.waiting_on ?? [], `${indent}  `),
	]);
}

function whyLines(answer: ReturnType<typeof explainTask>): string[] {
	const { task, dates } = answer;
	const dated = (label: string, part: { date: string; set: boolean; because: string }) =>
		`  ${label} ${part.date} (${part.set ? 'set' : answer.tentative ? 'tentative' : 'projected'}): ${part.because}`;
	return [
		`${task.ref}  ${task.name}: ${answer.ready ? 'ready' : 'not ready'}`,
		...answer.reasons.map((reason) => `  ${reason}`),
		...(dates ? [dated('Starts', dates.start), dated('Finishes', dates.finish)] : []),
		...(answer.waiting_on ? ['Waiting on:', ...treeLines(answer.waiting_on, '  ')] : []),
		...(answer.unblocks ? [`Finishing it unblocks: ${answer.unblocks.join(', ')}`] : []),
	];
}

/** One task answers as itself; `id=a,b` answers with a `tasks` list. */
function runWhy(params: CliParams, ctx: CliContext): string {
	const format = outputFormat(params, ['json', 'text'] as const);
	return guarded(format, () => {
		const answers = tasksFromParams(params, ctx).map((task) => explainTask(ctx, task));
		if (format === 'text') return answers.map((answer) => whyLines(answer).join('\n')).join('\n\n');
		if (answers.length === 1) return pretty(answers[0]);
		return pretty({ today: ctx.today, tasks: answers.map(({ today: _today, ...answer }) => answer) });
	});
}

// ── Registry ──────────────────────────────────────────────────────────────────

/** `all` is the full registry, for `context` to list; passed lazily to avoid an import cycle. */
export function guideCommands(all: () => readonly CliCommand[]): CliCommand[] {
	return [
		{
			id: 'ttasks:context',
			description: 'Start here: today\'s date, this vault\'s statuses and values, and how TTasks schedules work.',
			flags: { format: FORMAT_FLAG('json|text') },
			run: runContext(all),
		},
		{
			id: 'ttasks:next',
			description: 'What can be worked on today: open, unimpeded, already startable, started work first. Also parked work due a check back.',
			flags: {
				area: { value: '<a,b>', description: 'Only these areas' },
				parent: { value: '<hash|name>', description: 'Only this project' },
				limit: { value: '<n>', description: 'At most n (default 10)' },
				format: FORMAT_FLAG('json|text'),
			},
			run: runNext,
		},
		{
			id: 'ttasks:why',
			description: 'Why a task can or can\'t be worked on: its status, what it waits on, and what sets its dates.',
			flags: {
				id: { value: '<hash|name>[,…]', description: 'The task, or several: its hash (or a unique prefix), or its exact name' },
				path: { value: '<vault path>', description: 'Alternatively, the task note\'s vault path' },
				format: FORMAT_FLAG('json|text'),
			},
			run: runWhy,
		},
	];
}

