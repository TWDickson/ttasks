// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import TaskDetailNotes from './TaskDetailNotes.svelte';
import type { Task } from '../types';

function buildTask(overrides: Partial<Task> = {}): Task {
	return {
		id: 'abc123',
		slug: 'test-task',
		path: 'Planner/Tasks/abc123-test-task.md',
		name: 'Test Task',
		type: 'task',
		status: 'Active',
		priority: 'None',
		area: null,
		labels: [],
		parent_task: null,
		depends_on: [],
		blocks: [],
		blocked_reason: '',
		assigned_to: '',
		source: '',
		start_date: null,
		due_date: null,
		due_time: null,
		estimated_days: null,
		workweek_only: false,
		holiday_dates: [],
		created: '2026-05-22',
		completed: null,
		status_changed: '2026-05-22',
		repeat: null,
		notes: 'Some **notes**',
		is_complete: false,
		is_inbox: true,
		...overrides,
	};
}

function renderNotes(task = buildTask()) {
	const renderMarkdown = vi.fn(async (markdown: string, el: HTMLElement) => {
		el.textContent = `rendered:${markdown}`;
	});
	const onSaveNotes = vi.fn(async (_path: string, notes: string) => notes);
	const onAddUpdate = vi.fn(async (_path: string, text: string): Promise<string | null> => `${task.notes}\n\n## Updates\n\n### 2026-12-18T14:30\n${text}`);
	const { component } = render(TaskDetailNotes, { props: { task, renderMarkdown, onSaveNotes, onAddUpdate, today: '2026-12-18' } });
	return { renderMarkdown, onSaveNotes, onAddUpdate, component };
}

afterEach(() => { vi.useRealTimers(); });

describe('TaskDetailNotes.svelte', () => {
	it('renders the preview through renderMarkdown with the task as source path', async () => {
		const { renderMarkdown } = renderNotes();

		await waitFor(() => expect(screen.getByText('rendered:Some **notes**')).toBeTruthy());
		expect(renderMarkdown).toHaveBeenCalledWith('Some **notes**', expect.any(HTMLElement), 'Planner/Tasks/abc123-test-task.md', expect.anything());
	});

	it('saves edits through onSaveNotes after the debounce', async () => {
		vi.useFakeTimers();
		const { onSaveNotes } = renderNotes();

		await fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
		const textarea = screen.getByPlaceholderText('Add notes…');
		await fireEvent.input(textarea, { target: { value: 'Rewritten' } });
		expect(onSaveNotes).not.toHaveBeenCalled();

		await vi.advanceTimersByTimeAsync(600);
		expect(onSaveNotes).toHaveBeenCalledWith('Planner/Tasks/abc123-test-task.md', 'Rewritten');
	});

	it('lists updates apart from the description, newest first, a few at a time', async () => {
		renderNotes(buildTask({ notes: 'Desc\n\n## 2026-12-01\na\n\n## 2026-12-02\nb\n\n## 2026-12-03\nc\n\n## 2026-12-04\nd' }));
		await waitFor(() => expect(screen.getByText('rendered:Desc')).toBeTruthy());
		expect([...document.querySelectorAll('.tt-update-time')].map((el) => el.textContent)).toEqual(['Dec 4', 'Dec 3', 'Dec 2']);
		await fireEvent.click(screen.getByRole('button', { name: 'Show all 4' }));
		expect(document.querySelectorAll('.tt-update')).toHaveLength(4);
	});

	it('saves pending edits before adding an update, then shows it', async () => {
		const { onSaveNotes, onAddUpdate } = renderNotes();
		await fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
		await fireEvent.input(screen.getByPlaceholderText('Add notes…'), { target: { value: 'Rewritten' } });
		await fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
		const draft = screen.getByPlaceholderText('What happened?') as HTMLTextAreaElement;
		await fireEvent.input(draft, { target: { value: 'Called.' } });
		await fireEvent.keyDown(draft, { key: 'Enter', ctrlKey: true });
		await waitFor(() => expect(screen.getByText('rendered:Called.')).toBeTruthy());
		expect(onSaveNotes.mock.invocationCallOrder[0]).toBeLessThan(onAddUpdate.mock.invocationCallOrder[0]);
		expect(onSaveNotes).toHaveBeenCalledWith(expect.any(String), 'Rewritten');
		expect(draft.value).toBe('');
	});

	it('keeps the typed text when the update was not written', async () => {
		const { onAddUpdate } = renderNotes();
		onAddUpdate.mockResolvedValueOnce(null);
		const draft = screen.getByPlaceholderText('What happened?') as HTMLTextAreaElement;
		await fireEvent.input(draft, { target: { value: 'Called.' } });
		await fireEvent.click(screen.getByRole('button', { name: 'Add update' }));
		await waitFor(() => expect(onAddUpdate).toHaveBeenCalled());
		expect(draft.value).toBe('Called.');
	});

	it('follows a note changed elsewhere, but not over typing', async () => {
		const { component } = renderNotes();
		component.$set({ task: buildTask({ notes: 'From the CLI' }) });
		await waitFor(() => expect(screen.getByText('rendered:From the CLI')).toBeTruthy());
		await fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
		const textarea = screen.getByPlaceholderText('Add notes…') as HTMLTextAreaElement;
		await fireEvent.input(textarea, { target: { value: 'Typing' } });
		component.$set({ task: buildTask({ notes: 'Again' }) });
		await waitFor(() => expect(textarea.value).toBe('Typing'));
	});
});
