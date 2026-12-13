import type { WorldState, WorldStateV40 } from '../../../core/types';
import { getCrop, type CropDefinition } from '../../../data/catalog';
import { renderObjectCard } from '../../components/ObjectCard';
import { activeFieldMachineTask, isFieldCropId } from '../../fieldConstants';
import { formatGameDateTime, formatMoney, formatNumber, formatPercent as displayPercent } from '../../format';
import { formatGameDate } from '../../format';
import { dateForGameMinute } from '../../../core/calendar';
import { selectFields, type FieldViewModel } from '../../selectors/fields';
import { formatRain, formatTemperature, selectHomeWeather } from '../../selectors/weather';
import { renderFieldPlan } from './renderFieldPlan';
import { renderFieldProgress } from './renderFieldProgress';
import { renderFieldWorks } from './renderFieldWorks';
import { renderFieldHistory } from './renderFieldHistory';
import { escapeHtml } from '../../html';
import { renderBadge } from '../../components/Badge';
import { renderSegmented } from '../../components/Segmented';
import { renderSheet } from '../../components/Sheet';
import { selectFieldAgronomy } from '../../selectors/fieldAgronomy';
import { selectFieldEconomics } from '../../selectors/finance';
import { fieldLabel } from '../../selectors/labels';
import { renderButton } from '../../components/Button';

export interface PolyaPanelOptions {
  selectedCropId?: CropDefinition['id'];
  stateV40?: WorldStateV40;
  notice?: string;
  saveError?: string;
}

const TABS = [
  { id: 'map', label: 'Сівозміна', hash: '#/polya' },
  { id: 'stan', label: 'Стан поля', hash: '#/polya/stan' },
  { id: 'roboty', label: 'Роботи', hash: '#/polya/roboty' },
  { id: 'istoriya', label: 'Історія', hash: '#/polya/istoriya' },
] as const;

const STAGE_LABELS: Record<FieldViewModel['stage'], string> = {
  FALLOW: 'Під паром',
  SOIL_ANALYSIS: 'Аналіз ґрунту',
  SOWN: 'Посіяно',
  GROWING: 'Росте',
  READY: 'Готове до збору',
  HARVESTING: 'Збирання',
};

function formatArea(areaHa: number): string {
  return formatNumber(areaHa, 1);
}

function fieldChoiceLabel(field: FieldViewModel, stateV40?: WorldStateV40): string {
  const v40Field = stateV40?.fields.find((item) => item.fieldId === field.fieldId);
  const name = fieldLabel(field, stateV40);
  const tenure = v40Field?.tenure === 'OWNED' ? 'у власності'
    : v40Field?.leaseUntilMinute !== null && v40Field?.leaseUntilMinute !== undefined
      ? `орендовано до ${formatGameDate(dateForGameMinute(v40Field.leaseUntilMinute))}`
      : field.leased ? 'орендовано' : 'не орендовано';
  return `${name} · ${formatArea(field.areaHa)} га · ${tenure}`;
}

function getActiveTab(hash: string): (typeof TABS)[number] {
  return TABS.find((tab) => tab.hash === hash) ?? TABS[0];
}

function formatPercent(value: number | null): string {
  return value === null ? '—' : displayPercent(value);
}

function formatWindowDate(value: string): string {
  const [month, day] = value.split('-');
  return `${day}.${month}`;
}

function getCropName(cropId: string | null): string {
  if (!cropId) return '—';
  if (isFieldCropId(cropId)) return getCrop(cropId).name;
  return 'Попередня культура';
}

function renderFieldMap(fields: FieldViewModel[], selectedFieldId: string, includeLegend = true): string {
  const selectedField = fields.find((field) => field.fieldId === selectedFieldId);
  if (!selectedField) throw new Error('FIELD_VIEW_MISSING');
  const task = selectedField.activeTask?.kind === 'DELIVERY' ? null : selectedField.activeTask;
  return `
    ${renderFieldProgress(task)}
    <div class="polya-field-map" role="listbox" aria-label="Схематична мапа полів">
      ${fields.map((field, index) => {
    const selected = field.fieldId === selectedFieldId;
    const name = index === 0 ? 'Поле старту' : `Поле ${index + 1}`;
    const label = `${name} · ${formatArea(field.areaHa)} га · ${field.crop?.name ?? '—'}`;
    return `
        <button type="button" class="ui-button ui-button--secondary polya-field-area stage-${field.stage.toLowerCase()}${selected ? ' is-selected' : ''}"
          role="option" aria-label="${label}" aria-selected="${selected}"
          data-field-id="${field.fieldId}" data-focus-key="polya-field-${field.fieldId}">
          ${renderFieldPlan(field)}
          <span class="polya-field-label">${label}</span>
        </button>`;
  }).join('')}
    </div>
    ${includeLegend ? renderMapLegend() : ''}
  `;
}

