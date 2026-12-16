// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/svelte';
import { tick } from 'svelte';
import { writable } from 'svelte/store';
import DependencyGraph from './DependencyGraph.svelte';
import type { Task } from '../../types';
import { buildBadgePalette } from '../../utils/badgePalette';
import { buildTaskRefIndex } from '../../utils/taskRef';
import { buildImpedimentBadges, computeImpediments } from '../../query/taskImpediment';

const STATUSES = { blockStatus: 'Blocked', holdStatus: 'Hold', futureStatus: 'Future' };

function makeTask(id: string, overrides: Partial<Task> = {}): Task {
	return {
		id, slug: id, path: `Tasks/${id}.md`, name: id, type: 'task', status: 'Active', priority: 'None',
		area: null, labels: [], parent_task: null, depends_on: [], blocks: [], due_date: null, due_time: null,
		start_date: null, estimated_days: null, assigned_to: '', blocked_reason: '', source: '', repeat: null,
		reminder_override: null, notes: '', created: '2026-05-22', completed: null, status_changed: null,
		is_complete: false, is_inbox: false,
		...overrides,
	};
}

/** `shown` is what the board's filters let through; impediments use everything. */
function renderGraph(all: Task[], shown: Task[] = all) {
	const onOpen = vi.fn();
	const palette = buildBadgePalette({});
	const { container } = render(DependencyGraph, {
		props: {
			tasks: shown,
			planningTasks: all,
			palette,
			impedimentBadges: buildImpedimentBadges(computeImpediments(all, STATUSES), STATUSES, buildTaskRefIndex(all), palette),
			futureStatus: 'Future',
			activeTaskPath: writable(null),
			calendarConfig: { holidays: [], areaWorkweek: {} },
			diagnosticsEnabled: false,
			initialHiddenProjects: [],
			onHiddenProjectsChange: vi.fn(),
			onOpen,
			onHoverPreview: vi.fn(),
			onCreateDependent: vi.fn(),
			onCreateBlocker: vi.fn(),
			onCreateInProject: vi.fn(),
			onEdit: vi.fn(),
		},
	});
	const located = () => [...container.querySelectorAll<HTMLElement>('.tt-graph-node.is-located')].map((el) => el.dataset.path);
	return { container, onOpen, located };
}

describe('DependencyGraph.svelte: go to', () => {
	const scrollTo = vi.fn();
	beforeEach(() => {
		scrollTo.mockReset();
		// jsdom has no layout, so nothing to observe.
		vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
		Object.defineProperty(HTMLElement.prototype, 'scrollTo', { value: scrollTo, configurable: true });
	});
	afterEach(() => {
		vi.unstubAllGlobals();
		delete (HTMLElement.prototype as { scrollTo?: unknown }).scrollTo;
	});

	const held = makeTask('held', { status: 'Hold' });
	const middle = makeTask('middle', { depends_on: ['Tasks/held'] });
	const waiting = makeTask('waiting', { depends_on: ['Tasks/middle'] });

	it('follows "Hold upstream" past intermediate cards to the cause, and back', async () => {
		const { container, located, onOpen } = renderGraph([held, middle, waiting]);
		const badge = container.querySelector('[data-path="Tasks/waiting.md"] .tt-graph-impediment');
		await fireEvent.click(badge!);

		expect(located()).toEqual(['Tasks/held.md']);
		expect(scrollTo).toHaveBeenCalledOnce();
		expect(onOpen).not.toHaveBeenCalled();
		expect(screen.getByRole('status')).toHaveTextContent('“waiting” is waiting on “held”');
		expect(screen.queryByRole('button', { name: 'Next' })).not.toBeInTheDocument();

		await fireEvent.click(screen.getByRole('button', { name: 'Back' }));
		expect(located()).toEqual(['Tasks/waiting.md']);
		expect(screen.queryByRole('status')).not.toBeInTheDocument();
	});

	it('still opens the card when the press is not on the badge', async () => {
		const { container, onOpen } = renderGraph([held, middle]);
		await fireEvent.click(container.querySelector('[data-path="Tasks/middle.md"] .tt-graph-name')!);
		expect(onOpen).toHaveBeenCalledWith('Tasks/middle.md');
		expect(screen.queryByRole('status')).not.toBeInTheDocument();
	});

	it('steps through several causes', async () => {
		const other = makeTask('other', { status: 'Hold' });
		const both = makeTask('both', { depends_on: ['Tasks/held', 'Tasks/other'] });
		const { container, located } = renderGraph([held, other, both]);
		await fireEvent.click(container.querySelector('[data-path="Tasks/both.md"] .tt-graph-impediment')!);
		expect(located()).toEqual(['Tasks/held.md']);
		expect(screen.getByText('1 of 2')).toBeInTheDocument();
		await fireEvent.click(screen.getByRole('button', { name: 'Next' }));
		expect(located()).toEqual(['Tasks/other.md']);
		await fireEvent.click(screen.getByRole('button', { name: 'Next' }));
		expect(located()).toEqual(['Tasks/held.md']);
	});

	it('opens a cause the filters hide instead of scrolling nowhere', async () => {
		const { container, onOpen, located } = renderGraph([held, middle, waiting], [middle, waiting]);
		await fireEvent.click(container.querySelector('[data-path="Tasks/middle.md"] .tt-graph-impediment')!);
		expect(onOpen).toHaveBeenCalledWith('Tasks/held.md');
		expect(located()).toEqual([]);
		expect(screen.getByRole('status')).toHaveTextContent('isn’t on the graph');
	});

	it('drops the bar once the user opens another card', async () => {
		const { container } = renderGraph([held, middle, waiting]);
		await fireEvent.click(container.querySelector('[data-path="Tasks/waiting.md"] .tt-graph-impediment')!);
		await fireEvent.click(container.querySelector('[data-path="Tasks/middle.md"] .tt-graph-name')!);
		expect(screen.queryByRole('status')).not.toBeInTheDocument();
	});

	it('jumps to a lane, listed by name with Unassigned last, and recenters', async () => {
		const tasks = [
			makeTask('z', { type: 'project', name: 'Zeta' }), makeTask('a', { type: 'project', name: 'Alpha' }),
			makeTask('t1', { parent_task: 'Tasks/z' }), makeTask('t2', { parent_task: 'Tasks/a' }), makeTask('t3'),
		];
		const { container } = renderGraph(tasks);
		await fireEvent.click(screen.getByRole('button', { name: /go to project/i }));
		const items = screen.getAllByRole('menuitem');
		expect(items.map((item) => item.querySelector('.tt-title')?.textContent)).toEqual(['Alpha', 'Zeta', 'Unassigned']);
		await fireEvent.click(items[1]);
		expect(scrollTo.mock.calls[0][0].top).toBeGreaterThan(0);
		expect(container.querySelectorAll('.tt-dependency-lane-frame.is-located')).toHaveLength(1);
		expect(screen.queryByRole('menu')).not.toBeInTheDocument();
		// Nothing is filtered out.
		expect(container.querySelectorAll('.tt-graph-node')).toHaveLength(3);

		await fireEvent.click(screen.getByRole('button', { name: 'Recenter' }));
		await tick();
		expect(scrollTo).toHaveBeenLastCalledWith(expect.objectContaining({ left: 0, top: 0 }));
	});
});
