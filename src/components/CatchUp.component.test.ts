// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { writable } from 'svelte/store';
import CatchUp from './CatchUp.svelte';
import type { CatchUpHost } from './hosts';
import type { Task } from '../types';
import { buildStatusPolicy } from '../settings/statusPolicy';
import { buildTaskSchedule } from '../store/taskSchedule';
import { DEFAULT_STATUSES } from '../settings/defaults';
import { addDaysLocal, localDateString } from '../utils/dateUtils';

const TODAY = localDateString();
const LATE = addDaysLocal(TODAY, -3);

function buildTask(id: string, overrides: Partial<Task> = {}): Task {
	return {
		id, slug: id, path: `Tasks/${id}.md`, name: `Task ${id}`, type: 'task', status: 'Active', priority: 'None',
		area: null, labels: [], parent_task: null, depends_on: [], blocks: [], due_date: null, due_time: null,
		start_date: null, estimated_days: null, assigned_to: '', blocked_reason: '', source: '', repeat: null,
		notes: '', created: '2026-05-22', completed: null, status_changed: '2026-05-22', is_complete: false, is_inbox: false,
		...overrides,
	};
}

function mountCatchUp(tasks: Task[]) {
	const byPath = new Map(tasks.map((task) => [task.path, task]));
	const store = {
		tasks: writable(tasks),
		getByPath: (path: string) => byPath.get(path),
		update: vi.fn(async () => {}),
		setStatus: vi.fn(async () => {}),
		completeAndRecur: vi.fn(async () => null),
	};
	const host = {
		settings: { reminders: { staleThresholdDays: 7 } },
		statusPolicy: buildStatusPolicy({ statuses: DEFAULT_STATUSES }),
		taskStore: store,
		taskSchedule: (preview?: Task[]) => buildTaskSchedule(preview ?? tasks, { today: TODAY }),
		notify: vi.fn(),
	} as unknown as CatchUpHost;
	const onClose = vi.fn();
	render(CatchUp, { props: { host, onClose } });
	return { store, host, onClose };
}

