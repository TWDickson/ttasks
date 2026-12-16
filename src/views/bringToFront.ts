/**
 * "Bring TTasks to the front" (feedback 2026-12-08): every TTasks pane, opened
 * if closed and switched to its TTasks tab, with the keyboard left on the board.
 *
 * - **Desktop** — the task rail on the left (the priority), and on the right
 *   the Pomodoro pane while a session is on, otherwise the detail pane.
 * - **Mobile** — the sidebars are drawers that cover the board, so one thing
 *   at a time: the board first, and if it's already showing, the task rail.
 *
 * Pure: the workspace calls are injected.
 */
export interface FrontPanes {
	isMobile: boolean;
	/** The board is the view being looked at right now. */
	boardActive: boolean;
	/** A Pomodoro session (focus or break, running or paused) is on. */
	pomodoroActive: boolean;
	showBoard: () => Promise<void>;
	showRail: () => Promise<void>;
	showDetail: () => Promise<void>;
	showPomodoro: () => Promise<void>;
}

export async function bringPanesToFront(panes: FrontPanes): Promise<void> {
	if (panes.isMobile) {
		await (panes.boardActive ? panes.showRail() : panes.showBoard());
		return;
	}
	await panes.showRail();
	await (panes.pomodoroActive ? panes.showPomodoro() : panes.showDetail());
	// Last, so the board ends up as the active pane.
	await panes.showBoard();
}
