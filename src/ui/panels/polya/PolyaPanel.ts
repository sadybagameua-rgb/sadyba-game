import type { WorldState } from '../../../core/types';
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

function renderEmptyState(tab: (typeof TABS)[number]): string {
  const messages: Record<(typeof TABS)[number]['id'], string> = {
    map: 'Мапа ділянок з’явиться в наступному кроці.',
    stan: 'Детальний стан поля з’явиться в наступному кроці.',
    roboty: 'Розділ робіт з’явиться в наступному кроці.',
    istoriya: 'Історія полів з’явиться в наступному кроці.',
  };
  return messages[tab.id];
}

export function renderPolyaPanel(state: WorldState, hash: string): string {
  const [field] = selectFields(state);
  if (!field) throw new Error('FIELD_VIEW_MISSING');
  const activeTab = getActiveTab(hash);
  const tabPanelId = 'polya-tabpanel';

  return `
    <main class="polya-panel" id="polya-panel-root">
      <header class="polya-panel-header">
        <h1>Поля</h1>
        <dl class="polya-field-summary" aria-label="Поточне поле">
          ${renderFieldSummary(field)}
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
        <p>${renderEmptyState(activeTab)}</p>
      </section>
    </main>
  `;
}
