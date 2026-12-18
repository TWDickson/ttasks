/**
 * Dated updates in a note body: what happened, kept apart from the description.
 *
 * Written in one form, under a section of its own, newest first:
 *
 *     ## Updates
 *
 *     ### 2026-12-18T14:30-05:00 Optional title
 *     Text.
 *
 * Read leniently, because people edit notes by hand: a stamp may be a date alone,
 * have no offset (then it is local time), or use `T13-45`; and a `##` heading that
 * starts with a date is an update wherever it stands, which is how they were
 * written before the section existed. Anything unrecognised inside the section is
 * still listed, with its text as typed. The note is the source of truth: adding an
 * update inserts lines and never moves, reformats or removes any.
 *
 * Pure: no Obsidian dependency, and the caller supplies the time.
 */
import { formatHumanDate, isCalendarDate, localIsoTimestamp, startsLikeDate } from './dateUtils';

export interface Stamp {
	date: string;
	/** `HH:MM`, or null when only a date was given. */
	time: string | null;
	/** `-05:00`, `Z`, or null when none was given. */
	offset: string | null;
}

export interface TaskUpdate {
	/** Null when the heading has no date that can be read; `title` then holds it as typed. */
	stamp: Stamp | null;
	title: string;
	/** Markdown under the heading. */
	body: string;
}

export interface ParsedNotes {
	/** The body without its updates. */
	description: string;
	/** Newest first. */
	updates: TaskUpdate[];
}

