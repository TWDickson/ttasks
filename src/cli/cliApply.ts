/**
 * `ttasks:apply file=<json>`: several different writes in one call, checked
 * together and reported with one combined impact.
 *
 * The file is a list of edits. Each names an `action` (`create`, `update`,
 * `complete`) and otherwise holds that command's flags, so there is nothing new
 * to learn and nothing decided here: every edit becomes the params of the single
 * command and goes through its planner. Two things JSON gives for free are kept:
 * `_` works for `-` in a key (the output's own field names), and text is exact,
 * so a backslash in `notes` is a backslash.
 *
 * **Plan, then plan again.** Every edit is planned against the result of the ones
 * before it, and one mistake anywhere means nothing is written. While writing,
 * each edit is planned once more against the store as it then is, because a task
 * the file creates only gets its real ref and path at that point. Later edits can
 * refer to it as `new1`, `new2`… (in order of creation) or by its name.
 *
 * Pure (boundary-listed): the file is read through `CliActions`.
 */
import {
	CliArgumentError, FORMAT_FLAG, guardedAsync, outputFormat, withTasks,
	type CliActions, type CliCommand, type CliContext, type CliParams,
} from './cliCore';
import {
	CLEARABLE, COMPLETE_FLAGS, CREATE_FLAGS, DRY_RUN_FLAG, UPDATE_FLAGS,
	planComplete, planCreate, planUpdate, runPlans, type Verb, type WritePlan,
} from './cliActions';

const ACTIONS = {
	create: { verb: 'created', flags: CREATE_FLAGS },
	update: { verb: 'updated', flags: UPDATE_FLAGS },
	complete: { verb: 'completed', flags: COMPLETE_FLAGS },
} as const satisfies Record<string, { verb: Verb; flags: Record<string, unknown> }>;
type Action = keyof typeof ACTIONS;
const ACTION_NAMES = Object.keys(ACTIONS) as Action[];

/** Flags of the call itself, not of one edit. */
const CALL_FLAGS = new Set(['dry-run', 'format']);
/** Flags that name tasks, where `new1` can stand for one the file creates. */
const REF_FLAGS = ['id', 'parent', 'depends-on', 'add-depends-on', 'remove-depends-on'];
const TEXT_FLAGS = new Set(['notes', 'append-notes', 'add-update']);

interface Edit {
	action: Action;
	params: CliParams;
}