function renderMapLegend(): string {
  return `<div class="polya-map-legend" aria-label="Легенда стадій">
    ${(Object.entries(STAGE_LABELS) as Array<[FieldViewModel['stage'], string]>).map(([stage, label]) =>
    `<span><i class="polya-legend-swatch stage-${stage.toLowerCase()}" aria-hidden="true"></i>${label}</span>`).join('')}
  </div>`;
}

function renderRotationStrip(field: FieldViewModel): string {
  return `
    <div class="polya-rotation-strip">
      <div>
        <span class="polya-map-label">Сівозміна</span>
        <p><span>${getCropName(field.previousCropId)}</span><span class="polya-rotation-arrow" aria-hidden="true">→</span><span>${field.crop?.name ?? '—'}</span></p>
      </div>
      <div>
        <span class="polya-map-label">Вплив на врожай</span>
        <p><span title="буде після правила сівозміни в ядрі" aria-label="Не визначено: буде після правила сівозміни в ядрі">—</span></p>
      </div>
    </div>
  `;
}

function renderMapCrop(field: FieldViewModel, state: WorldState): string {
  const count = activeFieldMachineTask(state, field.fieldId) ? 1 : 0;
  return renderButton({ className: 'polya-machines-button',
    attributes: ' data-action="open-field-machines" data-focus-key="field-machines-open"',
    availability: count > 0 ? undefined : { enabled: false, reason: 'На цьому полі зараз немає техніки.', nextStep: { label: 'До техніки', route: '#/tekhnika' } },
    reasonId: 'field-machines-reason', content: `Техніка на полі (${count})` });
}

export function renderPolyaStage(state: WorldState, selectedFieldId?: string | null, stateV40?: WorldStateV40): string {
  const fields = selectFields(state, stateV40);
  if (fields.length === 0) throw new Error('FIELD_VIEW_MISSING');
  const selectedField = fields.find((field) => field.fieldId === selectedFieldId) ?? fields[0];
  if (!selectedField) throw new Error('FIELD_VIEW_MISSING');
  return `<section class="polya-scene" aria-label="План поля">
    <div class="polya-map-content">
      ${renderFieldMap(fields, selectedField.fieldId, false)}
      ${renderRotationStrip(selectedField)}
    </div>
    ${renderMapCrop(selectedField, state)}
  </section>`;
}

function renderStateRows(rows: Array<[string, string]>): string {
  return rows.map(([label, value]) => `
    <div class="polya-state-row">
      <dt>${label}</dt>
      <dd>${value}</dd>
    </div>
  `).join('');
}

function renderAgronomyMeter(label: string, valuePct: number, detail: string): string {
  const width = Math.max(0, Math.min(100, valuePct));
  return `<div class="polya-agronomy-meter">
    <div><span>${escapeHtml(label)}</span><span>${escapeHtml(detail)}</span></div>
    <span class="polya-agronomy-track" role="progressbar" aria-label="${escapeHtml(label)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${width}">
      <i style="transform:scaleX(${width / 100})"></i>
    </span>
  </div>`;
}

