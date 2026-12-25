import { expect, it } from 'vitest';
import { createInitialState } from '../../../core/initialState';
import { createInitialStateV40 } from '../../../core/initialStateV40';
import { formatMoney } from '../../format';
import { messageForCode } from '../../messageForCode';
import { selectFieldWorksV40 } from '../../selectors/fieldWorks';
import { renderPolyaPanel } from './PolyaPanel';

it('показує шість робіт і аналіз ґрунту з обома виконавцями та причинами відмови', () => {
  const state = createInitialState();
  const stateV40 = createInitialStateV40();
  const html = renderPolyaPanel(state, '#/polya/roboty', 'FIELD-01', { stateV40 });
  for (const work of selectFieldWorksV40(stateV40, 'FIELD-01', 'C-03')) {
    expect(html).toContain(`<h2>${work.label}</h2>`);
    for (const executor of work.executors) {
      expect(html).toContain(`data-field-op="${work.operation}" data-executor="${executor.executor}" data-field-id="FIELD-01"`);
      if (executor.refusalCode) {
        expect(html).toContain(`disabled aria-disabled="true" aria-describedby="reason-FIELD-01-${work.operation}-${executor.executor}"`);
        expect(html).toContain(messageForCode(executor.refusalCode));
      }
    }
  }
  expect(html).toContain(formatMoney(4_000));
  expect(html).toContain('data-open-crop-forecast');
  expect(selectFieldWorksV40(stateV40, 'FIELD-01', 'C-03')).toHaveLength(7);
  expect(html).not.toContain('role="progressbar"');
  expect(html.replace(/<[^>]*>/g, ' ')).not.toMatch(/NO_IMPLEMENT|ALREADY_TILLED|\bHARVEST\b|\d{4}-\d{2}-\d{2}/);
});

it('використовує обрану культуру й прогрес задачі, показує повідомлення відмови', () => {
  const state = createInitialState();
  state.activeTask = { taskId: 'task', kind: 'SOWING', durationMinutes: 100, remainingMinutes: 42, targetFieldId: 'FIELD-01' };
  const html = renderPolyaPanel(state, '#/polya/roboty', 'FIELD-01', { selectedCropId: 'C-08', notice: messageForCode('WEATHER_BLOCKED') });
  expect(html).toContain('<option value="C-08" selected>Соя</option>');
  expect(html).toContain('Посів · 58 %');
  expect(html).toContain('До завершення: 42 хв');
  expect(html).toContain(`role="status">${messageForCode('WEATHER_BLOCKED')}`);
  expect(html).toContain('>Поза вікном</p>');
});

it('показує лише інформаційний бейдж без штрафу', () => {
  const state = createInitialState();
  state.calendarDate = '2026-05-01';
  const html = renderPolyaPanel(state, '#/polya/roboty', 'FIELD-01', { selectedCropId: 'C-08' });
  expect(html).toContain('>У вікні сівби</p>');
  expect(html).not.toContain('25 %');
  expect(html).not.toContain('штраф');
});