/** UTF-8, or the UTF-16 that Windows PowerShell's `>` writes; a byte-order mark is dropped. */
export function decodeJsonText(bytes: ArrayBuffer | Uint8Array): string {
	const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
	const encoding = view[0] === 0xff && view[1] === 0xfe ? 'utf-16le' : view[0] === 0xfe && view[1] === 0xff ? 'utf-16be' : 'utf-8';
	return new TextDecoder(encoding).decode(view).replace(/^\uFEFF/, '');
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null && !Array.isArray(value);

/** One JSON value as the flag text the command would have been given; undefined = leave the flag out. */
function flagText(flag: string, value: unknown, action: Action): string | undefined {
	if (TEXT_FLAGS.has(flag)) {
		if (value === null) return '';
		if (typeof value !== 'string') throw new CliArgumentError(`${flag} must be text`);
		// The command turns `\n` typed in a shell into a line break. JSON text is already exact.
		return value.replace(/\\/g, '\\\\');
	}
	if (value === null || value === '' || (Array.isArray(value) && !value.length)) {
		if (action === 'create') return undefined;
		if (flag === 'priority') return 'None';
		if (!CLEARABLE.has(flag)) throw new CliArgumentError(`${flag} can't be cleared`);
		return 'none';
	}
	const items = Array.isArray(value) ? value : [value];
	return items.map((item) => {
		if (!['string', 'number', 'boolean'].includes(typeof item)) throw new CliArgumentError(`${flag} must be text, a number, true, false, null or a list`);
		if (Array.isArray(value) && String(item).includes(',')) throw new CliArgumentError(`${flag}: "${String(item)}" has a comma in it; give the hash instead`);
		return String(item);
	}).join(',');
}

function parseEdit(raw: unknown): Edit {
	if (!isRecord(raw)) throw new CliArgumentError('is not an object');
	const action = ACTION_NAMES.find((name) => name === raw.action);
	if (!action) throw new CliArgumentError(`needs an action${raw.action === undefined ? '' : `; "${String(raw.action)}" isn't one`}`, ACTION_NAMES, 'unknown-value');
	const allowed = Object.keys(ACTIONS[action].flags).filter((flag) => !CALL_FLAGS.has(flag));
	const params: Record<string, string> = {};
	for (const [key, value] of Object.entries(raw)) {
		if (key === 'action') continue;
		const flag = key.replace(/_/g, '-');
		if (!allowed.includes(flag)) throw new CliArgumentError(`"${key}" is not a field of ${action}`, ['action', ...allowed]);
		if (flag in params) throw new CliArgumentError(`"${key}" is given twice`);
		const text = flagText(flag, value, action);
		if (text !== undefined) params[flag] = text;
	}
	return { action, params };
}

/** The edits in the file: a list, or `{"edits": […]}`. */
function parseEdits(text: string): unknown[] {
	let data: unknown;
	try {
		data = JSON.parse(text);
	} catch (error) {
		// The parser's own message quotes the file, so only the place is passed on.
		const position = /position (\d+)/.exec(error instanceof Error ? error.message : '')?.[1];
		const line = position === undefined ? '' : ` (line ${text.slice(0, Number(position)).split('\n').length})`;
		throw new CliArgumentError(`the file isn't valid JSON${line}`);
	}
	const edits = isRecord(data) ? data.edits : data;
	if (!Array.isArray(edits)) throw new CliArgumentError('the file must hold a list of edits, or {"edits": [...]}');
	if (!edits.length) throw new CliArgumentError('the file has no edits', undefined, 'nothing-to-change');
	return edits;
}

/** `params` with every `new1`-style ref replaced by the task's real one, once it has one. */
function withCreatedRefs(params: CliParams, created: ReadonlyMap<string, string>): CliParams {
	const next: Record<string, string> = { ...params };
	for (const flag of REF_FLAGS) {
		const raw = next[flag];
		if (raw !== undefined) next[flag] = raw.split(',').map((ref) => created.get(ref.trim().replace(/^#/, '').toLowerCase()) ?? ref).join(',');
	}
	return next;
}

function planEdit({ action, params }: Edit, ctx: CliContext, ref: string): WritePlan {
	if (action === 'create') return planCreate(params, ctx, ref);
	return (action === 'update' ? planUpdate : planComplete)(params, ctx)[0];
}

/** Every edit as plans, one per task, each seeing the earlier ones as they will be. */
function planEdits(raws: unknown[], ctx: CliContext): WritePlan[] {
	const plans: WritePlan[] = [];
	let working = ctx;
	let creates = 0;
	raws.forEach((raw, index) => {
		try {
			const edit = parseEdit(raw);
			const ref = edit.action === 'create' ? `new${++creates}` : '';
			// `id: [a, b]` is one edit per task, so each can be planned again on its own.
			const ids = [...new Set((edit.params.id ?? '').split(',').map((id) => id.trim()).filter(Boolean))];
			const singles = ids.length > 1 ? ids.map((id) => ({ ...edit, params: { ...edit.params, id } })) : [edit];
			for (const single of singles) {
				const { verb } = ACTIONS[single.action];
				const plan = planEdit(single, working, ref);
				plans.push({
					...plan,
					verb,
					replan: (live, created) => ({ ...planEdit({ ...single, params: withCreatedRefs(single.params, created) }, live, ref), verb }),
				});
				working = withTasks(working, [plan.after]);
			}
		} catch (error) {
			if (error instanceof CliArgumentError) {
				throw new CliArgumentError(`edit ${index + 1} of ${raws.length}: ${error.message}. Nothing was written`, error.valid, error.code);
			}
			throw error;
		}
	});
	return plans;
}

async function runApply(params: CliParams, ctx: CliContext, actions: CliActions): Promise<string> {
	const format = outputFormat(params, ['json', 'text'] as const);
	return guardedAsync(format, async () => {
		const path = params.file?.trim();
		if (!path || path === 'true') throw new CliArgumentError('give the edits as file=<path to a JSON file>');
		let bytes: ArrayBuffer | Uint8Array;
		try {
			bytes = await actions.readFile(path);
		} catch (error) {
			throw new CliArgumentError(`file=${path} can't be read: ${error instanceof Error ? error.message : String(error)}`, undefined, 'not-found');
		}
		return runPlans('applied', planEdits(parseEdits(decodeJsonText(bytes)), ctx), params, ctx, actions, format);
	});
}

export const APPLY_COMMAND: CliCommand = {
	id: 'ttasks:apply',
	description: 'Make several different writes at once, from a JSON file of create, update and complete edits. All are checked first, and one impact covers them all.',
	flags: {
		file: { value: '<path>', description: 'A JSON list of edits: {"action": "update", "id": "a1b2c3", "status": "Hold"}. A full path, or one relative to the vault', required: true },
		'dry-run': DRY_RUN_FLAG,
		format: FORMAT_FLAG('json|text'),
	},
	run: runApply,
};