const STAMP = /^(\S{10})(?:(?:T(\d{2})[:-](\d{2})| (\d{2}):(\d{2}))(?::\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?(?=$|[\s:,>–—-])/;

/** A stamp at the start of `text`, and what follows it. */
export function readStamp(text: string): { stamp: Stamp | null; rest: string } {
	const match = STAMP.exec(text);
	if (!match || !isCalendarDate(match[1])) return { stamp: null, rest: text };
	const hour = match[2] ?? match[4];
	const minute = match[3] ?? match[5];
	const timed = hour !== undefined && Number(hour) < 24 && Number(minute) < 60;
	if (hour !== undefined && !timed) return { stamp: null, rest: text };
	const offset = match[6] ? match[6].replace(/^([+-]\d{2})(\d{2})$/, '$1:$2') : null;
	return {
		stamp: { date: match[1], time: timed ? `${hour}:${minute}` : null, offset },
		rest: text.slice(match[0].length).replace(/^[\s:,>–—-]+/, ''),
	};
}

/** The instant of a stamp; no offset means this device's local time. */
const instant = (date: string, time: string, offset: string | null): number => Date.parse(`${date}T${time}:00${offset ?? ''}`);

interface Line {
	text: string;
	/** Heading level, 0 for any other line (headings inside code blocks included). */
	level: number;
	heading: string;
}

function readLines(body: string): { lines: Line[]; openFence: string | null } {
	let fence: string | null = null;
	const lines = body.split('\n').map((raw): Line => {
		const text = raw.replace(/\r$/, '');
		const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(text);
		if (fence !== null) {
			if (marker && marker[1][0] === fence[0] && marker[1].length >= fence.length && !marker[2].trim()) fence = null;
			return { text: raw, level: 0, heading: '' };
		}
		if (marker && !(marker[1][0] === '`' && marker[2].includes('`'))) {
			fence = marker[1];
			return { text: raw, level: 0, heading: '' };
		}
		const heading = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$/.exec(text);
		return { text: raw, level: heading ? heading[1].length : 0, heading: heading?.[2] ?? '' };
	});
	return { lines, openFence: fence };
}

const isUpdatesHeading = (line: Line): boolean => line.level > 0 && line.level < 6 && /^updates:?$/i.test(line.heading.trim());
/** An update from before the section: `## 2026-12-07 …`. */
const isLooseUpdate = (line: Line): boolean => line.level === 2 && startsLikeDate(line.heading);

/** The line after the section or entry that starts at `from`: the next heading of `level` or higher. */
function endOf(lines: Line[], from: number, level: number): number {
	for (let i = from + 1; i < lines.length; i++) if (lines[i].level > 0 && lines[i].level <= level) return i;
	return lines.length;
}

const textOf = (lines: Line[]): string => lines.map((line) => line.text).join('\n').trim();

const toUpdate = (heading: string, body: Line[]): TaskUpdate => {
	const { stamp, rest } = readStamp(heading);
	return { stamp, title: rest, body: textOf(body) };
};

export function parseTaskUpdates(body: string): ParsedNotes {
	const { lines } = readLines(body);
	const description: Line[] = [];
	const loose: TaskUpdate[] = [];
	const section: TaskUpdate[] = [];
	for (let i = 0; i < lines.length;) {
		const line = lines[i];
		if (isUpdatesHeading(line)) {
			const end = endOf(lines, i, line.level);
			const starts: number[] = [];
			for (let j = i + 1; j < end; j++) {
				if (lines[j].level === line.level + 1 || (lines[j].level > 0 && startsLikeDate(lines[j].heading))) starts.push(j);
			}
			const preface = lines.slice(i + 1, starts[0] ?? end);
			if (textOf(preface)) section.push(toUpdate('', preface));
			starts.forEach((start, n) => section.push(toUpdate(lines[start].heading, lines.slice(start + 1, starts[n + 1] ?? end))));
			i = end;
		} else if (isLooseUpdate(line)) {
			const end = endOf(lines, i, line.level);
			loose.push(toUpdate(line.heading, lines.slice(i + 1, end)));
			i = end;
		} else {
			description.push(line);
			i++;
		}
	}
	return { description: textOf(description), updates: newestFirst([...loose, ...section.reverse()]) };
}

/**
 * Sort by time. `updates` comes in the order the note implies (oldest first), and
 * an entry that doesn't say enough keeps its place in it: a date without a time
 * follows the entry before it that day, and one with no date stays beside its
 * neighbour.
 */
function newestFirst(updates: TaskUpdate[]): TaskUpdate[] {
	let previous = { date: '', at: -Infinity };
	const keyed = updates.map((update, order) => {
		if (update.stamp) {
			const { date, time, offset } = update.stamp;
			const at = time === null && date === previous.date ? previous.at : instant(date, time ?? '00:00', offset);
			previous = { date, at };
		}
		return { update, at: previous.at, order };
	});
	return keyed.sort((a, b) => (a.at === b.at ? b.order - a.order : a.at < b.at ? 1 : -1)).map((entry) => entry.update);
}

/** `2026-12-18T14:30-05:00`: local time to the minute, with its UTC offset. */
export function minuteStamp(now?: Date): string {
	return localIsoTimestamp(now).replace(/(T\d{2}:\d{2}):\d{2}/, '$1');
}

/** Text as it can stand under a heading of `level`: its own headings go below it, and a code block is closed. */
function nestText(text: string, level: number): string {
	const { lines, openFence } = readLines(text.trim());
	const top = Math.min(...lines.map((line) => line.level || 7));
	const shift = Math.max(0, level + 1 - top);
	const nested = lines.map((line) => {
		if (!line.level || !shift) return line.text;
		return line.text.replace(/#+/, '#'.repeat(Math.min(6, line.level + shift)));
	});
	if (openFence) nested.push(openFence);
	return nested.join('\n');
}

const joinBlocks = (...blocks: string[]): string => blocks.filter((block) => block.trim()).join('\n\n');

/** `body` with a new update on top of its Updates section, which is added when missing. */
export function addTaskUpdate(body: string, text: string, stamp: string): string {
	const { lines, openFence } = readLines(body);
	const at = lines.findIndex(isUpdatesHeading);
	const raw = (from: number, to?: number) => lines.slice(from, to).map((line) => line.text).join('\n');
	const entry = (level: number) => `${'#'.repeat(level)} ${stamp}\n${nestText(text, level)}`;

	if (at >= 0) {
		const level = lines[at].level;
		const end = endOf(lines, at, level);
		// Text typed straight under the heading stays there, not inside the new entry.
		let before = at + 1;
		while (before < end && lines[before].level === 0) before++;
		return joinBlocks(raw(0, before).trimEnd(), entry(level + 1), raw(before).trimStart());
	}
	// Above the older `## <date>` updates, so the newest is still the first one met.
	const firstLoose = lines.findIndex(isLooseUpdate);
	const split = firstLoose >= 0 ? firstLoose : lines.length;
	const description = raw(0, split).trimEnd() + (firstLoose < 0 && openFence ? `\n${openFence}` : '');
	return joinBlocks(description, `## Updates\n\n${entry(3)}`, raw(split).trimStart());
}

/** `body` with a paragraph added to the end of its description, above the Updates section. */
export function appendToDescription(body: string, text: string): string {
	const { lines } = readLines(body);
	const at = lines.findIndex(isUpdatesHeading);
	const raw = (from: number, to?: number) => lines.slice(from, to).map((line) => line.text).join('\n');
	if (at < 0) return body.trim() ? `${body.trimEnd()}\n\n${text}` : text;
	return joinBlocks(raw(0, at).trimEnd(), text, raw(at));
}

/** `Dec 18, 14:30`, with the offset only when it isn't the one this device has at that time. */
export function formatStamp(stamp: Stamp, today: string): string {
	const day = formatHumanDate(stamp.date, today);
	if (stamp.time === null) return day;
	const same = stamp.offset === null || instant(stamp.date, stamp.time, stamp.offset) === instant(stamp.date, stamp.time, null);
	return `${day}, ${stamp.time}${same ? '' : ` (UTC${stamp.offset === 'Z' ? '' : stamp.offset})`}`;
}
