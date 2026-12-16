import { describe, expect, it } from 'vitest';
import type { Task } from '../types';
import { isArchivedTask, withArchived, type ArchivedTask } from './archivedTask';

const live = (id: string) => ({ id, path: `Tasks/${id}.md` }) as Task;
const archived = (id: string) => ({ id, path: `Archive/${id}.md`, archived: true }) as ArchivedTask;

describe('withArchived', () => {
	it('adds archived tasks after the live ones', () => {
		const all = withArchived([live('a')], [archived('b')]);
		expect(all.map((task) => [task.id, isArchivedTask(task)])).toEqual([['a', false], ['b', true]]);
	});

	it('drops an archived copy of a task that has just been restored', () => {
		expect(withArchived([live('a')], [archived('a')]).map((task) => task.path)).toEqual(['Tasks/a.md']);
	});

	it('keeps the same array when there is nothing archived', () => {
		const tasks = [live('a')];
		expect(withArchived(tasks, [])).toBe(tasks);
	});
});
