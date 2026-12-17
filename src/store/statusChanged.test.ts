import { describe, expect, it } from 'vitest';
import { computeStatusChanged, computeCompletedOnStatusChange, computeStartOnStatusChange } from './statusChanged';

// ── computeStatusChanged ────────────────────────────────────────────────────
// Returns today when status is changing, undefined when it isn't.

describe('computeStatusChanged', () => {
	const TODAY = '2026-04-16';

	describe('when status is not part of the update', () => {
		it('returns undefined (do not touch the field)', () => {
			expect(computeStatusChanged('Active', undefined, TODAY)).toBeUndefined();
		});
	});

	describe('when status is unchanged', () => {
		it('returns undefined for identical status strings', () => {
			expect(computeStatusChanged('Active', 'Active', TODAY)).toBeUndefined();
		});

		it('returns undefined when current and next are both undefined', () => {
			expect(computeStatusChanged(undefined, undefined, TODAY)).toBeUndefined();
		});
	});

	describe('when status is actually changing', () => {
		it('returns today when status moves from one value to another', () => {
			expect(computeStatusChanged('Active', 'Done', TODAY)).toBe(TODAY);
		});

		it('returns today when a task is given a status for the first time (current undefined)', () => {
			expect(computeStatusChanged(undefined, 'Active', TODAY)).toBe(TODAY);
		});

		it('returns today when status changes to Inbox', () => {
			expect(computeStatusChanged('Done', 'Inbox', TODAY)).toBe(TODAY);
		});

		it('returns today for any non-empty date string', () => {
			expect(computeStatusChanged('Blocked', 'In Progress', '2025-01-01')).toBe('2025-01-01');
		});
	});

	describe('edge cases', () => {
		it('treats empty string current status as different from a named status', () => {
			expect(computeStatusChanged('', 'Active', TODAY)).toBe(TODAY);
		});

		it('returns undefined when both current and next are the same empty string', () => {
			expect(computeStatusChanged('', '', TODAY)).toBeUndefined();
		});
	});
});

// ── computeCompletedOnStatusChange ──────────────────────────────────────────

describe('computeCompletedOnStatusChange', () => {
	const TODAY = '2026-04-16';
	const DONE = 'Done';

	it('stamps today when transitioning into the completion status', () => {
		expect(computeCompletedOnStatusChange('Active', DONE, DONE, TODAY)).toBe(TODAY);
	});

	it('stamps today when a task is completed for the first time (previous undefined)', () => {
		expect(computeCompletedOnStatusChange(undefined, DONE, DONE, TODAY)).toBe(TODAY);
	});

	it('clears the date when transitioning out of the completion status', () => {
		expect(computeCompletedOnStatusChange(DONE, 'Active', DONE, TODAY)).toBeNull();
	});

	it('leaves the field untouched when status is not being updated', () => {
		expect(computeCompletedOnStatusChange('Active', undefined, DONE, TODAY)).toBeUndefined();
	});

	it('leaves the field untouched when status is unchanged', () => {
		expect(computeCompletedOnStatusChange(DONE, DONE, DONE, TODAY)).toBeUndefined();
	});

	it('leaves the field untouched when moving between two non-completion statuses', () => {
		expect(computeCompletedOnStatusChange('Active', 'Blocked', DONE, TODAY)).toBeUndefined();
	});
});

// ── stale-in-progress reminder source precedence ─────────────────────────────
// Pure helper: picks the best date for stale-in-progress checking.

import { resolveStaleDate } from './statusChanged';

describe('computeStartOnStatusChange', () => {
	const start = (from: string | undefined, to: string | undefined, current: string | null) =>
		computeStartOnStatusChange(from, to, 'In Progress', current, '2026-12-17');

	it('stamps today when work starts with no start date, or one still to come', () => {
		expect(start('Active', 'In Progress', null)).toBe('2026-12-17');
		expect(start(undefined, 'In Progress', null)).toBe('2026-12-17');
		expect(start('Active', 'In Progress', '2026-12-30')).toBe('2026-12-17');
	});

	it('keeps an earlier start, so resuming paused work does not lose when it began', () => {
		expect(start('Hold', 'In Progress', '2026-12-01')).toBeUndefined();
	});

	it('leaves the date alone for any other change', () => {
		expect(start('In Progress', 'In Progress', null)).toBeUndefined();
		expect(start('Active', 'Hold', null)).toBeUndefined();
		expect(start('Active', undefined, null)).toBeUndefined();
	});
});

describe('resolveStaleDate', () => {
	it('prefers status_changed over start_date', () => {
		expect(resolveStaleDate('2026-04-01', '2026-03-01')).toBe('2026-04-01');
	});

	it('falls back to start_date when status_changed is null', () => {
		expect(resolveStaleDate(null, '2026-03-01')).toBe('2026-03-01');
	});

	it('falls back to start_date when status_changed is undefined', () => {
		expect(resolveStaleDate(undefined, '2026-03-01')).toBe('2026-03-01');
	});

	it('returns null when both are null', () => {
		expect(resolveStaleDate(null, null)).toBeNull();
	});

	it('returns null when both are undefined', () => {
		expect(resolveStaleDate(undefined, undefined)).toBeNull();
	});

	it('returns status_changed even when start_date is present (status_changed wins)', () => {
		expect(resolveStaleDate('2026-04-10', '2026-04-01')).toBe('2026-04-10');
	});
});
