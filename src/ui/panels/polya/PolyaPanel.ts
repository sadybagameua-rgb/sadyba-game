import type { WorldState } from '../../../core/types';
import { getCrop, type CropDefinition } from '../../../data/catalog';
import { activeFieldMachineTask, isFieldCropId } from '../../fieldConstants';
import { formatGameDateTime, formatMoney } from '../../format';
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

export interface PolyaPanelOptions {
  selectedCropId?: CropDefinition['id'];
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
  return new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 2 }).format(areaHa);
}

function getActiveTab(hash: string): (typeof TABS)[number] {
  return TABS.find((tab) => tab.hash === hash) ?? TABS[0];
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 2 }).format(value);
}

function formatPercent(value: number | null): string {
  return value === null ? '—' : `${formatNumber(value)} %`;
}

function formatWindowDate(value: string): string {
  const [month, day] = value.split('-');
  return `${day}.${month}`;
}

function getCropName(cropId: string | null): string {
  if (!cropId) return '—';
  if (isFieldCropId(cropId)) return getCrop(cropId).name;
  return cropId;
}

function renderFieldMap(fields: FieldViewModel[], selectedFieldId: string, includeLegend = true): string {
  const selectedField = fields.find((field) => field.fieldId === selectedFieldId);
  if (!selectedField) throw new Error('FIELD_VIEW_MISSING');
  const task = selectedField.activeTask?.kind === 'DELIVERY' ? null : selectedField.activeTask;
  return `
    ${renderFieldProgress(task)}
    <div class="polya-field-map" role="listbox" aria-label="Схематична мапа полів">
      ${fields.map((field) => {
    const selected = field.fieldId === selectedFieldId;
    const label = `${field.fieldId} · ${formatArea(field.areaHa)} га · ${field.crop?.name ?? '—'}`;
    return `
        <button type="button" class="polya-field-area stage-${field.stage.toLowerCase()}${selected ? ' is-selected' : ''}"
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
  return `<button type="button" class="polya-machines-button" data-action="open-field-machines"
      data-focus-key="field-machines-open"${count === 0 ? ' disabled title="На полі зараз немає техніки"' : ''}>Техніка на полі (${count})</button>
  `;
}

export function renderPolyaStage(state: WorldState, selectedFieldId?: string | null): string {
  const fields = selectFields(state);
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

function renderFieldState(field: FieldViewModel, state: WorldState): string {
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
      <div class="polya-state-grid">
        <section class="polya-state-card">
          <h2>Ділянка</h2>
          <dl>${renderStateRows([
    ['Площа', `${formatArea(field.areaHa)} га`],
    ['Оренда за рік', formatMoney(field.leaseCostUahPerYear)],
    ['Статус оренди', field.leased ? 'Орендовано' : 'Не орендовано'],
    ['Аналіз ґрунту', field.soilAnalyzed ? 'Проведено' : 'Не проведено'],
  ])}</dl>
        </section>
        <section class="polya-state-card">
          <h2>Ґрунт</h2>
          <dl>${renderStateRows([
    ['Гумус', formatPercent(field.humusPct)],
    ['Вологість', field.moistureText ?? '—'],
    ['Погода сьогодні', `${selectHomeWeather(state).label} · ${formatTemperature(state.weatherDay.tMaxC)} / ${formatTemperature(state.weatherDay.tMinC)} · ${formatRain(state.weatherDay.rainMm)}`],
    ['N', field.npk ? formatNumber(field.npk.n) : '—'],
    ['P', field.npk ? formatNumber(field.npk.p) : '—'],
    ['K', field.npk ? formatNumber(field.npk.k) : '—'],
  ])}</dl>
        </section>
        <section class="polya-state-card">
          <h2>Ріст</h2>
          <dl>${renderStateRows([
    ['Стадія', STAGE_LABELS[field.stage]],
    ['Прогрес', formatPercent(field.progressPct)],
    ['Орієнтовна готовність', readyAt],
  ])}</dl>
        </section>
        <section class="polya-state-card">
          <h2>Культура${field.crop?.assumption ? ' <span class="polya-assumption">ASSUMPTION</span>' : ''}</h2>
          <dl>${renderStateRows(cropRows)}</dl>
        </section>
        <section class="polya-state-card polya-state-unavailable">
          <h2>Інші показники</h2>
          <dl>${renderStateRows([
    ['Температура', '—'],
    ['Вологість, мм', '—'],
    ['GDD', '—'],
    ['Прогноз урожаю', '—'],
  ])}</dl>
          <p>Температура, вологість у мм і GDD будуть після #8. Ядро не рахує прогноз урожаю.</p>
        </section>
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
  const fields = selectFields(state);
  if (fields.length === 0) throw new Error('FIELD_VIEW_MISSING');
  const selectedField = fields.find((field) => field.fieldId === selectedFieldId) ?? fields[0];
  if (!selectedField) throw new Error('FIELD_VIEW_MISSING');
  const activeTab = getActiveTab(hash);
  const tabPanelId = 'polya-tabpanel';
  const chips = [
    selectedField.fieldId,
    `${formatArea(selectedField.areaHa)} га`,
    STAGE_LABELS[selectedField.stage],
    selectedField.crop?.name ?? '—',
    selectedField.leased ? 'Орендовано' : 'Не орендовано',
  ].map((value, index) => renderBadge(escapeHtml(value), `polya-summary-chip${index === 4 ? ' is-lease' : ''}`)).join('');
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
        <details class="polya-assumption">
          <summary>Припущення</summary>
          <p>Вплив на врожай не визначено: правило сівозміни буде додано в ядро.</p>
        </details>
      </div>`
    : activeTab.id === 'stan'
      ? renderFieldState(selectedField, state)
      : activeTab.id === 'roboty'
        ? renderFieldWorks(state, selectedField, options.selectedCropId ?? 'C-03')
        : renderFieldHistory(state, selectedField.fieldId);
  return renderSheet({
    id: 'polya',
    title: 'Поля',
    titleId: 'polya-title',
    headerExtra: `<div class="polya-header-chips" role="group" aria-label="Поточне поле">${chips}</div>`,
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
