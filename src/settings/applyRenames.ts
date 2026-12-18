/**
 * Renaming a status, area or label in settings: everything *in settings* that
 * names the old value follows it. Notes are migrated separately
 * (`TaskMigrations.migrateFieldValues`).
 *
 * Settings hold these names in many places: saved view filters, quick actions,
 * the collapsed kanban columns, capture defaults, the last Share/Sync filter. One
 * left behind fails quietly (a view that matches nothing, a capture default that
 * isn't a status any more), so a new setting that stores one belongs here too.
 *
 * Pure: mutates the settings it is given, no Obsidian dependency.
 */
import type { FilterCondition, FilterGroup } from '../query/types';
import type { TTasksSettings } from './types';

export type RenamableField = 'status' | 'area' | 'label';

const FILTER_FIELD = { status: 'status', area: 'area', label: 'labels' } as const;

/** Old value → new value. Looked up once per value, so two names can be swapped. */
export function applyRenames(settings: TTasksSettings, field: RenamableField, renames: Readonly<Record<string, string>>): void {
	if (!Object.keys(renames).length) return;
	const one = <T extends string | null>(value: T): T =>
		(value !== null && Object.prototype.hasOwnProperty.call(renames, value) ? renames[value] : value) as T;
	const many = (values: string[]): string[] => [...new Set(values.map(one))];

	const inFilter = (group: FilterGroup): FilterGroup => ({
		...group,
		conditions: group.conditions.map((entry): FilterCondition | FilterGroup => {
			if ('conditions' in entry) return inFilter(entry);
			if (entry.field !== FILTER_FIELD[field]) return entry;
			if (typeof entry.value === 'string') return { ...entry, value: one(entry.value) };
			return Array.isArray(entry.value) ? { ...entry, value: many(entry.value) } : entry;
		}),
	});
	settings.customViews = settings.customViews.map((view) => ({
		...view,
		query: {
			...view.query,
			filter: inFilter(view.query.filter),
			...(field === 'status' && view.query.activeStatusBucket ? { activeStatusBucket: one(view.query.activeStatusBucket) } : {}),
		},
	}));

	const defaults = [settings.captureSourceDefaultDefaults, ...settings.captureSources.map((source) => source.defaults)];
	if (field === 'status') {
		settings.completionStatus = one(settings.completionStatus);
		settings.futureStatus = one(settings.futureStatus);
		settings.cancelledStatus = one(settings.cancelledStatus);
		settings.quickActions.startStatus = one(settings.quickActions.startStatus);
		settings.quickActions.blockStatus = one(settings.quickActions.blockStatus);
		settings.quickActions.holdStatus = one(settings.quickActions.holdStatus);
		settings.kanbanCollapsedColumns = many(settings.kanbanCollapsedColumns);
		settings.shareSync.statuses = many(settings.shareSync.statuses);
		for (const entry of defaults) entry.status = one(entry.status);
	} else if (field === 'area') {
		settings.areaWorkweek = Object.fromEntries(Object.entries(settings.areaWorkweek).map(([area, on]) => [one(area), on]));
		settings.shareSync.areas = many(settings.shareSync.areas);
		for (const entry of defaults) entry.area = one(entry.area);
	} else {
		settings.shareSync.labels = many(settings.shareSync.labels);
		for (const entry of defaults) entry.labels = many(entry.labels);
	}
}
