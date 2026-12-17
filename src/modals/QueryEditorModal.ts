import { App, Modal, Notice, Setting, setIcon } from 'obsidian';
import type { FilterCondition, FilterField, FilterGroup, FilterOperator, QuerySpec, SortEntry, SortField } from '../query/types';
import type { TaskViewRenderer } from '../settings';
import { coerceQueryForRenderer, isGroupCompatibleWithRenderer } from '../views/viewRegistry';
import {
	FILTER_FIELDS,
	GROUP_FIELDS,
	SORT_FIELDS,
	emptyFilterCondition,
	emptyFilterGroup,
	isKnownGroupField,
	operatorsForField,
	parseQuerySpecFromJson,
	selectOptionsForField,
	valueInputKind,
} from '../query/queryEditor';
import { t } from '../i18n';

const MAX_FILTER_NESTING = 3;

// ── Human-readable field labels ───────────────────────────────────────────────

const FILTER_FIELD_LABELS: Record<FilterField, string> = {
	area: 'Area', status: 'Status', priority: 'Priority', labels: 'Labels', type: 'Type',
	due_date: 'Due date', due_time: 'Due time', start_date: 'Start date', created: 'Created',
	is_complete: 'Is complete', is_closed: t('query.field.isClosed'), is_inbox: 'Is inbox',
	parent_task: 'Parent task', depends_on: 'Depends on', blocks: 'Blocks',
	assigned_to: 'Assigned to',
};

const SORT_FIELD_LABELS: Record<SortField, string> = {
	name: 'Name', due_date: 'Due date', due_time: 'Due time', start_date: 'Start date',
	created: 'Created', completed: 'Completed date', priority: 'Priority', status: 'Status', area: 'Area', type: 'Type',
};

const OPERATOR_LABELS: Record<FilterOperator, string> = {
	is: 'is', is_not: 'is not',
	contains: 'contains', not_contains: 'does not contain',
	contains_any: 'contains any of', contains_all: 'contains all of',
	before: 'before', after: 'after',
	on_or_after: 'on or after', on_or_before: 'on or before',
	within_days: 'within days',
	is_null: 'is empty', is_not_null: 'is not empty',
};

const GROUP_FIELD_LABELS: Record<string, string> = {
	status: 'Status', area: 'Area', priority: 'Priority', type: 'Type',
	due_date: 'Due date', parent_task: 'Parent task',
};

// ── QueryEditorModal ──────────────────────────────────────────────────────────

export class QueryEditorModal extends Modal {
	private query: QuerySpec;
	private renderer: TaskViewRenderer;
	private viewName: string;
	private readonly settings: { statuses?: string[]; areas?: string[]; labelValues?: string[] };
	private readonly onSave: (query: QuerySpec, renderer: TaskViewRenderer, viewName: string) => void | Promise<void>;
	private readonly onDelete: (() => void | Promise<void>) | undefined;

	/** Tracks which tab is active. */
	private activeTab: 'builder' | 'json' = 'builder';
	/** Raw JSON draft (only used while on JSON tab). */
	private jsonDraft = '';
	/** Waiting for delete confirmation. */
	private confirmingDelete = false;

	constructor(
		app: App,
		viewName: string,
		query: QuerySpec,
		renderer: TaskViewRenderer,
		settings: { statuses?: string[]; areas?: string[]; labelValues?: string[] },
		onSave: (query: QuerySpec, renderer: TaskViewRenderer, viewName: string) => void | Promise<void>,
		onDelete?: () => void | Promise<void>,
	) {
		super(app);
		this.viewName = viewName;
		this.query = coerceQueryForRenderer(renderer, JSON.parse(JSON.stringify(query)) as QuerySpec);
		this.renderer = renderer;
		this.settings = settings;
		this.onSave = onSave;
		this.onDelete = onDelete;
	}

	onOpen() {
		this.modalEl.addClass('tt-query-editor-modal');
		this.render();
	}

	onClose() {
		this.contentEl.empty();
	}

	// ── Top-level render ────────────────────────────────────────────────────

