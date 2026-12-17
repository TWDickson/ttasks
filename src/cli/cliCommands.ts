/**
 * The `obsidian ttasks:*` command-line commands. The read commands (CLI-1)
 * live here, with the registry; navigation and writes (CLI-2/3) are in
 * `cliActions.ts`, and the shared parsing/resolution in `cliCore.ts`.
 *
 * Pure: every command takes the parsed CLI parameters plus a `CliContext`
 * snapshot of the plugin's state (and, for side effects, `CliActions`) and
 * returns the text to print. No Obsidian import (boundary-listed);
 * `registerCli.ts` is the plugin-facing half.
 *
 * Contract (decided 2026-11-06, see PROJECT.md § CLI):
 * - **JSON by default** — agents are the expected main consumer. `format=text`
 *   (and `tsv` for `list`) on request.
 * - Tasks travel in the Share/Sync **'ai' export shape** (`ExportedTask`): the
 *   hash is `ref`, links are names, and the graph-derived fields (`impeded`,
 *   `scheduled_*`, …) are filled in. One shape for every consumer.
 * - A task is addressed by its **hash** (`id=a1b2c3`, prefix allowed if
 *   unique), which survives renames, or by vault `path=`.
 * - A bad argument returns an error **as output**, `{"error": …}` in JSON,
 *   with the valid choices when there's a closed set, so an agent can correct
 *   itself. (What the CLI does with a *thrown* error isn't documented.)
 */
import type { QuerySpec, FilterCondition, FilterGroup } from '../query/types';
import { applyQuery } from '../query/engine';
import type { RegisteredTaskViewDefinition } from '../views/viewRegistry';
import { buildTaskJsonDocument, type TaskJsonMode } from '../integration/taskJsonExport';
import { serializeDocumentToToon } from '../integration/taskToonExport';
import { EMPTY_EXPORT_CRITERIA, filterTasksForExport, type ExportFilterCriteria } from '../integration/taskExportFilter';
import { buildPreambleText, composeShareOutput } from '../integration/sharePreamble';
import { endOfWeekLocal, isIsoDateString } from '../utils/dateUtils';
import {
	CliArgumentError, canonical, strictFlags, choice, exportShape, guarded, knownAreas, knownLabels, knownStatuses,
	listParam, outputFormat, positiveInt, pretty, resolveOne, taskFromParams, textLine, toTsv,
	COMPLETED_FLAG, FORMAT_FLAG, SHOW_NOTES_FLAG,
	type CliCommand, type CliContext, type CliParams,
} from './cliCore';
import { ACTION_COMMANDS } from './cliActions';
import { guideCommands } from './cliGuide';
import { APPLY_COMMAND } from './cliApply';
import { LINT_COMMAND } from './cliLint';

export type { CliActions, CliCommand, CliContext, CliParams } from './cliCore';

// ── ttasks:list ───────────────────────────────────────────────────────────────

const COMPLETED_VALUES = ['exclude', 'include', 'only'] as const;

const DUE_KEYWORDS = ['today', 'overdue', 'week', 'none'] as const;

function dueCondition(raw: string, ctx: CliContext): FilterCondition | FilterGroup {
	const value = raw.toLowerCase();
	switch (value) {
		case 'today': return { field: 'due_date', operator: 'is', value: 'today' };
		case 'overdue': return { field: 'due_date', operator: 'before', value: 'today' };
		// The calendar week, as the agenda's This Week bucket sees it.
		case 'week': return {
			logic: 'and',
			conditions: [
				{ field: 'due_date', operator: 'on_or_after', value: 'today' },
				{ field: 'due_date', operator: 'on_or_before', value: endOfWeekLocal(ctx.today, ctx.weekStart) },
			],
		};
		case 'none': return { field: 'due_date', operator: 'is_null' };
		default:
			if (isIsoDateString(raw)) return { field: 'due_date', operator: 'is', value: raw };
			throw new CliArgumentError(`due-date=${raw} is not recognised`, [...DUE_KEYWORDS, 'YYYY-MM-DD'], 'not-a-date');
	}
}

function anyOf(field: 'status' | 'area' | 'priority', values: string[]): FilterCondition | FilterGroup {
	if (values.length === 1) return { field, operator: 'is', value: values[0] };
	return { logic: 'or', conditions: values.map((value) => ({ field, operator: 'is' as const, value })) };
}

function resolveView(ctx: CliContext, raw: string): RegisteredTaskViewDefinition {
	const wanted = raw.toLowerCase();
	const view = ctx.views.find((candidate) => candidate.id.toLowerCase() === wanted)
		?? ctx.views.find((candidate) => candidate.name.toLowerCase() === wanted);
	if (!view) throw new CliArgumentError(`view=${raw} is not a Smart List`, ctx.views.map((candidate) => candidate.name));
	return view;
}

