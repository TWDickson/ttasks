import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, normalizeSettingsFromSources } from './defaults';
import { applyRenames } from './applyRenames';
import type { CustomTaskViewDefinition, TTasksSettings } from './types';

const view = (filter: CustomTaskViewDefinition['query']['filter']): CustomTaskViewDefinition => ({
	id: 'mine', name: 'Mine', icon: null, renderer: 'list',
	query: { filter, sort: [], group: { kind: 'none' } },
	presentation: { hierarchy: 'flat', graphMode: 'dependency' },
});

const settings = (patch: Partial<TTasksSettings> = {}): TTasksSettings => ({
	...normalizeSettingsFromSources([DEFAULT_SETTINGS]),
	...patch,
});

describe('applyRenames', () => {
	it('follows a status through views, quick actions, columns, capture defaults and sharing', () => {
		const s = settings({
			customViews: [view({ logic: 'and', conditions: [
				{ field: 'status', operator: 'is', value: 'Hold' },
				{ field: 'area', operator: 'is', value: 'Hold' },
				{ logic: 'or', conditions: [{ field: 'status', operator: 'contains_any', value: ['Blocked', 'Hold'] }] },
			] })],
			kanbanCollapsedColumns: ['Hold', 'Completed'],
		});
		s.shareSync.statuses = ['Hold'];
		s.captureSourceDefaultDefaults.status = 'Hold';
		applyRenames(s, 'status', { Hold: 'Paused' });

		expect(s.quickActions.holdStatus).toBe('Paused');
		expect(s.quickActions.blockStatus).toBe('Blocked');
		expect(s.kanbanCollapsedColumns).toEqual(['Paused', 'Completed']);
		expect(s.shareSync.statuses).toEqual(['Paused']);
		expect(s.captureSourceDefaultDefaults.status).toBe('Paused');
		expect(s.customViews[0].query.filter.conditions).toEqual([
			{ field: 'status', operator: 'is', value: 'Paused' },
			{ field: 'area', operator: 'is', value: 'Hold' },
			{ logic: 'or', conditions: [{ field: 'status', operator: 'contains_any', value: ['Blocked', 'Paused'] }] },
		]);
	});

	it('swaps two names', () => {
		const s = settings();
		applyRenames(s, 'status', { Hold: 'Blocked', Blocked: 'Hold' });
		expect(s.quickActions).toMatchObject({ holdStatus: 'Blocked', blockStatus: 'Hold' });
	});

	it('keeps an area\'s working calendar, and a label\'s filters', () => {
		const s = settings({
			areaWorkweek: { Work: true },
			customViews: [view({ logic: 'and', conditions: [{ field: 'labels', operator: 'contains', value: 'bug' }] })],
		});
		s.captureSourceDefaultDefaults.labels = ['bug'];
		applyRenames(s, 'area', { Work: 'Job' });
		applyRenames(s, 'label', { bug: 'defect' });
		expect(s.areaWorkweek).toEqual({ Job: true });
		expect(s.captureSourceDefaultDefaults.labels).toEqual(['defect']);
		expect(s.customViews[0].query.filter.conditions[0]).toMatchObject({ value: 'defect' });
	});

	it('leaves the shipped defaults alone', () => {
		applyRenames(settings(), 'status', { Hold: 'Paused' });
		expect(DEFAULT_SETTINGS.quickActions.holdStatus).toBe('Hold');
	});
});
