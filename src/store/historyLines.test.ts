import { describe, expect, it } from 'vitest';
import { appendHistory, archiveHistoryLine, statusHistoryLine } from './historyLines';

const line = statusHistoryLine('2026-12-18T14:30-05:00', 'Planned', 'In Progress');

describe('appendHistory', () => {
	it('starts, grows and caps a list of text', () => {
		expect(line).toBe('2026-12-18T14:30-05:00 Planned → In Progress');
		expect(appendHistory(undefined, line, 5)).toEqual([line]);
		expect(appendHistory(['a', 'b'], 'c', 2)).toEqual(['b', 'c']);
	});

	it('survives the property being switched to Text', () => {
		expect(appendHistory('a', 'b', 5)).toEqual(['a', 'b']);
		expect(appendHistory('', 'b', 5)).toEqual(['b']);
	});

	it('turns the old archive objects into text, and drops nothing it can\'t read', () => {
		const out = appendHistory([{ action: 'archived', date: '2026-08-01T12:00:00.000Z', reason: 'user' }, { odd: 1 }], archiveHistoryLine('s', 'restored', 'user'), 5);
		expect(out[0]).toMatch(/^2026-0[78]-\d{2}T\d{2}:\d{2}[+-]\d{2}:\d{2} archived \(user\)$/);
		expect(out.slice(1)).toEqual(['{"odd":1}', 's restored (user)']);
	});
});
