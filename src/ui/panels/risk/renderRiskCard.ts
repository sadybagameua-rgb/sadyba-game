import { applyRiskOption } from '../../../core/risks';
import { fieldRiskPlan, pestData, riskDescription } from '../../../core/riskChoices';
import type { RiskEvent, WorldStateV41 } from '../../../core/types';
import { dateForGameMinute } from '../../../core/calendar';
import { escapeHtml } from '../../html';
import { renderButton } from '../../components';
import { formatGameDateTime, formatMoney } from '../../format';
import { explainRefusal } from '../../selectors/action';
import './risk.css';
import { selectAdviserEventTip } from '../../selectors/adviser';
import { projectV41ForExecution } from '../../../core/saveV41Migration';

export function renderRiskCard(state: WorldStateV41, risk: RiskEvent): string {
  const scouted = risk.kind !== 'PEST' || !state.fields.find((field) => field.fieldId === risk.targetId)?.cropId || pestData(state, risk).scouted;
  const options = risk.options.filter((option) => risk.kind !== 'PEST'
    || (scouted ? option.id !== 'scout' : option.id !== 'spray'));
  const deadline = risk.deadlineMinute === null ? '' : `До ${formatGameDateTime(dateForGameMinute(risk.deadlineMinute), risk.deadlineMinute % 1440)}, інакше — ${risk.options.find((option) => option.id === risk.defaultOptionId)!.label}.`;
  const title = { HAIL: 'Град', PEST: 'Огляд шкідників', MACHINE_FAULT: 'Поломка техніки', WORKER_ILL: 'Лікарняний', MARKET_NEWS: 'Новина ринку' }[risk.kind];
  const tip = selectAdviserEventTip(projectV41ForExecution(state), risk);
  return `<section class="risk-card" aria-labelledby="risk-title" data-risk-card="${escapeHtml(risk.eventId)}">
    <header><h2 id="risk-title">${title}</h2>${renderButton({ variant: 'secondary', attributes: ' data-risk-collapse aria-label="Згорнути рішення"', content: '×' })}</header>
    <p>${escapeHtml(riskDescription(state, risk))}</p><div class="risk-choices">${options.map((option) => {
      const result = applyRiskOption(state, risk.eventId, option.id);
      const availability = result.ok ? undefined : explainRefusal(result.code);
      const plan = ((risk.kind === 'HAIL' && ['foliar', 'replant'].includes(option.id)) || (risk.kind === 'PEST' && option.id === 'spray'))
        ? fieldRiskPlan(state, risk, option.id) : null;
      const cost = plan?.costUah ?? option.costUah;
      return renderButton({ attributes: ` data-risk-option="${escapeHtml(option.id)}" data-risk-event="${escapeHtml(risk.eventId)}"`,
        availability, reasonId: `risk-reason-${option.id}`, content: `${escapeHtml(option.label)}${cost > 0 ? ` · ${formatMoney(cost)}` : ''}` });
    }).join('')}</div><p class="risk-deadline">${escapeHtml(deadline)}</p>${tip ? `<aside><strong>Степан Іванович</strong><p>${escapeHtml(tip.text)}</p><details><summary class="ui-button ui-button--secondary">Чому?</summary><p>Чому: ${escapeHtml(tip.why)}</p><p>Без цього: ${escapeHtml(tip.ifNot)}</p></details>${renderButton({ attributes: ` data-risk-tip-seen="${escapeHtml(tip.id)}"`, content: 'Зрозумів' })}</aside>` : ''}</section>`;
}
