import { describe, expect, it } from 'vitest';
import { bringPanesToFront, type FrontPanes } from './bringToFront';

async function run(state: Partial<FrontPanes>): Promise<string[]> {
	const calls: string[] = [];
	const show = (name: string) => async () => { calls.push(name); };
	await bringPanesToFront({
		isMobile: false,
		boardActive: false,
		pomodoroActive: false,
		showBoard: show('board'),
		showRail: show('rail'),
		showDetail: show('detail'),
		showPomodoro: show('pomodoro'),
		...state,
	});
	return calls;
}

describe('bringPanesToFront', () => {
	it('shows the rail and the detail pane, and ends on the board', async () => {
		expect(await run({})).toEqual(['rail', 'detail', 'board']);
	});

	it('shows Pomodoro instead of detail while a session is on', async () => {
		expect(await run({ pomodoroActive: true })).toEqual(['rail', 'pomodoro', 'board']);
	});

	it('never opens a drawer over the board on mobile', async () => {
		expect(await run({ isMobile: true, pomodoroActive: true })).toEqual(['board']);
	});

	it('opens the rail on mobile when the board is already showing', async () => {
		expect(await run({ isMobile: true, boardActive: true })).toEqual(['rail']);
	});
});