function renderFieldState(field: FieldViewModel, state: WorldState, stateV40?: WorldStateV40): string {
  const agronomy = stateV40 ? selectFieldAgronomy(stateV40, field.fieldId) : null;
  const economics = stateV40 ? selectFieldEconomics(stateV40, field.fieldId) : null;
  const status = !field.leased ? 'До оренди' : !field.soilAnalyzed ? 'До аналізу' : 'Ґрунт проаналізовано';
  const readyAt = field.stage === 'GROWING' && field.growthRemainingMinutes > 0
    ? formatGameDateTime(state.calendarDate, state.gameMinute % 1440 + field.growthRemainingMinutes)
    : '—';
  const cropRows: Array<[string, string]> = field.crop ? [
    ['Культура', field.crop.name],
    ['Вікно сівби', `${formatWindowDate(field.crop.sowingWindow.start)} — ${formatWindowDate(field.crop.sowingWindow.end)}`],
    ['Вікно жнив', `${formatWindowDate(field.crop.harvestWindow.start)} — ${formatWindowDate(field.crop.harvestWindow.end)}`],
    ['Норма висіву', `${formatNumber(field.crop.seedRateKgPerHa)} кг/га`],
    ['Ринкова ціна сьогодні', `${formatMoney(field.crop.marketPriceUahPerTon)} / т`],
    ['Цільова вологість', formatPercent(field.crop.targetMoisturePct)],
    ['Зберігання', `${formatNumber(field.crop.storageMonths)} міс.`],
  ] : [
    ['Культура', '—'],
    ['Вікно сівби', '—'],
    ['Вікно жнив', '—'],
    ['Норма висіву', '—'],
    ['Ціна за тонну', '—'],
    ['Цільова вологість', '—'],
    ['Зберігання', '—'],
  ];

  return `
    <div class="polya-state-content">
      <div class="polya-state-status" role="status">${status}</div>
      ${economics ? `<p>Витрати ${formatMoney(economics.costUahPerHa)}/га · беззбиткова ціна ${economics.breakEvenUahPerTon === null ? 'ще невідома' : `${formatMoney(economics.breakEvenUahPerTon)}/т`}.</p>` : ''}
      <div class="polya-state-grid">
        ${renderObjectCard(`
          <h2>Ділянка</h2>
          <dl>${renderStateRows([
    ['Площа', `${formatArea(field.areaHa)} га`],
    ['Оренда за рік', formatMoney(field.leaseCostUahPerYear)],
    ['Статус оренди', field.leased ? 'Орендовано' : 'Не орендовано'],
    ['Аналіз ґрунту', field.soilAnalyzed ? 'Проведено' : 'Не проведено'],
  ])}</dl>
        `)}
        ${renderObjectCard(`
          <h2>Ґрунт</h2>
          <dl>${renderStateRows([
    ['Гумус', formatPercent(field.humusPct)],
    ['Вологість', field.moistureText ?? '—'],
    ['Погода сьогодні', `${selectHomeWeather(state).label} · ${formatTemperature(state.weatherDay.tMaxC)} / ${formatTemperature(state.weatherDay.tMinC)} · ${formatRain(state.weatherDay.rainMm)}`],
    ['N', field.npk ? formatNumber(field.npk.n) : '—'],
    ['P', field.npk ? formatNumber(field.npk.p) : '—'],
    ['K', field.npk ? formatNumber(field.npk.k) : '—'],
  ])}</dl>
        `)}
        ${renderObjectCard(`
          <h2>Ріст</h2>
          <dl>${renderStateRows([
    ['Стадія', STAGE_LABELS[field.stage]],
    ['Прогрес', formatPercent(field.progressPct)],
    ['Орієнтовна готовність', readyAt],
  ])}</dl>
        `)}
        ${renderObjectCard(`
          <h2>Культура</h2>
          <dl>${renderStateRows(cropRows)}</dl>
        `)}
        ${renderObjectCard(agronomy ? `
          <h2>Агрономічний стан</h2>
          <p>${agronomy.phase.name}${agronomy.phase.nextName ? ` → ${agronomy.phase.nextName}` : ''}</p>
          <div class="polya-phase-indicator" role="img" aria-label="Фаза ${agronomy.phase.index + 1} з ${agronomy.phase.total}">
            ${Array.from({ length: agronomy.phase.total }, (_, index) =>
    `<i class="${index < agronomy.phase.index ? 'is-complete' : index === agronomy.phase.index ? 'is-current' : ''}"></i>`).join('')}
          </div>
          <div class="polya-agronomy-meters">
    ${renderAgronomyMeter('Вода', agronomy.water.pct, `${formatNumber(agronomy.water.mm)} мм · ks ${formatNumber(agronomy.water.ks)} · ${agronomy.water.status}`)}
    ${renderAgronomyMeter('N', agronomy.nutrients.n, `${agronomy.nutrients.n} %`)}
    ${renderAgronomyMeter('P', agronomy.nutrients.p, `${agronomy.nutrients.p} %`)}
    ${renderAgronomyMeter('K', agronomy.nutrients.k, `${agronomy.nutrients.k} %`)}
          </div>
          <dl>${renderStateRows([
    ['Бур’яни', agronomy.weeds],
    ['Заморозки', `${agronomy.frostPct} %`],
    ['Очікуваний урожай', `${formatNumber(agronomy.expectedTons)} т (${formatNumber(agronomy.yieldTPerHa)} т/га)`],
  ])}</dl>
          <p>${escapeHtml(agronomy.factorsText)}</p>
        ` : stateV40
    ? '<h2>Агрономічний стан</h2><p>Після сівби тут з’являться фаза, вода, живлення та прогноз урожаю.</p>'
    : '<h2>Інші показники</h2><dl><div class="polya-state-row"><dt>Прогноз урожаю</dt><dd>—</dd></div></dl><p>Прогноз урожаю з’явиться після сівби.</p>',
        stateV40 ? 'polya-state-card' : 'polya-state-unavailable')}
      </div>
    </div>
  `;
}