	private render() {
		const { contentEl } = this;
		contentEl.empty();

		this.titleEl.setText(`Edit Smart List: ${this.viewName}`);

		// Tab bar
		const tabBar = contentEl.createDiv({ cls: 'tt-qe-tabs' });
		const builderBtn = tabBar.createEl('button', { text: 'Builder', cls: 'tt-qe-tab' });
		const jsonBtn = tabBar.createEl('button', { text: 'JSON', cls: 'tt-qe-tab' });
		if (this.activeTab === 'builder') builderBtn.addClass('is-active');
		else jsonBtn.addClass('is-active');

		builderBtn.addEventListener('click', () => {
			this.activeTab = 'builder';
			this.render();
		});
		jsonBtn.addEventListener('click', () => {
			this.jsonDraft = JSON.stringify(this.query, null, 2);
			this.activeTab = 'json';
			this.render();
		});

		// Tab content
		const body = contentEl.createDiv({ cls: 'tt-qe-body' });
		if (this.activeTab === 'builder') {
			this.renderBuilder(body);
		} else {
			this.renderJsonTab(body);
		}

		// Footer
		const footer = contentEl.createDiv({ cls: 'tt-qe-footer' });

		if (this.onDelete) {
			if (this.confirmingDelete) {
				footer.createSpan({ text: 'Delete this Smart List?', cls: 'tt-qe-delete-confirm-label' });
				const confirmBtn = footer.createEl('button', { text: 'Yes, delete', cls: 'mod-warning tt-qe-delete-confirm' });
				confirmBtn.addEventListener('click', async () => {
					await this.onDelete!();
					this.close();
				});
				const abortBtn = footer.createEl('button', { text: 'Cancel', cls: 'tt-qe-cancel' });
				abortBtn.addEventListener('click', () => {
					this.confirmingDelete = false;
					this.render();
				});
			} else {
				const deleteBtn = footer.createEl('button', { text: 'Delete', cls: 'tt-qe-delete' });
				deleteBtn.addEventListener('click', () => {
					this.confirmingDelete = true;
					this.render();
				});
				const spacer = footer.createDiv({ cls: 'tt-qe-footer-spacer' });
				void spacer;
				const cancelBtn = footer.createEl('button', { text: 'Cancel', cls: 'tt-qe-cancel' });
				cancelBtn.addEventListener('click', () => this.close());
				const saveBtn = footer.createEl('button', { text: 'Save', cls: 'mod-cta tt-qe-save' });
				saveBtn.addEventListener('click', () => this.save());
			}
		} else {
			const cancelBtn = footer.createEl('button', { text: 'Cancel', cls: 'tt-qe-cancel' });
			cancelBtn.addEventListener('click', () => this.close());
			const saveBtn = footer.createEl('button', { text: 'Save', cls: 'mod-cta tt-qe-save' });
			saveBtn.addEventListener('click', () => this.save());
		}
	}

	// ── Builder tab ─────────────────────────────────────────────────────────

	private renderBuilder(container: HTMLElement) {
		this.renderViewTypeSection(container);
		this.renderFilterSection(container);
		this.renderGroupSection(container);
		this.renderSortSection(container);
		this.renderLimitSection(container);
	}

	private applyRenderer(renderer: TaskViewRenderer, shouldRender = false) {
		this.renderer = renderer;
		this.query = coerceQueryForRenderer(this.renderer, this.query);
		if (shouldRender) this.render();
	}

	private renderViewTypeSection(container: HTMLElement) {
		const section = container.createDiv({ cls: 'tt-qe-section' });
		section.createEl('h3', { text: 'View type' });

		new Setting(section)
			.setName('Smart List name')
			.setDesc('Rename this Smart List.')
			.addText((text) => {
				text.setValue(this.viewName);
				text.onChange((value) => {
					const next = value.trim();
					if (next) this.viewName = next;
				});
			});

		new Setting(section)
			.setName('Renderer')
			.setDesc('Choose how this Smart List is displayed in the board.')
			.addDropdown((dropdown) => {
				dropdown.addOption('list', 'List');
				dropdown.addOption('kanban', 'Kanban');
				dropdown.addOption('agenda', 'Agenda');
				dropdown.addOption('graph', 'Graph');
				dropdown.setValue(this.renderer);
				dropdown.onChange((value) => {
					this.applyRenderer(value as TaskViewRenderer, true);
				});
			});
	}

	// ── Filter section ──────────────────────────────────────────────────────

