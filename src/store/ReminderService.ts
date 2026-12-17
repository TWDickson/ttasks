import { get } from 'svelte/store';
import type TTasksPlugin from '../main';
import { localDateString, localTimeString } from '../utils/dateUtils';
import { DEVICE_KEYS } from '../utils/deviceStore';
import { isSnoozed, purgeSnoozed, snoozeTask, type SnoozedState } from './reminderSnooze';
import { NOTICE_DURATION_MS, REMINDER_POLL_INTERVAL_MS, REMINDER_LEAD_DAYS, REMINDER_STALE_DAYS } from '../constants';
import { buildReminderNotice } from './reminderNoticeBuilder';
import { createReminderStorage } from './reminderStorage';
import { evaluateReminders, type ReminderRuleId } from './reminderRules';
import { isClosed } from '../utils/taskClosed';

export class ReminderService {
	private storage;

	constructor(private plugin: TTasksPlugin) {
		this.storage = createReminderStorage(this.plugin.deviceStore);
	}

	private loadSnoozed(): SnoozedState {
		const saved = this.plugin.deviceStore.get<unknown>(DEVICE_KEYS.snoozed);
		return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved as SnoozedState : {};
	}

	private saveSnoozed(state: SnoozedState): void {
		this.plugin.deviceStore.set(DEVICE_KEYS.snoozed, state);
	}

	snooze(path: string, hours: number): void {
		const next = snoozeTask(this.loadSnoozed(), path, hours, new Date());
		this.saveSnoozed(purgeSnoozed(next, new Date()));
	}

	async start(): Promise<void> {
		void this.check();
		this.plugin.registerInterval(
			window.setInterval(() => { void this.check(); }, REMINDER_POLL_INTERVAL_MS)
		);
	}

	// ---------------------------------------------------------------------------
	// Core check loop
	// ---------------------------------------------------------------------------

	private async check(): Promise<void> {
		const r = this.plugin.settings.reminders;
		if (!r.enabled) return;
		const inQuietHours = this.isQuietHours();

		const today = todayString();
		this.storage.clearExpired(today);
		const tasks = get(this.plugin.taskStore.tasks);
		const startStatus = this.plugin.statusPolicy.start;

		let overdueCount  = 0;
		let dueTodayCount = 0;
		let dueNowCount   = 0;
		let leadTimeCount = 0;
		let staleCount    = 0;
		let checkBackCount = 0;

		const snoozed = this.loadSnoozed();
		const now = new Date();
		const nowTime = localTimeString(now);

		for (const task of tasks) {
			if (isClosed(task)) continue;
			if (task.reminder_override === 'mute') continue;
			if (inQuietHours && task.reminder_override !== 'urgent') continue;
			if (isSnoozed(snoozed, task.path, now)) continue;

			const reminders = evaluateReminders(
				task,
				today,
				REMINDER_LEAD_DAYS,
				REMINDER_STALE_DAYS,
				startStatus,
				nowTime,
			);

			for (const reminder of reminders) {
				if (
					((reminder.ruleId === 'due-today' || reminder.ruleId === 'due-time-passed' || reminder.ruleId === 'check-back') && !r.ruleDueToday) ||
					(reminder.ruleId === 'overdue' && !r.ruleOverdue) ||
					(reminder.ruleId === 'lead-time' && !r.ruleLeadTime) ||
					(reminder.ruleId === 'stale' && !r.ruleStaleInProgress)
				) {
					continue;
				}

				if (this.storage.hasFired(reminder.taskPath, reminder.ruleId as ReminderRuleId, today)) continue;
				if (reminder.ruleId === 'due-today') {
					dueTodayCount++;
				} else if (reminder.ruleId === 'due-time-passed') {
					dueNowCount++;
				} else if (reminder.ruleId === 'overdue') {
					overdueCount++;
				} else if (reminder.ruleId === 'lead-time') {
					leadTimeCount++;
				} else if (reminder.ruleId === 'check-back') {
					checkBackCount++;
				} else {
					staleCount++;
				}
				this.storage.markFired(reminder.taskPath, reminder.ruleId as ReminderRuleId, today);
			}
		}

		if (overdueCount > 0 || dueTodayCount > 0 || dueNowCount > 0 || leadTimeCount > 0 || staleCount > 0 || checkBackCount > 0) {
			const parts: string[] = [];
			if (overdueCount  > 0) parts.push(`${overdueCount} overdue`);
			if (dueNowCount   > 0) parts.push(`${dueNowCount} due now`);
			if (dueTodayCount > 0) parts.push(`${dueTodayCount} due today`);
			if (checkBackCount > 0) parts.push(`${checkBackCount} to check back on`);
			if (leadTimeCount > 0) parts.push(`${leadTimeCount} coming up`);
			if (staleCount    > 0) parts.push(`${staleCount} stale`);
			this.showSummaryNotice(parts.join(' · '));
		}
	}

	// ---------------------------------------------------------------------------
	// Notices
	// ---------------------------------------------------------------------------

	private showSummaryNotice(message: string): void {
		buildReminderNotice(message, [
			{ label: 'Open', onClick: () => { void this.plugin.openBoard().then(() => this.plugin.activeViewMode.set('agenda')); } },
			{ label: 'Dismiss', onClick: () => { /* notice hides itself via invokeAction */ } },
		], NOTICE_DURATION_MS);
	}

	// ---------------------------------------------------------------------------
	// Quiet hours
	// ---------------------------------------------------------------------------

	private isQuietHours(): boolean {
		const r = this.plugin.settings.reminders;
		if (!r.quietHoursEnabled) return false;
		const hour = new Date().getHours();
		return isInQuietHoursWindow(r.quietStart, r.quietEnd, hour);
	}

	// ---------------------------------------------------------------------------
	// Persistence — localStorage is per-device and does not sync, which is
	// correct for remindersFired: we want each device to show its own reminders
	// regardless of what other devices have already seen.
	// ---------------------------------------------------------------------------
}

// ---------------------------------------------------------------------------
// Pure helpers (no Obsidian API — easy to unit-test)
// ---------------------------------------------------------------------------

function todayString(): string {
	return localDateString();
}

/** Pure: check if `hour` (0–23) falls within a quiet-hours window.
 *  Supports wrap-around ranges (e.g. 22–8 = overnight silence). */
export function isInQuietHoursWindow(quietStart: number, quietEnd: number, hour: number): boolean {
	if (quietStart <= quietEnd) {
		return hour >= quietStart && hour < quietEnd;
	} else {
		return hour >= quietStart || hour < quietEnd;
	}
}

/** Pure: build the deduplication key for a fired reminder. */
export function buildReminderKey(path: string, rule: string, date: string): string {
	return `${path}|${rule}|${date}`;
}

/** Pure: return a new Set with keys for dates before `today` removed. */
export function pruneOldReminderKeys(keys: Set<string>, today: string): Set<string> {
	const result = new Set<string>();
	for (const key of keys) {
		const date = key.split('|')[2];
		if (date !== undefined && date >= today) result.add(key);
	}
	return result;
}