/** The query `list` runs: a Smart List's (or open-tasks-by-due-date), narrowed by every flag given. */
export function buildListQuery(params: CliParams, ctx: CliContext): QuerySpec {
	const view = params.view ? resolveView(ctx, params.view) : null;
	const conditions: Array<FilterCondition | FilterGroup> = view ? [view.query.filter] : [];

	const completed = choice(params, 'completed', COMPLETED_VALUES, view ? 'include' : 'exclude');
	const rawStatuses = listParam(params, 'status');
	const statuses = rawStatuses && canonical(rawStatuses, knownStatuses(ctx), 'status');
	if (completed === 'only') conditions.push({ field: 'is_complete', operator: 'is', value: true });
	// Cancelled work is hidden with completed work, unless it was asked for.
	else if (completed === 'exclude') {
		const wantsCancelled = !!ctx.statusPolicy.cancelled && !!statuses?.includes(ctx.statusPolicy.cancelled);
		conditions.push({ field: wantsCancelled ? 'is_complete' : 'is_closed', operator: 'is', value: false });
	}
	if (statuses) conditions.push(anyOf('status', statuses));
	const areas = listParam(params, 'area');
	if (areas) conditions.push(anyOf('area', canonical(areas, knownAreas(ctx), 'area')));
	const priorities = listParam(params, 'priority');
	if (priorities) conditions.push(anyOf('priority', canonical(priorities, ctx.validValues.priorities, 'priority')));
	const labels = listParam(params, 'labels');
	if (labels) conditions.push({ field: 'labels', operator: 'contains_any', value: canonical(labels, knownLabels(ctx), 'labels') });
	const type = params.type ? choice(params, 'type', ['task', 'project'] as const, 'task') : null;
	if (type) conditions.push({ field: 'type', operator: 'is', value: type });
	if (params['due-date']) conditions.push(dueCondition(params['due-date'], ctx));

	const limit = positiveInt(params, 'limit');
	return {
		filter: { logic: 'and', conditions },
		sort: view?.query.sort.length ? view.query.sort : [{ field: 'due_date', direction: 'asc' }, { field: 'priority', direction: 'asc' }],
		sortScope: 'global',
		// Flat: an agent wants one ordered list. The view's grouping is reported, not nested.
		group: { kind: 'none' },
		...(limit !== null ? { limit } : {}),
		...(params.search && params.search !== 'true' ? { search: params.search } : {}),
		...(view?.query.readyFirst ? { readyFirst: true } : {}),
		...(view?.query.activeStatusBucket !== undefined ? { activeStatusBucket: view.query.activeStatusBucket } : {}),
	};
}

function runList(params: CliParams, ctx: CliContext): string {
	const format = outputFormat(params, ['json', 'text', 'tsv'] as const);
	return guarded(format, () => {
		const query = buildListQuery(params, ctx);
		const notes = choice(params, 'show-notes', ['none', 'summary', 'full'] as const, 'none');
		const project = params.parent ? resolveOne(ctx, params.parent, 'parent', 'project') : null;
		const pool = project
			? filterTasksForExport(ctx.tasks, { ...EMPTY_EXPORT_CRITERIA, projects: [project.path] })
			: ctx.tasks;
		const found = applyQuery(pool, query, ctx.schedule, { today: ctx.today, weekStart: ctx.weekStart })
			.flatMap((group) => group.tasks);
		const tasks = exportShape(found, ctx, notes);

		if (format === 'tsv') return toTsv(tasks);
		if (format === 'text') return tasks.length ? tasks.map(textLine).join('\n') : 'No tasks match.';
		return pretty({ today: ctx.today, count: tasks.length, tasks });
	});
}

// ── ttasks:show ───────────────────────────────────────────────────────────────

function runShow(params: CliParams, ctx: CliContext): string {
	const format = outputFormat(params, ['json', 'text'] as const);
	return guarded(format, () => {
		const task = taskFromParams(params, ctx);
		const notes = choice(params, 'show-notes', ['none', 'summary', 'full'] as const, 'full');
		const [shown] = exportShape([task], ctx, notes);
		if (format === 'json') return pretty({ ...shown, path: task.path });

		const lines = [textLine(shown), `path: ${task.path}`];
		if (shown.labels.length) lines.push(`labels: ${shown.labels.join(', ')}`);
		if (shown.depends_on.length) lines.push(`depends on: ${shown.depends_on.join(', ')}`);
		if (shown.impeded_by?.length) lines.push(`impeded by: ${shown.impeded_by.join(', ')}`);
		if (shown.blocked_reason) lines.push(`reason: ${shown.blocked_reason}`);
		if (shown.check_back) lines.push(`check back: ${shown.check_back}`);
		if (shown.notes) lines.push('', shown.notes);
		return lines.join('\n');
	});
}

// ── ttasks:export ─────────────────────────────────────────────────────────────