	private renderFilterSection(container: HTMLElement) {
		const section = container.createDiv({ cls: 'tt-qe-section' });
		section.createEl('h3', { text: 'Filters' });

		this.renderFilterGroup(section, this.query.filter, (updated) => {
			this.query = { ...this.query, filter: updated };
		}, 1);
	}

	private renderFilterGroup(
		container: HTMLElement,
		group: FilterGroup,
		onChange: (updated: FilterGroup) => void,
		depth: number,
	) {
		const groupEl = container.createDiv({ cls: 'tt-qe-filter-group' });

		// Logic row
		const logicRow = groupEl.createDiv({ cls: 'tt-qe-logic-row' });
		logicRow.createSpan({ text: 'Match ', cls: 'tt-qe-label' });
		const logicSel = logicRow.createEl('select', { cls: 'dropdown' });
		(['and', 'or'] as const).forEach((opt) => {
			const o = logicSel.createEl('option', { text: opt === 'and' ? 'ALL conditions (AND)' : 'ANY condition (OR)', value: opt });
			if (group.logic === opt) o.selected = true;
		});
		logicSel.addEventListener('change', () => {
			onChange({ ...group, logic: logicSel.value as 'and' | 'or' });
			this.query.filter = group.logic === this.query.filter.logic ? { ...this.query.filter, logic: logicSel.value as 'and' | 'or' } : this.query.filter;
			this.renderConditionsOnly(conditionsContainer, group, onChange, depth);
		});

		const conditionsContainer = groupEl.createDiv({ cls: 'tt-qe-conditions' });
		this.renderConditionsOnly(conditionsContainer, group, onChange, depth);

		// Add condition button
		const addRow = groupEl.createDiv({ cls: 'tt-qe-add-row' });
		const addCondBtn = addRow.createEl('button', { text: '+ Add condition', cls: 'tt-qe-add-btn' });
		addCondBtn.addEventListener('click', () => {
			const updated: FilterGroup = {
				...group,
				conditions: [...group.conditions, emptyFilterCondition()],
			};
			onChange(updated);
			// Re-sync local reference and re-render conditions
			group.conditions = updated.conditions;
			conditionsContainer.empty();
			this.renderConditionsOnly(conditionsContainer, group, onChange, depth);
		});

		// Add group button (cap at MAX_FILTER_NESTING)
		if (depth < MAX_FILTER_NESTING) {
			const addGroupBtn = addRow.createEl('button', { text: '+ Add group', cls: 'tt-qe-add-btn' });
			addGroupBtn.addEventListener('click', () => {
				const updated: FilterGroup = {
					...group,
					conditions: [...group.conditions, emptyFilterGroup()],
				};
				onChange(updated);
				group.conditions = updated.conditions;
				conditionsContainer.empty();
				this.renderConditionsOnly(conditionsContainer, group, onChange, depth);
			});
		}
	}

	private renderConditionsOnly(
		container: HTMLElement,
		group: FilterGroup,
		onChange: (updated: FilterGroup) => void,
		depth: number,
	) {
		container.empty();
		group.conditions.forEach((item, index) => {
			if ('logic' in item) {
				const subGroup = item as FilterGroup;
				const subGroupWrap = container.createDiv({ cls: 'tt-qe-subgroup-wrap' });
				const subGroupActions = subGroupWrap.createDiv({ cls: 'tt-qe-subgroup-actions' });
				const removeGroupBtn = subGroupActions.createEl('button', {
					cls: 'tt-qe-del clickable-icon',
					attr: { 'aria-label': 'Remove condition group' },
				});
				setIcon(removeGroupBtn, 'x');
				removeGroupBtn.addEventListener('click', () => {
					const newConditions = group.conditions.filter((_, i) => i !== index);
					const updatedGroup = { ...group, conditions: newConditions };
					group.conditions = updatedGroup.conditions;
					onChange(updatedGroup);
					this.renderConditionsOnly(container, group, onChange, depth);
				});

				this.renderFilterGroup(subGroupWrap, subGroup, (updated) => {
					const newConditions = [...group.conditions];
					newConditions[index] = updated;
					const updatedGroup = { ...group, conditions: newConditions };
					group.conditions = updatedGroup.conditions;
					onChange(updatedGroup);
				}, depth + 1);
			} else {
				// Condition row
				this.renderConditionRow(container, item as FilterCondition, index, group, onChange);
			}
		});
	}

