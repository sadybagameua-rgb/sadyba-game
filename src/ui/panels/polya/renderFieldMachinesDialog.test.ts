import { expect, it } from 'vitest';
import { createInitialState } from '../../../core/initialState';
import { getMachine } from '../../../data/catalog';
import { renderFieldMachinesDialog } from './renderFieldMachinesDialog';
import { renderPolyaStage } from './PolyaPanel';

it('показує дані машини та залишає невідомі значення порожніми', () => {
  const state = createInitialState();
  state.machines.push({ unitId: 'unit', modelId: 'M-06', conditionPct: 100, engineHours: 0, hoursSinceTo250: 0 });
  state.activeTask = { taskId: 'task', kind: 'HARVEST', targetFieldId: 'FIELD-01', machineUnitId: 'unit', durationMinutes: 100, remainingMinutes: 42 };
  const dialog = renderFieldMachinesDialog(state, 'FIELD-01');
  expect(dialog).toContain('role="dialog" aria-modal="true"');
  expect(dialog).toContain(getMachine('M-06').name);
  expect(dialog).toContain('Оператор: —');
  expect(dialog).toContain('Пальне: —');
  expect(dialog).toContain('Виконано: 11,6 з 20 га');
  expect(dialog).toContain('Залишилось: 0,7 год');
  expect(dialog).toContain('aria-valuenow="58"');
  expect(renderPolyaStage(state)).toContain('>Техніка на полі (1)</button>');
  delete state.activeTask.machineUnitId;
  expect(renderPolyaStage(state)).toContain('disabled aria-disabled="true" aria-describedby="field-machines-reason">Техніка на полі (0)');
  expect(renderPolyaStage(state)).toContain('На цьому полі зараз немає техніки.');
});
