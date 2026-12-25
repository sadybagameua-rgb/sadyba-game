import { describe, expect, it } from 'vitest';
import { dateForGameMinute } from '../../../core/calendar';
import { executeV40FieldOperation } from '../../../core/engineV40';
import { createInitialStateV40 } from '../../../core/initialStateV40';
import { migrateToV41, projectV41ForExecution, projectV41ToV39 } from '../../../core/saveV41Migration';
import { isRainBlocked, weatherForDate } from '../../../core/weather';
import { makeWorker } from '../../../testUtils/workerFixture';
import { selectFleet } from '../../selectors/fleet';
import { renderMachineWorkDialog, selectedWorkOperation, selectedWorkQuote } from './MachineWorkDialog';

function fixture() {
  const state = createInitialStateV40(20260301, 'UA-32');
  const field = state.fields[0]!;
  const day = Array.from({ length: 40 }, (_, index) => index + 4)
    .find((index) => !isRainBlocked(weatherForDate(state.seed, field.oblastId, dateForGameMinute(index * 1440))));
  if (day === undefined) throw new Error('DRY_SOWING_DAY_NOT_FOUND');
  state.gameMinute = day * 1440;
  state.calendarDate = dateForGameMinute(state.gameMinute);
  field.tenure = 'LEASED';
  field.leaseUntilMinute = 365 * 1440;
  field.tilled = true;
  field.moisturePct = 50;
  field.plannedCropId = 'C-03';
  state.machines = [
    { unitId: 'tractor-a', modelId: 'M-03', conditionPct: 100, engineHours: 0, hoursSinceTo250: 0 },
    { unitId: 'tractor-b', modelId: 'M-04', conditionPct: 100, engineHours: 0, hoursSinceTo250: 0 },
    { unitId: 'sower-a', modelId: 'M-15', conditionPct: 100, engineHours: 0, hoursSinceTo250: 0 },
    { unitId: 'sower-b', modelId: 'M-15', conditionPct: 100, engineHours: 0, hoursSinceTo250: 0 },
    { unitId: 'sprayer', modelId: 'M-17', conditionPct: 100, engineHours: 0, hoursSinceTo250: 0 },
    { unitId: 'fertilizer', modelId: 'M-18', conditionPct: 100, engineHours: 0, hoursSinceTo250: 0 },
    { unitId: 'trailer', modelId: 'M-20', conditionPct: 100, engineHours: 0, hoursSinceTo250: 0 },
  ];
  state.workers = [makeWorker({ workerId: 'operator', specialtyId: 'S-01' })];
  state.fuelStockLiters = 1000;
  state.inputs['SKU-02'] = { quantity: 100000, valueUah: 100000 };
  return migrateToV41(state);
}

describe('робота з вибраним знаряддям', () => {
  it('пропонує лише операції з каталогу', () => {
    const state = fixture();
    const selection = { tractorUnitId: 'tractor-b', implementUnitId: 'sower-b', fieldId: 'FIELD-01' };
    expect(selectedWorkOperation(state, selection)).toBe('SOW');
    expect(selectedWorkOperation(state, { ...selection, implementUnitId: 'sprayer' })).toBe('SPRAY');
    expect(selectedWorkOperation(state, { ...selection, implementUnitId: 'fertilizer' })).toBe('FERTILIZE');
    expect(selectedWorkOperation(state, { ...selection, implementUnitId: 'trailer' })).toBeNull();
    expect(renderMachineWorkDialog(state, selection)).toContain('Сівба');
  });

  it('запускає сівбу саме вибраним трактором і сівалкою', () => {
    const state = fixture();
    state.workers.push({ ...makeWorker({ workerId: 'other-operator', specialtyId: 'S-01' }), sickUntilMinute: null });
    const selection = { tractorUnitId: 'tractor-b', implementUnitId: 'sower-b', fieldId: 'FIELD-01' };
    const quote = selectedWorkQuote(state, selection);
    expect(quote?.ok).toBe(true);
    expect(quote?.machineUnitIds).toEqual(['tractor-b', 'sower-b']);
    const result = executeV40FieldOperation(projectV41ForExecution(state), {
      commandKey: 'sow-selected', commandType: 'SOW_CROP',
      payload: { ...selection, cropId: 'C-03', executor: 'OWN' }, issuedAtGameMinute: state.gameMinute,
    });
    expect(result.ok).toBe(true);
    expect(result.state.activeTasks[0]?.kind).toBe('SOWING');
    expect(result.state.activeTasks[0]).toMatchObject({ machineUnitIds: ['tractor-b', 'sower-b'] });
    const current = migrateToV41(result.state);
    const fleet = selectFleet(projectV41ToV39(current), current);
    expect(fleet.units.find((unit) => unit.unitId === 'tractor-b')).toMatchObject({
      status: 'working', operator: { workerId: 'operator' },
    });
    expect(fleet.units.find((unit) => unit.unitId === 'sower-b')?.status).toBe('working');
    expect(fleet.units.find((unit) => unit.unitId === 'tractor-a')?.status).toBe('idle');
  });

  it('не пропонує сівбу без вибраної культури', () => {
    const state = fixture();
    state.fields[0]!.plannedCropId = null;
    const selection = { tractorUnitId: 'tractor-b', implementUnitId: 'sower-b', fieldId: 'FIELD-01' };
    expect(selectedWorkQuote(state, selection)).toBeNull();
    expect(renderMachineWorkDialog(state, selection)).toContain('Спершу оберіть культуру на полі.');
  });

  it('пояснює несумісність великої борони з малим трактором', () => {
    const state = fixture();
    state.machines.push(
      { unitId: 'small-tractor', modelId: 'M-01', conditionPct: 100, engineHours: 0, hoursSinceTo250: 0, fault: null },
      { unitId: 'large-disc', modelId: 'M-13', conditionPct: 100, engineHours: 0, hoursSinceTo250: 0, fault: null },
    );
    const html = renderMachineWorkDialog(state, { tractorUnitId: 'small-tractor', implementUnitId: '', fieldId: '' });
    expect(html).toContain('<option value="large-disc" disabled>');
    expect(html).toContain('Потрібен трактор від 180 к.с.');
  });
});