	private renderConditionRow(
		container: HTMLElement,
		condition: FilterCondition,
		index: number,
		group: FilterGroup,
		onChange: (updated: FilterGroup) => void,
	) {
		const row = container.createDiv({ cls: 'tt-qe-condition-row' });

		// Field selector
		const fieldSel = row.createEl('select', { cls: 'dropdown tt-qe-field' });
		for (const f of FILTER_FIELDS) {
			const o = fieldSel.createEl('option', { text: FILTER_FIELD_LABELS[f] ?? f, value: f });
			if (f === condition.field) o.selected = true;
		}

		// Operator selector
		const opSel = row.createEl('select', { cls: 'dropdown tt-qe-op' });
		const rebuildOpSel = (field: FilterField, currentOp: FilterOperator) => {
			opSel.empty();
			for (const op of operatorsForField(field)) {
				const o = opSel.createEl('option', { text: OPERATOR_LABELS[op] ?? op, value: op });
				if (op === currentOp) o.selected = true;
			}
		};
		rebuildOpSel(condition.field, condition.operator);

		// Value input area
		const valueArea = row.createDiv({ cls: 'tt-qe-value' });
		const rebuildValueInput = (field: FilterField, op: FilterOperator, current: unknown) => {
			valueArea.empty();
			const kind = valueInputKind(field, op);
			if (kind === 'none') return;

			const appendLabelsHint = () => {
				if (field !== 'labels') return;
				const hint = valueArea.createDiv({ cls: 'tt-qe-field-hint' });
				if (op === 'contains' || op === 'not_contains') {
					hint.setText('Label filter: pick one label from the dropdown.');
					return;
				}
				if (op === 'contains_any') {
					hint.setText('Label filter: check any labels that should match.');
					return;
				}
				if (op === 'contains_all') {
					hint.setText('Label filter: check labels that must all be present.');
				}
			};

			if (kind === 'select') {
				const opts = selectOptionsForField(field, this.settings);
				if (opts.length > 0) {
					const sel = valueArea.createEl('select', { cls: 'dropdown' });
					for (const opt of opts) {
						const o = sel.createEl('option', { text: opt, value: opt });
						if (opt === String(current ?? '')) o.selected = true;
					}
					sel.addEventListener('change', () => updateCondition(field, op, sel.value));
					appendLabelsHint();
					return;
				}
			}

			if (kind === 'checklist') {
				const opts = selectOptionsForField(field, this.settings);
				const selected = new Set(Array.isArray(current) ? current.filter((v): v is string => typeof v === 'string') : []);
				const list = valueArea.createDiv({ cls: 'tt-qe-checklist' });
				for (const opt of opts) {
					const item = list.createEl('label', { cls: 'tt-qe-checklist-item' });
					const checkbox = item.createEl('input', { type: 'checkbox' });
					checkbox.checked = selected.has(opt);
					checkbox.addEventListener('change', () => {
						if (checkbox.checked) selected.add(opt);
						else selected.delete(opt);
						updateCondition(field, op, [...selected]);
					});
					item.createSpan({ text: opt });
				}
				appendLabelsHint();
				return;
			}

			const input = valueArea.createEl('input', {
				type: kind === 'number' ? 'number' : kind === 'date' ? 'date' : 'text',
				cls: 'tt-qe-input',
				value: current !== undefined && current !== null ? String(current) : '',
			});
			if (kind === 'date') {
				input.placeholder = 'YYYY-MM-DD or today, +7d …';
			} else if (kind === 'number') {
				input.placeholder = 'Days';
			}
			input.addEventListener('input', () => {
				const v = kind === 'number' ? Number(input.value) : input.value;
				updateCondition(field, op, v);
			});

			appendLabelsHint();
		};

		const updateCondition = (field: FilterField, op: FilterOperator, value: unknown) => {
			const newCond: FilterCondition = { field, operator: op, value: value as FilterCondition['value'] };
			const newConditions = [...group.conditions];
			newConditions[index] = newCond;
			const updatedGroup = { ...group, conditions: newConditions };
			group.conditions = updatedGroup.conditions;
			onChange(updatedGroup);
		};

		rebuildValueInput(condition.field, condition.operator, condition.value);

		// Wire field → operator rebuild
		fieldSel.addEventListener('change', () => {
			const field = fieldSel.value as FilterField;
			const newOps = operatorsForField(field);
			const newOp = newOps[0];
			rebuildOpSel(field, newOp);
			rebuildValueInput(field, newOp, '');
			updateCondition(field, newOp, '');
		});

		// Wire op → value rebuild
		opSel.addEventListener('change', () => {
			const field = fieldSel.value as FilterField;
			const op = opSel.value as FilterOperator;
			rebuildValueInput(field, op, condition.value);
			updateCondition(field, op, condition.value);
		});

		// Delete button
		const delBtn = row.createEl('button', { cls: 'tt-qe-del clickable-icon', attr: { 'aria-label': 'Remove condition' } });
		setIcon(delBtn, 'x');
		delBtn.addEventListener('click', () => {
			const newConditions = group.conditions.filter((_, i) => i !== index);
			const updatedGroup = { ...group, conditions: newConditions };
			group.conditions = updatedGroup.conditions;
			onChange(updatedGroup);
			row.remove();
		});
	}

