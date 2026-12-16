import type { TaskGroup } from '../query/types';
import { buildVisibleItems, flattenWithDepth, getParentPaths } from '../store/taskHierarchy';
import type { Task } from '../types';
import { t } from '../i18n';
import { formatMonthLong } from '../utils/dateUtils';

export interface ListSection {
	key: string;
	label: string;
	tasks: Task[];
}

export interface ListRow {
	task: Task;
	depth: number;
	expandable: boolean;
	expanded: boolean;
}

export type ListHierarchyMode = 'flat' | 'tree';

export function flattenTaskGroups(groups: TaskGroup[]): Task[] {
	return groups.flatMap((group) => group.tasks);
}

export function buildListRows(
	tasks: Task[],
	collapsedPaths: Set<string>,
	hierarchy: ListHierarchyMode = 'tree',
): ListRow[] {
	if (hierarchy === 'flat') {
		return tasks.map((task) => ({
			task,
			depth: 0,
			expandable: false,
			expanded: true,
		}));
	}

	const flattened = flattenWithDepth(tasks);
	const parentPaths = getParentPaths(flattened);
	const visible = buildVisibleItems(flattened, collapsedPaths);

	return visible.map(({ task, depth }) => ({
		task,
		depth,
		expandable: parentPaths.has(task.path),
		expanded: !collapsedPaths.has(task.path),
	}));
}

export function labelForGroup(group: string): string {
	if (group === 'Hold') return 'On Hold';
	return group;
}

/** The Logbook's date buckets; any other key (a Group override) is its own label. */
export function labelForLogbookGroup(group: string): string {
	switch (group) {
		case 'today': return t('logbook.group.today');
		case 'yesterday': return t('logbook.group.yesterday');
		case 'last-7-days': return t('logbook.group.lastSevenDays');
		case 'no-date': return t('logbook.group.noDate');
		default: return /^\d{4}-\d{2}$/.test(group) ? formatMonthLong(group) : labelForGroup(group);
	}
}

export interface ListSectionRows extends ListSection {
	rows: ListRow[];
}

/** The first `limit` rows across all sections; a section with none left is dropped. */
export function limitSectionRows(sections: ListSectionRows[], limit: number): { sections: ListSectionRows[]; hidden: number } {
	let room = limit;
	let hidden = 0;
	const shown: ListSectionRows[] = [];
	for (const section of sections) {
		const rows = section.rows.slice(0, Math.max(0, room));
		room -= rows.length;
		hidden += section.rows.length - rows.length;
		if (rows.length > 0) shown.push({ ...section, rows });
	}
	return { sections: shown, hidden };
}
