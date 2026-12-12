import type { WorldState, WorldStateV40 } from '../../../core/types';
import { formatGameDateTime, formatMoney } from '../../format';
import { escapeHtml } from '../../html';
import { renderCard } from '../../components';
import { renderButton } from '../../components';
import { selectFieldHistory } from '../../selectors/fieldHistory';
import { formatEventMessage } from '../../selectors/newsTicker';

function displayText(text: string): string {
  const sowing = /^Посів (C-03|C-08)$/.exec(text);
  if (sowing) return `Посів ${sowing[1] === 'C-03' ? 'ярого ячменю' : 'сої'}`;
  if (/^Продаж партії /.test(text)) return 'Продаж урожаю';
  return formatEventMessage(text);
}

export function renderFieldHistory(state: WorldState, fieldId: string, stateV40?: WorldStateV40): string {
  const history = selectFieldHistory(state, fieldId);
  const cycles = stateV40?.cycleHistory.filter((item) => item.fieldId === fieldId)
    .sort((a, b) => b.cycleNo - a.cycleNo) ?? [];
  const currentDay = Math.floor(state.gameMinute / 1440) * 1440;
  return `${history.length ? `<ol class="polya-history">${history.map((entry) => renderCard(`
    ${entry.gameMinute === null ? '<span>Час: —</span>' : `<time>${formatGameDateTime(state.calendarDate, entry.gameMinute - currentDay)}</time>`}
    <p>${escapeHtml(displayText(entry.text))}</p>
    ${entry.amountUah === null ? '' : `<strong>${entry.kind === 'EXPENSE' ? '−' : '+'}${formatMoney(entry.amountUah)}</strong>`}
  `, 'polya-state-card', 'li')).join('')}</ol>` : '<p>Записів ще немає</p>'}
  ${cycles.length ? `<section class="polya-cycle-history"><h2>Підсумки циклів</h2>${cycles.map((cycle) => renderButton({
    className: 'polya-machines-button',
    attributes: ` data-cycle-summary-field="${escapeHtml(cycle.fieldId)}" data-cycle-summary-no="${cycle.cycleNo}"`,
    content: `Цикл ${cycle.cycleNo} · ${cycle.cropId === 'C-08' ? 'Соя' : 'Ярий ячмінь'} · ${cycle.harvestedTons.toLocaleString('uk-UA')} т`,
  })).join('')}</section>` : ''}`;
}