export function renderPolyaPanel(
  state: WorldState,
  hash: string,
  selectedFieldId?: string | null,
  options: PolyaPanelOptions = {},
  sheetState: 'peek' | 'half' | 'full' = 'half',
): string {
  const fields = selectFields(state, options.stateV40);
  if (fields.length === 0) throw new Error('FIELD_VIEW_MISSING');
  const selectedField = fields.find((field) => field.fieldId === selectedFieldId) ?? fields[0];
  if (!selectedField) throw new Error('FIELD_VIEW_MISSING');
  const activeTab = getActiveTab(hash);
  const tabPanelId = 'polya-tabpanel';
  const tenure = options.stateV40?.fields.find((field) => field.fieldId === selectedField.fieldId)?.tenure;
  const chips = [
    tenure === 'OWNED' ? 'У власності' : selectedField.leased ? 'Орендовано' : 'Не орендовано',
    STAGE_LABELS[selectedField.stage],
    selectedField.crop?.name ?? '—',
  ].map((value) => renderBadge(escapeHtml(value), 'polya-summary-chip')).join('');
  const tabs = renderSegmented({
    label: 'Розділи панелі «Поля»',
    dataAttr: 'data-hash',
    items: TABS.map((tab) => ({
      id: tab.hash,
      label: tab.label,
      active: tab.id === activeTab.id,
      tabId: `polya-tab-${tab.id}`,
      controlsId: tabPanelId,
      tabIndex: tab.id === activeTab.id ? 0 : -1,
      focusKey: `polya-tab-${tab.id}`,
    })),
  });
  const tabContent = activeTab.id === 'map'
    ? `<div class="polya-map-sheet-content">
        ${renderMapLegend()}
        ${renderRotationStrip(selectedField)}
        ${options.stateV40 ? '<button type="button" class="ui-button ui-button--secondary" data-open-crop-forecast>Порівняти прогноз культур</button>' : ''}
        <details class="polya-assumption">
          <summary>Припущення</summary>
          <p>Вплив на врожай не визначено: правило сівозміни буде додано в ядро.</p>
        </details>
      </div>`
    : activeTab.id === 'stan'
      ? renderFieldState(selectedField, state, options.stateV40)
      : activeTab.id === 'roboty'
        ? renderFieldWorks(state, selectedField, options.selectedCropId ?? 'C-03', options.stateV40)
        : renderFieldHistory(state, selectedField.fieldId, options.stateV40);
  return renderSheet({
    id: 'polya',
    title: 'Поля',
    titleId: 'polya-title',
    headerExtra: `<label class="polya-field-choice">Поле
      <select data-field-choice aria-label="Обрати поле">
        ${fields.map((field) => `<option value="${escapeHtml(field.fieldId)}"${field.fieldId === selectedField.fieldId ? ' selected' : ''}>${escapeHtml(fieldChoiceLabel(field, options.stateV40))}</option>`).join('')}
      </select>
    </label><div class="polya-header-chips" role="group" aria-label="Поточне поле">${chips}</div>
    ${renderButton({ attributes: ` data-field-open-map="${escapeHtml(selectedField.fieldId)}"`, content: 'Відкрити на мапі' })}`,
    tabs: `<div class="polya-tabs">${tabs}</div>`,
    state: sheetState,
    size: 'wide',
    content: `<div class="polya-panel${activeTab.id === 'map' ? ' polya-map-active' : activeTab.id === 'stan' ? ' polya-state-active' : ''}" id="polya-panel-root">
      ${options.notice ? `<p class="polya-notice" role="status">${escapeHtml(options.notice)}</p>` : ''}
      ${options.saveError ? `<p class="polya-notice" role="alert">${escapeHtml(options.saveError)}</p>` : ''}
      <section class="polya-tab-panel" id="${tabPanelId}" role="tabpanel" aria-labelledby="polya-tab-${activeTab.id}" tabindex="0">${tabContent}</section>
    </div>`,
    closable: false,
  });
}