	// ── Sort section ────────────────────────────────────────────────────────

	private renderSortSection(container: HTMLElement) {
		const section = container.createDiv({ cls: 'tt-qe-section' });
		section.createEl('h3', { text: 'Sort' });

		new Setting(section)
			.setName('Sort behavior')
			.setDesc('Choose whether sort runs globally before grouping, or within each group after grouping.')
			.addDropdown((dropdown) => {
				dropdown.addOption('within_groups', 'Within groups');
				dropdown.addOption('global', 'Global before grouping');
				dropdown.setValue(this.query.sortScope ?? (this.query.group.kind === 'none' ? 'global' : 'within_groups'));
				dropdown.onChange((value) => {
					this.query = { ...this.query, sortScope: value as 'global' | 'within_groups' };
				});
			});

		const list = section.createDiv({ cls: 'tt-qe-sort-list' });
		const renderList = () => {
			list.empty();
			this.query.sort.forEach((entry, index) => {
				const row = list.createDiv({ cls: 'tt-qe-sort-row' });

				const fieldSel = row.createEl('select', { cls: 'dropdown' });
				for (const f of SORT_FIELDS) {
					const o = fieldSel.createEl('option', { text: SORT_FIELD_LABELS[f] ?? f, value: f });
					if (f === entry.field) o.selected = true;
				}
				fieldSel.addEventListener('change', () => {
					this.query.sort[index] = { ...this.query.sort[index], field: fieldSel.value as SortField };
				});

				const dirSel = row.createEl('select', { cls: 'dropdown' });
				['asc', 'desc'].forEach((dir) => {
					const o = dirSel.createEl('option', { text: dir === 'asc' ? 'Ascending' : 'Descending', value: dir });
					if (dir === entry.direction) o.selected = true;
				});
				dirSel.addEventListener('change', () => {
					this.query.sort[index] = { ...this.query.sort[index], direction: dirSel.value as SortEntry['direction'] };
				});

				const delBtn = row.createEl('button', { cls: 'tt-qe-del clickable-icon', attr: { 'aria-label': 'Remove sort' } });
				setIcon(delBtn, 'x');
				delBtn.addEventListener('click', () => {
					this.query = { ...this.query, sort: this.query.sort.filter((_, i) => i !== index) };
					renderList();
				});
			});
		};
		renderList();

		const addBtn = section.createEl('button', { text: '+ Add sort', cls: 'tt-qe-add-btn' });
		addBtn.addEventListener('click', () => {
			this.query = { ...this.query, sort: [...this.query.sort, { field: 'due_date', direction: 'asc' }] };
			renderList();
		});
	}

	// ── Group section ───────────────────────────────────────────────────────

