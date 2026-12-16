import { dateForGameMinute } from '../../../../core/calendar';
import { selectFieldCatalog } from '../../../../core/data/fieldCatalog/catalogSelection';
import { fieldTiers } from '../../../../data/fields/schema';
import tierData from '../../../../data/fields/tiers.json';
import { ukraineOblasts } from '../../../../data/geo/schema';
import { renderButton } from '../../../components/Button';
import { renderEmptyState } from '../../../components/EmptyState';
import { renderSegmented } from '../../../components/Segmented';
import { formatGameDate, formatGameDateTime, formatHa, formatMoney, formatNumber, formatPricePerTon, formatTons } from '../../../format';
import { escapeHtml } from '../../../html';
import { mapRouteHash, type MapRoute, type PlotTab } from '../../../mapRoute';
import { backMapLevel, navigateMapRoute } from '../../../mapHistory';
import { explainRefusal } from '../../../selectors/action';
import { selectParcelActions } from '../../../selectors/oblastFields';
import { selectRegionPlots } from '../../../selectors/regionPlots';
import { selectFields } from '../../../selectors/fields';
import { selectLoopStep } from '../../../selectors/loopStep';
import { selectFieldVisualState } from '../../../selectors/fieldVisual';
import { selectFieldAgronomy } from '../../../selectors/fieldAgronomy';
import { selectAdviserTip } from '../../../selectors/adviser';
import { selectFieldEconomics, selectOperationCostComparison } from '../../../selectors/finance';
import { COST_LABELS, selectCycleReport } from '../../../selectors/cycleReport';
import { renderCropComparison } from '../../polya/renderCropComparison';
import { renderFieldWorks } from '../../polya/renderFieldWorks';
import { renderFieldHistory } from '../../polya/renderFieldHistory';
import { bindPolyaPanel } from '../../polya/bindPolyaPanel';
import type { mountMapPanel } from '../CountryMapScreen';
import { renderParcelConfirmation } from '../ParcelConfirmation';
import { projectRegion } from '../region/regionProjection';
import type { WorldStateV40 } from '../../../../core/types';
import '../mapa.css';
import './plot.css';

type PlotRoute = Extract<MapRoute, { level: 'PLOT' }>;
type Options = Parameters<typeof mountMapPanel>[1] & {
  route: PlotRoute;
  onOpenCropForecast: (fieldId: string) => void;
  onOpenCycleSummary: (fieldId: string, cycleNo: number) => void;
};
const tabs: { id: PlotTab; label: string }[] = [
  { id: 'oglyad', label: 'Огляд' }, { id: 'roboty', label: 'Роботи' },
  { id: 'finansy', label: 'Фінанси' }, { id: 'istoriia', label: 'Історія' },
];
let focusTab: PlotTab | null = null;

export function renderPlotTabs(activeTab: PlotTab): string {
  return renderSegmented({ label: 'Розділи поля', dataAttr: 'data-plot-tab', items: tabs.map((tab) => ({
    id: tab.id, label: tab.label, active: tab.id === activeTab, tabId: `plot-tab-${tab.id}`,
    controlsId: 'plot-tabpanel', tabIndex: tab.id === activeTab ? 0 : -1,
  })) });
}

export function renderAvailablePlotEmptyState(rent: { enabled: boolean; reason: string | null }): string {
  return renderEmptyState('Спершу орендуйте ділянку, щоб переглянути цей розділ.', {
    attributes: ' data-plot-acquire="rent"',
    availability: { enabled: rent.enabled, reason: rent.reason, nextStep: null },
    reasonId: 'plot-empty-rent-reason', content: 'Орендувати',
  });
}

export function renderPlotPrimary(world: WorldStateV40, fieldId: string): string {
  const field = world.fields.find((item) => item.fieldId === fieldId);
  if (!field) throw new Error('FIELD_NOT_FOUND');
  const cropId = field.plannedCropId ?? field.cropId ?? 'C-03';
  const action = selectLoopStep(world, cropId, fieldId, Boolean(field.plannedCropId)).primary;
  return renderButton({ variant: 'primary', attributes: ' data-plot-primary',
    availability: action.enabled ? { enabled: true, reason: null, nextStep: null }
      : explainRefusal(action.code ?? 'FIELD_NOT_AVAILABLE', world, fieldId),
    reasonId: 'plot-primary-reason', content: escapeHtml(action.label) })
    + (action.code === 'WEATHER_BLOCKED' ? '<p>Дочекайтеся сухого дня та придатної вологості ґрунту.</p>' : '');
}

