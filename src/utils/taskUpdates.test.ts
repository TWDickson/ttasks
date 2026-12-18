import { describe, expect, it } from 'vitest';
import { addTaskUpdate, appendToDescription, formatStamp, minuteStamp, parseTaskUpdates, readStamp } from './taskUpdates';

const STAMP = '2026-12-18T14:30-05:00';
const heads = (body: string) => parseTaskUpdates(body).updates.map((u) => `${u.stamp ? `${u.stamp.date}${u.stamp.time ? ` ${u.stamp.time}` : ''}` : '?'}|${u.title}|${u.body}`);

describe('readStamp', () => {
	it.each([
		['2026-12-18T14:30-05:00 Second quote', '2026-12-18', '14:30', '-05:00', 'Second quote'],
		['2026-12-18T14:30:05Z', '2026-12-18', '14:30', 'Z', ''],
		['2026-12-18T14:30-0500', '2026-12-18', '14:30', '-05:00', ''],
		['2026-11-27T16-13', '2026-11-27', '16:13', null, ''],
		['2026-12-18 14:30 Call', '2026-12-18', '14:30', null, 'Call'],
		['2026-11-06: re-scoped', '2026-11-06', null, null, 're-scoped'],
		['2026-09-14 -> Looking into it', '2026-09-14', null, null, 'Looking into it'],
		['2026-12-07', '2026-12-07', null, null, ''],
	])('%s', (text, date, time, offset, rest) => {
		expect(readStamp(text)).toEqual({ stamp: { date, time, offset }, rest });
	});

	it.each(['2026-11-300lT16-16', '2026-13-01', '2026-02-30', '2026-12-18T99:00', 'Sequence'])('leaves %s as typed', (text) => {
		expect(readStamp(text)).toEqual({ stamp: null, rest: text });
	});
});

describe('parseTaskUpdates', () => {
	it('splits the description from the section, newest first', () => {
		const body = `Fix the fence.\n\n## Updates\n\n### ${STAMP} Quote\nToo much.\n\n### 2026-12-15T09:10-05:00\nCalled.\n\n## To do\n- [ ] Pay`;
		expect(parseTaskUpdates(body).description).toBe('Fix the fence.\n\n## To do\n- [ ] Pay');
		expect(heads(body)).toEqual(['2026-12-18 14:30|Quote|Too much.', '2026-12-15 09:10||Called.']);
	});

	it('reads older dated headings, which run oldest first, and keeps same-day order', () => {
		const body = 'Do it.\n\n## Sequence\n1. One\n\n## 2026-12-07T11:30\na\n\n## 2026-12-07T13:30\nb\n\n## 2026-12-07\nc\n\n## 2026-12-11\nd\n\n## 2026-12-11 Correction\ne';
		expect(parseTaskUpdates(body).description).toBe('Do it.\n\n## Sequence\n1. One');
		expect(parseTaskUpdates(body).updates.map((u) => u.body)).toEqual(['e', 'd', 'c', 'b', 'a']);
	});

	it('keeps a mistyped stamp beside its neighbours', () => {
		expect(heads('## 2026-11-27T16-13\na\n\n## 2026-11-300lT16-16\nb\n\n## 2026-12-04T16:50\nc')).toEqual([
			'2026-12-04 16:50||c', '?|2026-11-300lT16-16|b', '2026-11-27 16:13||a',
		]);
	});

	it('merges both forms by time, comparing instants across offsets', () => {
		const body = '## Updates\n\n### 2026-12-18T09:00+09:00\nTokyo\n\n### 2026-12-17T18:00-05:00\nToronto\n\n## 2026-12-01\nold';
		expect(parseTaskUpdates(body).updates.map((u) => u.body)).toEqual(['Tokyo', 'Toronto', 'old']);
	});

	it('ignores headings in code blocks, and keeps subheadings with their update', () => {
		const body = '```md\n## 2026-12-01\n## Updates\n```\n\n## 2026-12-02\n### Detail\nx\n\n```\n## 2026-12-03\n```';
		expect(parseTaskUpdates(body).description).toContain('## Updates');
		expect(heads(body)).toEqual(['2026-12-02||### Detail\nx\n\n```\n## 2026-12-03\n```']);
	});

	it('lists anything else in the section as written', () => {
		expect(heads('## Updates\nLoose text\n\n### Someday\nx')).toEqual(['?||Loose text', '?|Someday|x']);
	});

	it('finds nothing in an ordinary body', () => {
		expect(parseTaskUpdates('Just text\r\nwith 2026-12-01 in it')).toMatchObject({ updates: [] });
		expect(parseTaskUpdates('')).toEqual({ description: '', updates: [] });
	});
});