	private renderGroupSection(container: HTMLElement) {
		const section = container.createDiv({ cls: 'tt-qe-section' });
		section.createEl('h3', { text: 'Group by' });
		section.createEl('p', {
			cls: 'setting-item-description',
			text: this.renderer === 'agenda'
				? 'Agenda requires date-bucket grouping.'
				: this.renderer === 'kanban'
					? 'Kanban requires grouping by status.'
					: 'Choose how results are grouped.',
		});

		const renderGroupControls = () => {
			groupBody.empty();

			const typeSel = groupBody.createEl('select', { cls: 'dropdown' });
			const opts: Array<{ value: string; label: string }> = this.renderer === 'agenda'
				? [{ value: 'date_buckets:agenda', label: 'Agenda date buckets' }]
				: this.renderer === 'kanban'
					? [{ value: 'field:status', label: 'Status' }]
					: [
						{ value: 'none', label: 'None (no grouping)' },
						...GROUP_FIELDS.map((f) => ({ value: `field:${f}`, label: GROUP_FIELD_LABELS[f] ?? f })),
						{ value: 'date_buckets:agenda', label: 'Agenda date buckets' },
					];
			let currentValue = 'none';
			if (this.query.group.kind === 'field') currentValue = `field:${this.query.group.field}`;
			else if (this.query.group.kind === 'date_buckets') currentValue = 'date_buckets:agenda';
			if (!isGroupCompatibleWithRenderer(this.renderer, this.query.group) && opts.length > 0) {
				currentValue = opts[0].value;
			}

			for (const opt of opts) {
				const o = typeSel.createEl('option', { text: opt.label, value: opt.value });
				if (opt.value === currentValue) o.selected = true;
			}
			typeSel.addEventListener('change', () => {
				const v = typeSel.value;
				if (v === 'none') {
					this.query = { ...this.query, group: { kind: 'none' } };
				} else if (v.startsWith('field:')) {
					const field = v.slice(6);
					if (isKnownGroupField(field)) {
						this.query = { ...this.query, group: { kind: 'field', field } };
					}
				} else if (v === 'date_buckets:agenda') {
					this.query = { ...this.query, group: { kind: 'date_buckets', field: 'due_date', preset: 'agenda' } };
				}
			});
		};

		const groupBody = section.createDiv();
		renderGroupControls();
	}

	// ── Limit section ───────────────────────────────────────────────────────

	private renderLimitSection(container: HTMLElement) {
		const section = container.createDiv({ cls: 'tt-qe-section' });
		section.createEl('h3', { text: 'Limits' });

		new Setting(section)
			.setName('Limit total results')
			.setDesc('Cap total results after sort. Leave empty for no limit.')
			.addText((text) => {
				text.inputEl.type = 'number';
				text.inputEl.min = '1';
				text.setValue(this.query.limit !== undefined ? String(this.query.limit) : '');
				text.onChange((v) => {
					const n = parseInt(v, 10);
					this.query = { ...this.query, limit: isNaN(n) || n < 1 ? undefined : n };
				});
			});

		new Setting(section)
			.setName('Limit per group')
			.setDesc('Cap results per group. Only applies when a group is set.')
			.addText((text) => {
				text.inputEl.type = 'number';
				text.inputEl.min = '1';
				text.setValue(this.query.limitPerGroup !== undefined ? String(this.query.limitPerGroup) : '');
				text.onChange((v) => {
					const n = parseInt(v, 10);
					this.query = { ...this.query, limitPerGroup: isNaN(n) || n < 1 ? undefined : n };
				});
			});

		new Setting(section)
			.setName('Search')
			.setDesc('Pre-filter full-text match on task name and notes.')
			.addText((text) => {
				text.setValue(this.query.search ?? '');
				text.onChange((v) => {
					this.query = { ...this.query, search: v.trim() || undefined };
				});
			});
	}

	// ── JSON tab ─────────────────────────────────────────────────────────────