describe('CatchUp.svelte', () => {
	it('says so when there is nothing to catch up on', () => {
		mountCatchUp([buildTask('fine')]);
		expect(screen.getByText('Nothing to catch up on.')).toBeInTheDocument();
	});

	it('walks the queue, stages choices, and writes nothing until Apply', async () => {
		const { store, host, onClose } = mountCatchUp([
			buildTask('a', { name: 'First slipped', due_date: LATE }),
			buildTask('b', { name: 'Second slipped', due_date: LATE }),
		]);
		expect(screen.getByText('First slipped')).toBeInTheDocument();
		expect(screen.getByText('1 of 2')).toBeInTheDocument();

		await fireEvent.click(screen.getByRole('button', { name: 'Mark done' }));
		expect(screen.getByText('Second slipped', { selector: '.tt-catchup-name' })).toBeInTheDocument();
		await fireEvent.click(screen.getByRole('button', { name: 'Tomorrow' }));
		expect(screen.getByText('All caught up')).toBeInTheDocument();
		expect(store.completeAndRecur).not.toHaveBeenCalled();
		expect(store.update).not.toHaveBeenCalled();

		await fireEvent.click(screen.getByRole('button', { name: 'Apply 2 changes' }));
		await waitFor(() => expect(onClose).toHaveBeenCalled());
		expect(store.completeAndRecur).toHaveBeenCalledTimes(1);
		expect(store.update).toHaveBeenCalledWith('Tasks/b.md', { due_date: addDaysLocal(TODAY, 1) });
		expect(host.notify).toHaveBeenCalledWith('TTasks: caught up 2 tasks');
		expect(onClose).toHaveBeenCalled();
	});

	it('Undo steps back to the previous task', async () => {
		mountCatchUp([
			buildTask('a', { name: 'First slipped', due_date: LATE }),
			buildTask('b', { name: 'Second slipped', due_date: LATE }),
		]);
		await fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
		expect(screen.getByText('2 of 2')).toBeInTheDocument();
		await fireEvent.click(screen.getByRole('button', { name: 'Undo last' }));
		expect(screen.getByText('1 of 2')).toBeInTheDocument();
	});

	it('closing without applying writes nothing', async () => {
		const { store, onClose } = mountCatchUp([buildTask('a', { due_date: LATE })]);
		await fireEvent.click(screen.getByRole('button', { name: 'Hold' }));
		await fireEvent.click(screen.getByRole('button', { name: 'Close without saving' }));
		expect(onClose).toHaveBeenCalled();
		expect(store.setStatus).not.toHaveBeenCalled();
	});

	describe('several at once', () => {
		const project = buildTask('p', { name: 'Relaunch', type: 'project' });
		const slipped = (id: string, name: string, extra: Partial<Task> = {}) =>
			buildTask(id, { name, due_date: LATE, parent_task: 'Tasks/p.md', ...extra });
		const several = () => fireEvent.click(screen.getByRole('button', { name: 'Decide several at once' }));
		const tick = (name: RegExp) => fireEvent.click(screen.getByRole('checkbox', { name }));

		it('gives one decision to every ticked task, and Undo takes the batch back', async () => {
			const { store } = mountCatchUp([project, slipped('a', 'Alpha'), slipped('b', 'Beta'), buildTask('c', { name: 'Gamma', due_date: LATE })]);
			await several();
			expect(screen.getByRole('button', { name: 'Mark done' })).toBeDisabled();

			await tick(/Relaunch/);
			expect(screen.getByRole('checkbox', { name: /Alpha/ })).toBeChecked();
			expect(screen.getByRole('checkbox', { name: /Gamma/ })).not.toBeChecked();
			await fireEvent.click(screen.getByRole('button', { name: 'Mark done' }));
			expect(screen.getByText('1 of 3 left')).toBeInTheDocument();
			expect(screen.getByText('2 tasks: Alpha, Beta')).toBeInTheDocument();

			await fireEvent.click(screen.getByRole('button', { name: 'Undo last' }));
			expect(screen.getByText('3 of 3 left')).toBeInTheDocument();

			await tick(/Relaunch/);
			await fireEvent.click(screen.getByRole('button', { name: 'Mark done' }));
			await fireEvent.click(screen.getByRole('button', { name: 'Apply 2 changes' }));
			await waitFor(() => expect(store.completeAndRecur).toHaveBeenCalledTimes(2));
		});

		it('keeps a ticked task in the list when the decision changes nothing for it', async () => {
			mountCatchUp([slipped('a', 'Alpha'), slipped('b', 'Beta', { status: 'Hold' })]);
			await several();
			await tick(/Alpha/);
			await tick(/Beta/);
			await fireEvent.click(screen.getByRole('button', { name: 'Hold' }));
			expect(screen.getByRole('checkbox', { name: /Beta/ })).toBeInTheDocument();
			expect(screen.queryByRole('checkbox', { name: /Alpha/ })).toBeNull();
			expect(screen.getByText(/1 stayed in the list/)).toBeInTheDocument();
		});

		it('warns when a shared date cannot hold along the chain', async () => {
			mountCatchUp([project, slipped('a', 'Alpha'), slipped('b', 'Beta', { depends_on: ['Tasks/a.md'] })]);
			await several();
			await tick(/Relaunch/);
			await fireEvent.click(screen.getByRole('button', { name: 'In 2 weeks' }));
			expect(screen.getByRole('status')).toHaveTextContent('At risk with these choices: “Beta”.');
			await fireEvent.click(screen.getByRole('button', { name: 'Undo last' }));
			expect(screen.queryByRole('status')).toBeNull();
		});

		it('goes back to one at a time where the walk left off', async () => {
			mountCatchUp([slipped('a', 'Alpha'), slipped('b', 'Beta')]);
			await several();
			await tick(/Alpha/);
			await fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
			await fireEvent.click(screen.getByRole('button', { name: 'One at a time' }));
			expect(screen.getByText('Beta', { selector: '.tt-catchup-name' })).toBeInTheDocument();
			expect(screen.getByText('2 of 2')).toBeInTheDocument();
		});
	});
});