describe('addTaskUpdate', () => {
	it('starts the section, then adds on top of it', () => {
		const once = addTaskUpdate('Fix the fence.', 'Called.', '2026-12-15T09:10-05:00');
		expect(once).toBe('Fix the fence.\n\n## Updates\n\n### 2026-12-15T09:10-05:00\nCalled.');
		expect(addTaskUpdate(once, 'Quote in.', STAMP)).toBe(
			`Fix the fence.\n\n## Updates\n\n### ${STAMP}\nQuote in.\n\n### 2026-12-15T09:10-05:00\nCalled.`);
		expect(addTaskUpdate('', 'First', STAMP)).toBe(`## Updates\n\n### ${STAMP}\nFirst`);
	});

	it.each([
		['older dated headings', 'Text\n\n## 2026-12-01\nold\n\n## 2026-12-02: x\nolder'],
		['sections after it', 'Text\n\n## Updates\n\n### 2026-12-01\nold\n\n## Links\nx'],
		['an empty section', 'Text\n\n## Updates\n\n## Links\nx'],
		['loose text under the heading', 'Text\n\n## updates:\nA remark\n\n### 2026-12-01\nold'],
		['a top-level heading', 'Text\n\n# Updates\n\n## 2026-12-01\nold'],
		['two sections', '## Updates\n\n### 2026-12-02\na\n\n## Updates\n\n### 2026-12-01\nb'],
		['odd spacing and Windows line ends', 'Text  \r\n\r\n\r\n## 2026-12-01\r\nold'],
		['an unclosed code block', 'Text\n\n```\ncode'],
	])('only inserts: %s', (_name, body) => {
		const result = addTaskUpdate(body, 'New', STAMP);
		const left = result.split('\n').map((line) => line.trimEnd());
		for (const line of body.split('\n').map((l) => l.trimEnd()).filter(Boolean)) {
			const at = left.indexOf(line);
			expect(at, line).toBeGreaterThanOrEqual(0);
			left.splice(0, at + 1);
		}
		const { updates } = parseTaskUpdates(result);
		expect(updates.find((update) => update.stamp)).toMatchObject({ body: 'New', stamp: { date: '2026-12-18' } });
		expect(updates).toHaveLength(parseTaskUpdates(body).updates.length + 1);
	});

	it('keeps headings and open code blocks in the text inside the update', () => {
		const result = addTaskUpdate('Text\n\n## Links\nx', '# Big\n### Small\n```\n# code', STAMP);
		expect(parseTaskUpdates(result).updates).toHaveLength(1);
		expect(parseTaskUpdates(result).updates[0].body).toBe('#### Big\n###### Small\n```\n# code\n```');
	});
});

it('appendToDescription stays above the section', () => {
	expect(appendToDescription('A', 'B')).toBe('A\n\nB');
	expect(appendToDescription('A\n\n## Updates\n\n### 2026-12-01\nx', 'B')).toBe('A\n\nB\n\n## Updates\n\n### 2026-12-01\nx');
	expect(appendToDescription('', 'B')).toBe('B');
});

it('stamps and shows local time, naming an offset only when it differs', () => {
	const now = new Date(2026, 11, 18, 14, 30, 59);
	const stamp = minuteStamp(now);
	expect(stamp).toMatch(/^2026-12-18T14:30[+-]\d{2}:\d{2}$/);
	expect(formatStamp(readStamp(stamp).stamp!, '2026-12-20')).toBe('Dec 18, 14:30');
	expect(formatStamp({ date: '2026-12-18', time: '14:30', offset: '+13:45' }, '2026-12-20')).toBe('Dec 18, 14:30 (UTC+13:45)');
	expect(formatStamp({ date: '2025-12-18', time: null, offset: null }, '2026-12-20')).toBe('Dec 18, 2025');
});
