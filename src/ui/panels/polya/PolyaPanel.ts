import type { WorldState } from '../../../core/types';
import { getCrop } from '../../../data/catalog';
import { formatGameDateTime, formatMoney } from '../../format';
import { selectFields, type FieldViewModel } from '../../selectors/fields';

const TABS = [
  { id: 'map', label: 'Мапа й сівозміна', hash: '#/polya' },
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

function renderFieldSummary(field: FieldViewModel): string {
  const values = [
    ['Поле', field.fieldId],
    ['Площа', `${formatArea(field.areaHa)} га`],
    ['Оренда', field.leased ? 'Орендовано' : 'Не орендовано'],
    ['Стадія', STAGE_LABELS[field.stage]],
    ['Культура', field.crop?.name ?? '—'],
  ] as const;

  return values.map(([label, value]) => `
    <div class="polya-summary-item">
      <dt>${label}</dt>
      <dd>${value}</dd>
    </div>
  `).join('');
}

function formatProgress(progressPct: number): string {
  return new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 1 }).format(progressPct);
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
  if (cropId === 'C-03' || cropId === 'C-08') return getCrop(cropId).name;
  return cropId;
}

function renderFieldMap(fields: FieldViewModel[], selectedFieldId: string): string {
  const rowHeight = 130;
  return `
    <svg class="polya-field-map" role="listbox" aria-label="Схематична мапа полів"
      viewBox="0 0 760 ${fields.length * rowHeight}">
      ${fields.map((field, index) => {
    const selected = field.fieldId === selectedFieldId;
    const label = `${field.fieldId} · ${formatArea(field.areaHa)} га · ${field.crop?.name ?? '—'} · ${formatProgress(field.progressPct)} %`;
    return `
        <g class="polya-field-area stage-${field.stage.toLowerCase()}${selected ? ' is-selected' : ''}"
          role="option" aria-label="${label}" aria-selected="${selected}" tabindex="0"
          data-field-id="${field.fieldId}" data-focus-key="polya-field-${field.fieldId}">
          <rect class="polya-field-shape" x="8" y="${index * rowHeight + 8}" width="744" height="110" rx="14"></rect>
          <text class="polya-field-label" x="28" y="${index * rowHeight + 77}">${label}</text>
        </g>`;
  }).join('')}
    </svg>
  `;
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
    ['Ціна за тонну', `${formatMoney(field.crop.basePriceUahPerTon)} / т`],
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
    ['Оренда за сезон', formatMoney(field.leaseCostUahPerSeason)],
    ['Статус оренди', field.leased ? 'Орендовано' : 'Не орендовано'],
    ['Аналіз ґрунту', field.soilAnalyzed ? 'Проведено' : 'Не проведено'],
  ])}</dl>
        </section>
        <section class="polya-state-card">
          <h2>Ґрунт</h2>
          <dl>${renderStateRows([
    ['Гумус', formatPercent(field.humusPct)],
    ['Вологість', formatPercent(field.moisturePct)],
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

function renderEmptyState(tab: Exclude<(typeof TABS)[number], { id: 'map' }>): string {
  const messages: Record<Exclude<(typeof TABS)[number]['id'], 'map'>, string> = {
    stan: 'Детальний стан поля з’явиться в наступному кроці.',
    roboty: 'Розділ робіт з’явиться в наступному кроці.',
    istoriya: 'Історія полів з’явиться в наступному кроці.',
  };
  return messages[tab.id];
}

export function renderPolyaPanel(state: WorldState, hash: string, selectedFieldId?: string | null): string {
  const fields = selectFields(state);
  if (fields.length === 0) throw new Error('FIELD_VIEW_MISSING');
  const selectedField = fields.find((field) => field.fieldId === selectedFieldId) ?? fields[0];
  if (!selectedField) throw new Error('FIELD_VIEW_MISSING');
  const activeTab = getActiveTab(hash);
  const tabPanelId = 'polya-tabpanel';

  return `
    <main class="polya-panel${activeTab.id === 'map' ? ' polya-map-active' : activeTab.id === 'stan' ? ' polya-state-active' : ''}" id="polya-panel-root">
      <header class="polya-panel-header">
        <h1>Поля</h1>
        <dl class="polya-field-summary" aria-label="Поточне поле">
          ${renderFieldSummary(selectedField)}
        </dl>
      </header>
      <div class="polya-tabs" role="tablist" aria-label="Розділи панелі «Поля»">
        ${TABS.map((tab) => {
    const selected = tab.id === activeTab.id;
    return `<button type="button" class="polya-tab" id="polya-tab-${tab.id}"
              role="tab" aria-controls="${tabPanelId}" aria-selected="${selected}"
              tabindex="${selected ? '0' : '-1'}" data-polya-tab data-hash="${tab.hash}"
              data-focus-key="polya-tab-${tab.id}">${tab.label}</button>`;
  }).join('')}
      </div>
      <section class="polya-tab-panel" id="${tabPanelId}" role="tabpanel"
        aria-labelledby="polya-tab-${activeTab.id}" tabindex="0">
        ${activeTab.id === 'map'
    ? `<div class="polya-map-content">${renderFieldMap(fields, selectedField.fieldId)}${renderRotationStrip(selectedField)}</div>`
    : activeTab.id === 'stan'
      ? renderFieldState(selectedField, state)
      : `<p>${renderEmptyState(activeTab)}</p>`}
      </section>
    </main>
  `;
}
