import { getField } from '../../core/fields';
import type { WorldStateV40 } from '../../core/types';
import { escapeHtml } from '../html';
import { selectFieldAgronomy, type FieldAgronomyView } from '../selectors/fieldAgronomy';
import { selectFieldVisualState, type FieldVisualState } from '../selectors/fieldVisual';
import { selectLoopStep, type LoopStepView } from '../selectors/loopStep';
import { renderButton } from './Button';
import { explainRefusal } from '../selectors/action';
import { formatHa, formatNumber, formatTons } from '../format';
import { dateForGameMinute } from '../../core/calendar';
import { formatGameDateTime } from '../format';

export interface MapObjectCardModel {
  visual: FieldVisualState;
  agronomy: FieldAgronomyView | null;
  loopStep: LoopStepView;
  cropId: 'C-03' | 'C-08';
  causes?: { text: string; route?: string; label?: string }[];
}

export function selectMapObjectCard(state: WorldStateV40, fieldId: string): MapObjectCardModel {
  const field = getField(state, fieldId);
  const cropId = field.plannedCropId ?? field.cropId ?? 'C-03';
  const causes = (state.riskEvents ?? []).filter((risk) => risk.targetId === fieldId && risk.resolvedOptionId === null).map((risk) => ({
    text: `${risk.kind === 'HAIL' ? `Град пошкодив ${formatNumber(risk.severityPct)} % посіву` : 'Можливі шкідники — огляньте поле'}${risk.deadlineMinute !== null
      ? ` — вирішіть до ${formatGameDateTime(dateForGameMinute(risk.deadlineMinute), risk.deadlineMinute % 1440)}` : ''}.`,
    route: `#/mapa?risk=${encodeURIComponent(risk.eventId)}`, label: risk.kind === 'HAIL' ? 'Вирішити' : 'Оглянути',
  }));
  const visual = selectFieldVisualState(state, fieldId);
  if (visual.alerts.machineFault) causes.push({ text: 'Техніка зламана — потрібен ремонт або підрядник.', route: '#/tekhnika', label: 'Ремонтувати' });
  if (visual.alerts.weeds) causes.push({ text: 'Бур’яни проросли — перевірте вікно обробки в картці поля.', route: '#/polya', label: 'Обприскати' });
  return {
    visual, causes,
    agronomy: selectFieldAgronomy(state, fieldId),
    loopStep: selectLoopStep(state, cropId, fieldId, Boolean(field.plannedCropId)),
    cropId,
  };
}

function alertText(visual: FieldVisualState, agronomy: FieldAgronomyView | null): string[] {
  const alerts: string[] = [];
  if (visual.alerts.hail) alerts.push('Град: потрібне рішення щодо пошкоджених посівів.');
  if (visual.alerts.pests) alerts.push('Можливі шкідники: спочатку огляньте поле.');
  if (visual.alerts.machineFault) alerts.push('Поломка техніки: роботу призупинено до ремонту або передачі підряднику.');
  if (visual.alerts.drought) alerts.push('Посуха: нестача вологи знижує врожайність.');
  if (visual.alerts.weeds) alerts.push(agronomy?.weeds === 'вікно пропущено'
    ? 'Вікно захисту від бур’янів пропущено.' : 'Відкрите вікно захисту від бур’янів.');
  if (visual.alerts.frost) alerts.push(`Заморозки: втрати врожаю ${Math.max(0, 100 - (agronomy?.frostPct ?? 100))} %.`);
  if (visual.alerts.leaseExpiring) alerts.push('Строк оренди незабаром завершується.');
  if (visual.alerts.harvestReady) alerts.push('Урожай готовий до збирання.');
  return alerts;
}

export function renderMapObjectCard(model: MapObjectCardModel): string {
  const { visual, agronomy, loopStep } = model;
  const alerts = alertText(visual, agronomy);
  const status = alerts.length ? `${visual.status} · ${alerts[0]}` : visual.status;
  const details = [
    agronomy ? `Фаза: ${agronomy.phase.name}` : `Площа: ${formatHa(visual.areaHa)}`,
    agronomy ? `Вода: ${formatNumber(agronomy.water.mm)} мм · ${agronomy.water.status}` : null,
    agronomy ? `Очікуваний урожай: ${formatTons(agronomy.expectedTons)}` : null,
    ...alerts.slice(1),
  ].filter((line): line is string => Boolean(line)).slice(0, 3);
  const weatherBlocked = loopStep.primary.code === 'WEATHER_BLOCKED';
  return `<section class="mapa-object-card" data-map-object-card="${escapeHtml(visual.fieldId)}" aria-label="${escapeHtml(visual.title)}">
    <header class="mapa-object-card-header"><h2>${escapeHtml(visual.title)}</h2>
      <button class="ui-button ui-button--secondary mapa-object-card-close" type="button" data-map-object-close aria-label="Закрити картку">×</button>
    </header>
    <div class="mapa-object-card-body">
    <p class="mapa-object-card-status">${escapeHtml(status)}</p>
    <ul>${details.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul>
    ${(model.causes ?? []).map((cause) => `<p>${escapeHtml(cause.text)} ${cause.route ? `<a class="ui-button ui-button--secondary" data-map-cause href="${escapeHtml(cause.route)}">${escapeHtml(cause.label ?? 'Розглянути')}</a>` : ''}</p>`).join('')}
    ${weatherBlocked ? '<p class="mapa-object-card-weather">Дощ: робота можлива в сухий день</p>' : ''}
    ${renderButton({
      className: 'mapa-control mapa-object-card-open',
      attributes: ` data-map-open-field="${escapeHtml(visual.fieldId)}"`,
      content: 'Відкрити поле',
    })}
    </div>
    <footer class="mapa-object-card-footer">${renderButton({
      variant: 'primary',
      className: 'mapa-control mapa-object-card-primary',
      attributes: ' data-map-object-primary',
      availability: loopStep.primary.enabled && !weatherBlocked ? undefined : explainRefusal(loopStep.primary.code ?? 'FIELD_BUSY'),
      reasonId: 'map-object-primary-reason',
      content: escapeHtml(loopStep.primary.label),
    })}</footer>
  </section>`;
}
