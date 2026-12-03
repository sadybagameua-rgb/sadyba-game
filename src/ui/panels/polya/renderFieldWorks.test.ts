import { expect, it } from 'vitest';
import { createInitialState } from '../../../core/initialState';
import { formatMoney } from '../../format';
import { messageForCode } from '../../messageForCode';
import { selectFieldWorks } from '../../selectors/fieldWorks';
import { renderPolyaPanel } from './PolyaPanel';

it('показує перед діями витрати й ті самі причини, що issue()', () => {
  const state = createInitialState();
  const html = renderPolyaPanel(state, '#/polya/roboty');
  for (const work of selectFieldWorks(state, 'FIELD-01', 'C-03')) {
    expect(html).toContain(`data-field-work="${work.type}"`);
    expect(html).toContain(formatMoney(work.costs.moneyUah));
    if (work.refusalCode) {
      expect(html).toContain(`disabled aria-describedby="reason-${work.type}"`);
      expect(html).toContain(messageForCode(work.refusalCode));
    }
  }
  expect(html).toContain('>Посіяти</button>');
  expect(html).toContain('Ядро не надає даних для цієї операції');
  expect(html).not.toContain('role="progressbar"');
});

it('використовує обрану культуру й прогрес задачі, показує повідомлення відмови', () => {
  const state = createInitialState();
  state.activeTask = { taskId: 'task', kind: 'SOWING', durationMinutes: 100, remainingMinutes: 42, targetFieldId: 'FIELD-01' };
  const html = renderPolyaPanel(state, '#/polya/roboty', 'FIELD-01', { selectedCropId: 'C-08', notice: messageForCode('WEATHER_BLOCKED') });
  expect(html).toContain('<option value="C-08" selected>Соя</option>');
  expect(html).toContain('Посів · 58 %');
  expect(html).toContain('До завершення: 0,7 год');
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
