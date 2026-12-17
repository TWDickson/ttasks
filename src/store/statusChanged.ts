/**
 * Pure helpers for the status_changed field.
 * No Obsidian API dependencies — fully unit-testable.
 */

/**
 * Determines whether a `status_changed` timestamp should be written.
 *
 * Returns `today` when the status is genuinely changing (new value differs
 * from the current value stored in frontmatter). Returns `undefined` when
 * the status is not part of the update, or when it has not changed — in
 * which case the caller should leave `status_changed` untouched.
 */
export function computeStatusChanged(
	currentStatus: string | undefined,
	nextStatus: string | undefined,
	today: string,
): string | undefined {
	if (nextStatus === undefined) return undefined;       // status not being updated
	if (nextStatus === currentStatus) return undefined;   // status unchanged
	return today;                                         // status is changing
}

/**
 * Derives the `completed` date to write with a status: only a complete task has
 * one.
 *
 * - Transition **into** completion → `today` (stamp the completion date), unless
 *   the update sets `completed` itself; the caller checks that.
 * - Any **other** status → `null`, whatever the previous one was. A date left by
 *   a hand edit or an older version goes with the next status change, and an
 *   update that names a date beside an open status doesn't get to keep it.
 * - Status not being updated, or already complete → `undefined` (leave it).
 */
export function computeCompletedOnStatusChange(
	previousStatus: string | undefined,
	nextStatus: string | undefined,
	completionStatus: string,
	today: string,
): string | null | undefined {
	if (nextStatus === undefined) return undefined;
	if (nextStatus !== completionStatus) return null;
	return previousStatus === completionStatus ? undefined : today;
}

/**
 * The `start_date` to write when a task moves into the start status: today,
 * when it has none or is still set to start later. An earlier date is kept, so
 * resuming paused work doesn't lose when it began. `undefined` = leave it.
 *
 * Callers should only apply the result when the update does not explicitly set
 * `start_date` — an explicit value always wins.
 */
export function computeStartOnStatusChange(
	previousStatus: string | undefined,
	nextStatus: string | undefined,
	startStatus: string,
	currentStart: string | null,
	today: string,
): string | undefined {
	if (nextStatus !== startStatus || nextStatus === previousStatus) return undefined;
	return currentStart === null || currentStart > today ? today : undefined;
}

/**
 * Picks the best available date for the stale-in-progress reminder rule.
 *
 * Prefers `status_changed` (set whenever the status field is written) because
 * it accurately reflects when the task entered the current status. Falls back
 * to `start_date` for tasks created before the `status_changed` field existed,
 * and returns null if neither is available (the rule is silently skipped).
 */
export function resolveStaleDate(
	statusChanged: string | null | undefined,
	startDate: string | null | undefined,
): string | null {
	if (statusChanged != null) return statusChanged;
	if (startDate != null) return startDate;
	return null;
}