export function renderPlotFieldOverview(world: WorldStateV40, fieldId: string): string {
  const field = world.fields.find((item) => item.fieldId === fieldId);
  if (!field) throw new Error('FIELD_NOT_FOUND');
  const cropId = field.plannedCropId ?? field.cropId ?? 'C-03';
  const loopStep = selectLoopStep(world, cropId, fieldId, Boolean(field.plannedCropId));
  const visual = selectFieldVisualState(world, fieldId);
  const agronomy = selectFieldAgronomy(world, fieldId);
  const tip = fieldId === 'FIELD-01' ? selectAdviserTip(world, loopStep.id, cropId) : null;
  const fieldStatus = field.tenure === 'NONE' ? 'Ваша ділянка · ще не орендована' : visual.status;
  const alerts = visual.alerts;
  const warnings = [
    alerts.drought && 'Посуха: стежте за станом посівів; зрошення поки недоступне.',
    alerts.weeds && 'Бур’яни: перевірте можливість обприскування на вкладці робіт.',
    alerts.frost && 'Заморозки пошкодили посіви; врахуйте це у прогнозі врожаю.',
    alerts.machineFault && 'Техніка зламалася: перевірте ремонт або підрядника.',
    alerts.leaseExpiring && 'Оренда скоро завершується: перевірте продовження.',
  ].filter(Boolean);
  const risks = (world.riskEvents ?? []).filter((risk) => risk.targetId === fieldId && risk.resolvedOptionId === null
    && (risk.kind === 'HAIL' || risk.kind === 'PEST'))
    .map((risk) => {
      const text = risk.kind === 'HAIL' ? `Град пошкодив ${formatNumber(risk.severityPct)} % посіву` : 'Можливі шкідники — огляньте поле';
      const deadline = risk.deadlineMinute === null ? '' : ` — вирішіть до ${formatGameDateTime(dateForGameMinute(risk.deadlineMinute), risk.deadlineMinute % 1440)}`;
      return `<p>${escapeHtml(text + deadline)}. <a class="ui-button ui-button--secondary" href="#/mapa?risk=${encodeURIComponent(risk.eventId)}">${risk.kind === 'HAIL' ? 'Вирішити' : 'Оглянути'}</a></p>`;
    }).join('');
  return `<h2>Стан поля</h2><p>${escapeHtml(fieldStatus)}</p>
    ${agronomy ? `<p>Фаза: ${escapeHtml(agronomy.phase.name)} · прогноз урожаю ${formatTons(agronomy.expectedTons)}</p><p>${escapeHtml(agronomy.factorsText)}</p>` : ''}
    ${warnings.map((warning) => `<p>${escapeHtml(warning || '')}</p>`).join('')}${risks}
    ${tip ? `<aside><strong>Степан Іванович</strong><p>${escapeHtml(tip.text)}</p></aside>` : ''}
    <p>Наступний крок: ${escapeHtml(loopStep.primary.label)}</p>${renderCropComparison(world, fieldId)}`;
}

export function closeOpenMapPanel(): void {
  document.querySelector<HTMLElement>('[data-plot-confirm]')?.remove();
}

