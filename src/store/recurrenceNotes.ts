/**
 * Preserve task notes on recurrence while resetting checklist completion state.
 *
 * Converts markdown checklist markers from [x]/[X] to [ ] and leaves all other
 * note content unchanged.
 */
export function resetChecklistCompletionInNotes(notes: string): string {
	if (!notes) return notes;

	return notes.replace(/^([ \t]*(?:[-*+]|\d+\.)\s+\[)(x|X)(\])/gm, '$1 $3');
}

/** How many checklist items in `notes` are still unticked, in the same list forms. */
export function untickedChecklistItems(notes: string): number {
	return notes.match(/^[ \t]*(?:[-*+]|\d+\.)\s+\[ \]/gm)?.length ?? 0;
}