function runExport(params: CliParams, ctx: CliContext): string {
	// Errors print as JSON here regardless — TOON isn't a format an error fits in.
	return guarded('json', () => {
		const payloadFormat = choice(params, 'format', ['json', 'toon'] as const, 'json');
		const mode = choice(params, 'mode', ['ai', 'full'] as const, 'ai') as TaskJsonMode;
		if (payloadFormat === 'toon' && mode === 'full') {
			throw new CliArgumentError('format=toon is for mode=ai only; a full export has to round-trip as JSON');
		}
		const notes = mode === 'ai' ? choice(params, 'show-notes', ['full', 'summary', 'none'] as const, 'full') : 'full';

		const projects = listParam(params, 'parent')?.map((raw) => resolveOne(ctx, raw, 'parent', 'project').path) ?? [];
		const completedWithin = positiveInt(params, 'completed-within');
		// completed-within= is about completed work, so it implies include.
		const completed = choice(params, 'completed', COMPLETED_VALUES, completedWithin !== null ? 'include' : 'exclude');
		const criteria: ExportFilterCriteria = {
			areas: canonical(listParam(params, 'area') ?? [], knownAreas(ctx), 'area'),
			statuses: canonical(listParam(params, 'status') ?? [], knownStatuses(ctx), 'status'),
			labels: canonical(listParam(params, 'labels') ?? [], knownLabels(ctx), 'labels'),
			projects,
			includeCompleted: completed !== 'exclude',
			completedWithinDays: completedWithin,
		};
		const filtered = filterTasksForExport(ctx.tasks, criteria, ctx.today);
		const tasks = completed === 'only' ? filtered.filter((task) => task.is_complete) : filtered;
		const doc = buildTaskJsonDocument(tasks, mode, ctx.now, ctx.validValues, notes, ctx.derivedContext);
		const payload = payloadFormat === 'toon' ? serializeDocumentToToon(doc) : pretty(doc);

		if (!params.preamble) return payload;
		if (mode !== 'ai') throw new CliArgumentError('preamble= is for mode=ai exports');
		const wanted = params.preamble === 'true' ? 'review' : params.preamble.toLowerCase();
		const preset = ctx.presets.find((candidate) => candidate.id.toLowerCase() === wanted
			|| candidate.label.toLowerCase() === wanted);
		if (!preset) throw new CliArgumentError(`preamble=${params.preamble} is not a Share/Sync prompt`, ctx.presets.map((candidate) => candidate.id));
		const preamble = buildPreambleText(preset, ctx.validValues, { payloadFormat, notesPolicy: notes });
		return composeShareOutput(preamble, payload, 'fenced', payloadFormat)[0].text;
	});
}

// ── Registry ──────────────────────────────────────────────────────────────────


const COMMANDS: readonly CliCommand[] = [
	{
		id: 'ttasks:list',
		description: 'List tasks, filtered like the board. Open tasks only unless completed= says otherwise.',
		flags: {
			view: { value: '<name|id>', description: 'Start from a Smart List (e.g. Today, Blocked)' },
			status: { value: '<a,b>', description: 'Any of these statuses' },
			area: { value: '<a,b>', description: 'Any of these areas' },
			labels: { value: '<a,b>', description: 'Has any of these labels' },
			priority: { value: '<a,b>', description: 'Any of these priorities' },
			parent: { value: '<hash|name>', description: 'Tasks in this project (and the project)' },
			type: { value: '<task|project>', description: 'Only tasks or only projects' },
			'due-date': { value: '<today|overdue|week|none|YYYY-MM-DD>', description: 'Due date, including dependency-inferred dates' },
			search: { value: '<text>', description: 'Name/notes text, or a hash (#a1b2 for hash only)' },
			completed: { ...COMPLETED_FLAG, description: 'Completed tasks (default exclude; include with view=)' },
			limit: { value: '<n>', description: 'At most n tasks' },
			'show-notes': SHOW_NOTES_FLAG('none'),
			format: FORMAT_FLAG('json|text|tsv'),
		},
		run: runList,
	},
	{
		id: 'ttasks:show',
		description: 'Show one task, with its notes.',
		flags: {
			id: { value: '<hash|name>', description: 'The task: its hash (or a unique prefix), or its exact name' },
			path: { value: '<vault path>', description: 'Alternatively, the task note\'s vault path' },
			'show-notes': SHOW_NOTES_FLAG('full'),
			format: FORMAT_FLAG('json|text'),
		},
		run: runShow,
	},
	{
		id: 'ttasks:export',
		description: 'The Share/Sync export: the task set an AI reads, with its instructions block.',
		flags: {
			format: FORMAT_FLAG('json|toon'),
			mode: { value: '<ai|full>', description: 'ai (default) for an assistant; full round-trips vault state' },
			preamble: { value: '<prompt id>', description: 'Wrap with a Share/Sync prompt (bare flag = review)' },
			status: { value: '<a,b>', description: 'Only these statuses' },
			area: { value: '<a,b>', description: 'Only these areas' },
			labels: { value: '<a,b>', description: 'Only tasks with any of these labels' },
			parent: { value: '<a,b>', description: 'Only these projects (hash or name)' },
			completed: { ...COMPLETED_FLAG, description: 'Completed tasks (default exclude; completed-within= implies include)' },
			'completed-within': { value: '<days>', description: 'Only completed work from the last n days' },
			'show-notes': SHOW_NOTES_FLAG('full'),
		},
		run: runExport,
	},
	...ACTION_COMMANDS,
	APPLY_COMMAND,
	LINT_COMMAND,
	...guideCommands(() => CLI_COMMANDS),
];

export const CLI_COMMANDS: readonly CliCommand[] = COMMANDS.map(strictFlags);
