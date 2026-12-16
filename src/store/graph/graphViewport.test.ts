import { describe, expect, it } from 'vitest';
import { cardScrollTarget, laneContentInsets, laneScrollTarget, visibleStageRange } from './graphViewport';

describe('visibleStageRange', () => {
	it('is null before the scroll box has a size', () => {
		expect(visibleStageRange(0, 0, 22, 1)).toBeNull();
	});

	it('converts screen px to layout px through the zoom', () => {
		expect(visibleStageRange(122, 400, 22, 0.5)).toEqual({ top: 200, bottom: 1000 });
	});
});

describe('laneContentInsets', () => {
	const lane = { topPx: 100, heightPx: 2000 };
	const MIN = 180;

	it('leaves a fully visible lane alone', () => {
		expect(laneContentInsets(lane, { top: 0, bottom: 3000 }, MIN)).toEqual({ top: 0, bottom: 0 });
	});

	it('fits the content to the visible slice of a lane taller than the viewport', () => {
		expect(laneContentInsets(lane, { top: 600, bottom: 1200 }, MIN)).toEqual({ top: 500, bottom: 900 });
	});

	it('lets the content leave with the lane once less than the minimum is on screen', () => {
		// Only the lane's last 50px show: the content is parked at its very end.
		expect(laneContentInsets(lane, { top: 2050, bottom: 2650 }, MIN)).toEqual({ top: 1820, bottom: 0 });
		// Only its first 50px show: parked at its start.
		expect(laneContentInsets(lane, { top: -450, bottom: 150 }, MIN)).toEqual({ top: 0, bottom: 1820 });
	});

	it('never squeezes content below the minimum in a viewport shorter than it', () => {
		const { top, bottom } = laneContentInsets(lane, { top: 600, bottom: 700 }, MIN);
		expect(lane.heightPx - top - bottom).toBe(MIN);
	});

	it('does nothing to a lane shorter than the minimum', () => {
		expect(laneContentInsets({ topPx: 0, heightPx: 120 }, { top: 60, bottom: 600 }, MIN)).toEqual({ top: 0, bottom: 0 });
	});
});

describe('scroll targets', () => {
	const box = { width: 800, height: 600, padLeft: 20, padTop: 22, scale: 0.5 };

	it('puts a lane at the top, scrolled to its first card', () => {
		expect(laneScrollTarget({ topPx: 1000 }, 84, 84, box)).toEqual({ left: 0, top: 510 });
		expect(laneScrollTarget({ topPx: 1000 }, 320, 84, box).left).toBe(118);
	});

	it('never targets a negative scroll', () => {
		expect(laneScrollTarget({ topPx: 0 }, 0, 84, box)).toEqual({ left: 0, top: 10 });
		expect(cardScrollTarget({ x: 84, y: 20, width: 196, height: 96 }, 60, box)).toEqual({ left: 0, top: 0 });
	});

	it('centres a card in the space right of the lane headers', () => {
		const target = cardScrollTarget({ x: 2000, y: 3000, width: 200, height: 100 }, 60, box);
		// Card centre on screen: x = 20 + 2100/2 - left, y = 22 + 3050/2 - top.
		expect(1070 - target.left).toBe(30 + 770 / 2);
		expect(1547 - target.top).toBe(300);
	});
});