	private renderJsonTab(container: HTMLElement) {
		const desc = container.createEl('p', {
			cls: 'setting-item-description',
			text: 'Edit the raw QuerySpec JSON directly. Use this for complex filters beyond what the builder supports. The builder will reflect your changes when you switch tabs.',
		});
		desc.style.marginBottom = '8px';

		const errEl = container.createDiv({ cls: 'tt-qe-json-error' });
		errEl.style.display = 'none';

		const ta = container.createEl('textarea', { cls: 'tt-qe-json-area' });
		ta.value = this.jsonDraft || JSON.stringify(this.query, null, 2);
		ta.rows = 20;

		const clearJsonError = () => {
			errEl.empty();
			errEl.style.display = 'none';
			ta.removeClass('is-invalid');
		};

		const showJsonError = (message: string) => {
			const formatted = this.formatJsonError(message);
			errEl.empty();
			errEl.style.display = 'block';
			ta.addClass('is-invalid');

			const summary = errEl.createDiv({ cls: 'tt-qe-json-error-summary' });
			summary.setText(formatted.summary);

			if (formatted.path) {
				const pathEl = errEl.createDiv({ cls: 'tt-qe-json-error-path' });
				pathEl.setText(`Fix this field: ${formatted.path}`);
			}

			const detail = errEl.createDiv({ cls: 'tt-qe-json-error-detail' });
			detail.setText(formatted.detail);

			if (formatted.hint) {
				const hint = errEl.createDiv({ cls: 'tt-qe-json-error-hint' });
				hint.setText(formatted.hint);
			}
		};

		ta.addEventListener('input', () => {
			this.jsonDraft = ta.value;
			clearJsonError();
		});

		const actions = container.createDiv({ cls: 'tt-qe-json-actions' });
		const formatBtn = actions.createEl('button', { text: 'Format JSON', cls: 'tt-qe-add-btn' });
		const repairBtn = actions.createEl('button', {
			text: this.renderer === 'agenda'
				? 'Repair For Agenda'
				: this.renderer === 'kanban'
					? 'Repair For Kanban'
					: 'Repair For Renderer',
			cls: 'tt-qe-add-btn',
		});
		formatBtn.addEventListener('click', () => {
			const result = parseQuerySpecFromJson(ta.value);
			if (result.ok) {
				ta.value = JSON.stringify(result.value, null, 2);
				this.jsonDraft = ta.value;
				clearJsonError();
			} else {
				showJsonError(result.error);
			}
		});

		repairBtn.addEventListener('click', () => {
			const parsed = parseQuerySpecFromJson(ta.value);
			const repaired = coerceQueryForRenderer(this.renderer, parsed.ok ? parsed.value : this.query);
			ta.value = JSON.stringify(repaired, null, 2);
			this.jsonDraft = ta.value;
			clearJsonError();
		});
	}

	private formatJsonError(message: string): { summary: string; path: string | null; detail: string; hint?: string } {
		if (message.startsWith('Invalid JSON:')) {
			return {
				summary: 'The JSON syntax is invalid.',
				path: null,
				detail: message.replace(/^Invalid JSON:\s*/, ''),
				hint: 'Fix the JSON syntax first, then try Format JSON again.',
			};
		}

		const detail = message.replace(/^Invalid QuerySpec:\s*/, '');
		const pathMatch = detail.match(/^(filter(?:\.conditions\[\d+\])*(?:\.(?:field|operator|value|logic|conditions))?|sort\[\d+\]\.(?:field|direction)|group(?:\.kind|\.field)?|limitPerGroup|limit|search|sortScope)\b/);
		const path = pathMatch?.[1] ?? null;

		if (detail.startsWith('group must be { kind: \'date_buckets\'')) {
			return {
				summary: 'Choose a valid grouping for this renderer.',
				path: 'group',
				detail: 'Agenda views require agenda date buckets.',
				hint: 'Use Repair For Agenda to restore the required grouping automatically.',
			};
		}

		if (detail.startsWith('group.field must be one of:')) {
			const hint = this.renderer === 'kanban'
				? 'Kanban requires grouping by status. Use Repair For Kanban to fix it automatically.'
				: undefined;
			return {
				summary: 'Choose a valid grouping field.',
				path: 'group.field',
				detail,
				hint,
			};
		}

		if (detail.includes('operator') && detail.includes('is not valid for field')) {
			return {
				summary: 'This operator does not work with the selected field.',
				path,
				detail,
			};
		}

		if (detail.startsWith('sort[') && detail.includes('.field')) {
			return {
				summary: 'One of the sort rules uses an unsupported field.',
				path,
				detail,
			};
		}

		return {
			summary: 'The QuerySpec is invalid.',
			path,
			detail,
			hint: this.renderer === 'agenda'
				? 'Agenda views require agenda date buckets.'
				: this.renderer === 'kanban'
					? 'Kanban views require grouping by status.'
					: undefined,
		};
	}

	// ── Save ─────────────────────────────────────────────────────────────────

	private async save() {
		if (this.activeTab === 'json') {
			const result = parseQuerySpecFromJson(this.jsonDraft || JSON.stringify(this.query));
			if (!result.ok) {
				new Notice(`Cannot save: ${result.error}`);
				return;
			}
			this.query = result.value;
		}
		this.query = coerceQueryForRenderer(this.renderer, this.query);
		await this.onSave(this.query, this.renderer, this.viewName.trim() || this.viewName);
		this.close();
	}
}
