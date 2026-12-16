/**
 * Scroll geometry for the dependency graph: where a tall lane's title sits while
 * the lane is partly off screen, and where to scroll to bring a lane or a card
 * into view.
 *
 * CSS `position: sticky` can't do the first one: the lane headers live inside a
 * `transform: scale()` stage, and sticky offsets ignore transforms, so the title
 * would drift at any zoom but 100%.
 *
 * "Layout px" are the layout engine's unscaled pixels; "screen px" are the
 * scroll box's. Pure: no DOM, no Obsidian.
 */

/** The vertical slice of the stage on screen, in layout px. */
export interface StageRange {
	top: number;
	bottom: number;
}

/** `null` until the scroll box has been measured. */
export function visibleStageRange(
	scrollTop: number,
	viewportHeight: number,
	padTop: number,
	scale: number,
): StageRange | null {
	if (viewportHeight <= 0 || scale <= 0) return null;
	return {
		top: (scrollTop - padTop) / scale,
		bottom: (scrollTop + viewportHeight - padTop) / scale,
	};
}

/**
 * How far to push a lane header's content in from the header's top and bottom so
 * it stays inside the visible part of the lane, like a spreadsheet's frozen
 * panes. The content never gets less than `minContent`, so once less than that
 * much of the lane is on screen it scrolls away with the lane's end.
 */
export function laneContentInsets(
	lane: { topPx: number; heightPx: number },
	visible: StageRange | null,
	minContent: number,
): { top: number; bottom: number } {
	const slack = lane.heightPx - minContent;
	if (!visible || slack <= 0) return { top: 0, bottom: 0 };
	const clamp = (value: number, max: number): number => Math.round(Math.min(Math.max(0, value), max));
	const top = clamp(visible.top - lane.topPx, slack);
	const bottom = clamp(lane.topPx + lane.heightPx - visible.bottom, slack - top);
	return { top, bottom };
}

export interface ScrollBox {
	width: number;
	height: number;
	padLeft: number;
	padTop: number;
	scale: number;
}

export interface ScrollTarget {
	left: number;
	top: number;
}

/**
 * Scroll so a lane's top edge sits `margin` screen px below the viewport's top,
 * and its leftmost card clears the sticky lane headers (`contentLeft` is where
 * cards start in column 0, in layout px).
 */
export function laneScrollTarget(
	lane: { topPx: number },
	firstCardX: number,
	contentLeft: number,
	box: ScrollBox,
	margin = 12,
): ScrollTarget {
	return {
		left: Math.max(0, (firstCardX - contentLeft) * box.scale),
		top: Math.max(0, box.padTop + lane.topPx * box.scale - margin),
	};
}

/** Scroll so a card is centred in the part of the viewport right of the lane headers. */
export function cardScrollTarget(
	card: { x: number; y: number; width: number; height: number },
	headerWidth: number,
	box: ScrollBox,
): ScrollTarget {
	const covered = headerWidth * box.scale;
	const centreX = box.padLeft + (card.x + card.width / 2) * box.scale;
	const centreY = box.padTop + (card.y + card.height / 2) * box.scale;
	return {
		left: Math.max(0, centreX - (covered + (box.width - covered) / 2)),
		top: Math.max(0, centreY - box.height / 2),
	};
}