export function mountPlotScreen(panel: HTMLElement, options: Options): void {
  const { route } = options;
  const routeHash = mapRouteHash(route);
  if (panel.dataset.plotRoute === routeHash && panel.querySelector('[data-plot-confirm]')) return;
  const state = options.getState();
  const world = options.getStateV40?.();
  if (!world) throw new Error('MAP_STATE_V40_MISSING');
  const catalog = selectFieldCatalog(state);
  const parcel = catalog.find((item) => item.id === route.parcelId);
  const region = ukraineOblasts.features.find((item) => item.id === route.oblastId);
  const plot = selectRegionPlots(state, world, catalog, route.oblastId).plots.find((item) => item.parcelId === route.parcelId);
  if (!parcel || !region || !plot) {
    window.history.replaceState(window.history.state, '', '#/mapa');
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    return;
  }
  const field = plot.fieldId ? world.fields.find((item) => item.fieldId === plot.fieldId) : undefined;
  const fieldView = field ? selectFields(state, world).find((item) => item.fieldId === field.fieldId) : undefined;
  const cropId = field?.plannedCropId ?? field?.cropId ?? 'C-03';
  const loopStep = field ? selectLoopStep(world, cropId, field.fieldId, Boolean(field.plannedCropId)) : null;
  const primary = loopStep?.primary ?? null;
  const actions = selectParcelActions(state, catalog, parcel.id);
  const projection = projectRegion(region, catalog.filter((item) => item.oblastId === region.id));
  const [x, y] = projection.project(parcel.anchor);
  const radius = Math.max(projection.bounds.maxX, projection.bounds.maxY) / 55;
  const previousScroll = panel.querySelector<HTMLElement>('.plot-content')?.scrollTop ?? 0;
  const previousFocus = panel.querySelector<HTMLElement>(':focus')?.dataset.focusKey;
  const tierName = fieldTiers.find((item) => item.id === parcel.tier)?.name ?? 'Невідомий';
  const tenure = field?.tenure === 'OWNED' ? 'Власна'
    : field?.tenure === 'LEASED' && field.leaseUntilMinute !== null
      ? `Оренда до ${formatGameDate(dateForGameMinute(field.leaseUntilMinute))}` : 'Вільна';
  const plotStatus = field?.tenure === 'NONE' ? 'Ваша ділянка · ще не орендована' : tenure;
  const stage = field?.tenure === 'NONE' ? null : plot.stageText;
  const actionButton = (kind: 'rent' | 'buy') => {
    const action = actions[kind];
    return renderButton({
      attributes: ` data-plot-acquire="${kind}"`,
      availability: { enabled: action.enabled, reason: action.reason || null, nextStep: null },
      reasonId: `plot-${kind}-reason`, content: kind === 'rent' ? 'Орендувати на рік' : 'Купити',
    });
  };
  let content = '';
  if (!field || !fieldView) {
    content = route.tab === 'oglyad'
      ? `<h2>Про ділянку</h2><p>Площа: ${formatHa(plot.areaHa)}</p><p>Категорія: ${escapeHtml(tierName)}</p>
        <p>Ґрунт: ${escapeHtml(tierData.soilZones[parcel.soilZone])}</p>
        <p>Оренда: ${parcel.rentRef?.totalUahYear == null ? 'Немає даних' : formatMoney(parcel.rentRef.totalUahYear)} на рік · довідкове</p>
        <p>Ціна: ${parcel.priceRef?.totalUah == null ? 'Немає даних' : formatMoney(parcel.priceRef.totalUah)} · довідкове</p>`
      : renderAvailablePlotEmptyState({ enabled: actions.rent.enabled, reason: actions.rent.reason || null });
  } else if (route.tab === 'oglyad') {
    content = renderPlotFieldOverview(world, field.fieldId);
  } else if (route.tab === 'roboty') {
    content = renderFieldWorks(state, fieldView, cropId, world);
  } else if (route.tab === 'finansy') {
    const economics = selectFieldEconomics(world, field.fieldId);
    content = `<h2>Витрати поточного циклу</h2><dl>${economics.categories.map((item) =>
      `<div><dt>${escapeHtml(COST_LABELS[item.category])}</dt><dd>${formatMoney(item.amountUah)}</dd></div>`).join('')}</dl>
      <p>Разом ${formatMoney(economics.costsUah)} · ${formatMoney(economics.costUahPerHa)}/га</p>
      <p>Собівартість тонни: ${economics.breakEvenUahPerTon === null ? 'Немає прогнозу врожаю' : formatPricePerTon(economics.breakEvenUahPerTon)}</p>
      <p>Беззбиткова ціна: ${economics.breakEvenUahPerTon === null ? 'Немає прогнозу врожаю' : formatPricePerTon(economics.breakEvenUahPerTon)}</p>
      <h2>Вартість робіт</h2>${(['TILL', 'FERTILIZE', 'SOW', 'SPRAY', 'HARVEST'] as const).map((operation, index) =>
    `<p>${['Культивація', 'Внесення добрив', 'Сівба', 'Обприскування', 'Збирання'][index]}: ${escapeHtml(selectOperationCostComparison(world, field.fieldId, operation).detail)}</p>`).join('')}`;
  } else {
    content = renderFieldHistory(state, field.fieldId, world) + world.cycleHistory.filter((item) => item.fieldId === field.fieldId).map((item) => {
      const report = selectCycleReport(world, field.fieldId, item.cycleNo);
      return report ? `<p>Цикл ${item.cycleNo}: прибуток ${formatMoney(report.profitUah)}</p>` : '';
    }).join('');
  }
  const regionHash = mapRouteHash({ level: 'REGION', oblastId: region.id });
  panel.dataset.mapScreen = 'plot';
  panel.dataset.plotRoute = routeHash;
  panel.innerHTML = `<section class="plot-screen">
    <header class="plot-header" data-ui-chrome>
      <a class="ui-button ui-button--secondary" href="${regionHash}" data-plot-back>‹ ${escapeHtml(region.name)}</a>
      <div class="plot-heading"><nav class="plot-breadcrumb" aria-label="Шлях"><a href="#/mapa">Україна</a><span aria-hidden="true">›</span><a href="${regionHash}">${escapeHtml(region.name)}</a><span aria-hidden="true">›</span><span>${escapeHtml(plot.name)}</span></nav>
        <h1>${escapeHtml(plot.name)}${plot.cropName ? ` · ${escapeHtml(plot.cropName)}` : ''}</h1>
        <p class="plot-chips"><span>${formatHa(plot.areaHa)}</span><span>${escapeHtml(plotStatus)}</span>${stage ? `<span>${escapeHtml(stage)}</span>` : ''}</p></div>
      <svg class="plot-thumbnail" viewBox="0 0 ${projection.bounds.maxX} ${projection.bounds.maxY}" role="img" aria-label="Розташування ділянки в області"><path d="${projection.path}" fill-rule="evenodd"/><circle cx="${x}" cy="${y}" r="${radius}"/></svg>
      <div class="plot-actions">${field ? renderPlotPrimary(world, field.fieldId) : `${actionButton('rent')}${actionButton('buy')}`}</div>
    </header>
    ${renderPlotTabs(route.tab)}
    <div class="plot-content" id="plot-tabpanel" role="tabpanel" aria-labelledby="plot-tab-${route.tab}" tabindex="0">${content}</div>
    <div data-plot-confirm-host></div>
  </section>`;
  const contentNode = panel.querySelector<HTMLElement>('.plot-content');
  if (contentNode) contentNode.scrollTop = previousScroll;
  panel.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],select,input,[tabindex="0"]').forEach((element, index) => {
    if (element.dataset.focusKey) return;
    const signature = Object.entries(element.dataset).sort(([a], [b]) => a.localeCompare(b))
      .map(([key, value]) => `${key}-${value ?? ''}`).join('-');
    element.dataset.focusKey = signature || `plot-focus-${index}`;
  });
  if (focusTab === route.tab) {
    panel.querySelector<HTMLButtonElement>(`#plot-tab-${route.tab}`)?.focus({ preventScroll: true });
    focusTab = null;
  } else if (previousFocus) {
    panel.querySelectorAll<HTMLElement>('[data-focus-key]').forEach((item) => {
      if (item.dataset.focusKey === previousFocus) item.focus({ preventScroll: true });
    });
  }
  const navigateTab = (tab: PlotTab) => {
    focusTab = tab;
    if (tab === route.tab) panel.querySelector<HTMLButtonElement>(`#plot-tab-${tab}`)?.focus();
    else navigateMapRoute({ ...route, tab });
  };
  panel.querySelector<HTMLAnchorElement>('[data-plot-back]')?.addEventListener('click', (event) => {
    event.preventDefault();
    backMapLevel();
  });
  panel.querySelectorAll<HTMLButtonElement>('[data-plot-tab]').forEach((button) => {
    button.addEventListener('click', () => {
      const tab = tabs.find((item) => item.id === button.dataset.plotTab);
      if (tab) navigateTab(tab.id);
    });
    button.addEventListener('keydown', (event) => {
      const current = tabs.findIndex((tab) => tab.id === button.dataset.plotTab);
      const target = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1
        : event.key === 'ArrowRight' ? (current + 1) % tabs.length
          : event.key === 'ArrowLeft' ? (current + tabs.length - 1) % tabs.length : -1;
      if (target < 0) return;
      event.preventDefault();
      const tab = tabs[target];
      if (tab) navigateTab(tab.id);
    });
  });
  panel.querySelector<HTMLButtonElement>('[data-plot-primary]')?.addEventListener('click', () => {
    if (field && primary) options.onMapPrimaryAction?.(field.fieldId, primary, cropId);
  });
  panel.querySelectorAll<HTMLButtonElement>('[data-crop-choice]').forEach((button) => {
    button.addEventListener('click', () => {
      const crop = button.dataset.cropChoice;
      if (!field || (crop !== 'C-03' && crop !== 'C-08')) return;
      options.issue?.({ commandKey: `plot-crop-${field.fieldId}-${world.gameMinute}-${world.processedCommandKeys.length}`,
        commandType: 'SELECT_CROP', payload: { fieldId: field.fieldId, cropId: crop }, issuedAtGameMinute: world.gameMinute });
    });
  });
  panel.querySelectorAll<HTMLButtonElement>('[data-plot-acquire]').forEach((button) => button.addEventListener('click', () => {
    const kind = button.dataset.plotAcquire === 'buy' ? 'buy' : 'rent';
    const action = actions[kind];
    if (!action.enabled || action.costUah === null) return;
    const host = panel.querySelector<HTMLElement>('[data-plot-confirm-host]');
    if (!host) throw new Error('PLOT_CONFIRM_HOST_MISSING');
    const balance = kind === 'rent' ? actions.balanceAfterRent : actions.balanceAfterBuy;
    host.innerHTML = `<div class="plot-confirm" data-plot-confirm role="dialog" aria-modal="true" aria-label="Підтвердження дії">
      <div>${renderParcelConfirmation(kind, plot.name, action.costUah, balance)}</div></div>`;
    host.querySelector<HTMLElement>('[data-plot-confirm]')?.addEventListener('keydown', (event) => {
      if (event.key !== 'Tab') return;
      const buttons = [...host.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
      const first = buttons[0];
      const last = buttons.at(-1);
      if (event.shiftKey && document.activeElement === first && last) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last && first) {
        event.preventDefault();
        first.focus();
      }
    });
    host.querySelector<HTMLButtonElement>('[data-parcel-cancel]')?.addEventListener('click', () => { host.innerHTML = ''; button.focus(); });
    host.querySelector<HTMLButtonElement>('[data-parcel-confirm]')?.addEventListener('click', () => {
      host.innerHTML = '';
      options.issue?.({ commandKey: `plot-${kind}-${parcel.id}-${world.gameMinute}-${world.processedCommandKeys.length}`,
        commandType: kind === 'rent' ? 'RENT_PARCEL' : 'BUY_PARCEL', payload: { parcelId: parcel.id }, issuedAtGameMinute: world.gameMinute });
    });
    host.querySelector<HTMLButtonElement>('[data-parcel-confirm]')?.focus();
  }));
  if (field) bindPolyaPanel({
    root: panel, state, stateV40: world, selectedCropId: cropId, selectedFieldId: field.fieldId,
    onCropChange: (crop) => {
      options.issue?.({ commandKey: `plot-crop-${field.fieldId}-${world.gameMinute}-${world.processedCommandKeys.length}`,
        commandType: 'SELECT_CROP', payload: { fieldId: field.fieldId, cropId: crop }, issuedAtGameMinute: world.gameMinute });
    },
    onFieldSelect: () => {}, onMachineDialog: () => {}, onTabFocus: () => {},
    onOpenCropForecast: options.onOpenCropForecast, onOpenCycleSummary: options.onOpenCycleSummary,
    issue: (command) => { options.issue?.(command); },
  });
}
