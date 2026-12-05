import { executeCommand } from '../core/engine';
import { assumptions } from '../core/config';
import { createInitialState } from '../core/initialState';
import type { WorldState } from '../core/types';

export function createStaffedState(): WorldState {
  let state = createInitialState(42, 'UA-05');
  state.seasonComplete = true;
  state.field.previousCropId = 'C-03';
  state.ledger.push({
    key: 'TEST-GRANT',
    minute: state.gameMinute,
    kind: 'INCOME',
    currency: 'UAH',
    amount: 20_000_000,
    description: 'Тестова сума',
  });
  state.processedCommandKeys.push('TEST-GRANT');
  state.balance.UAH = assumptions.startBalanceUah + 20_000_000;

  for (const machineId of ['M-06', 'M-22', 'M-02'] as const) {
    const result = executeCommand(state, {
      commandKey: `fixture-buy-${machineId}`,
      commandType: 'BUY_MACHINE',
      payload: { machineId },
      issuedAtGameMinute: state.gameMinute,
    });
    if (!result.ok) throw new Error(`FIXTURE_BUY_FAILED:${machineId}:${result.code}`);
    state = result.state;
  }
  for (const [specialtyId, grade] of [['S-02', 3], ['S-04', 3], ['S-01', 3]] as const) {
    const result = executeCommand(state, {
      commandKey: `fixture-hire-${specialtyId}`,
      commandType: 'HIRE_WORKER',
      payload: { specialtyId, grade },
      issuedAtGameMinute: state.gameMinute,
    });
    if (!result.ok) throw new Error(`FIXTURE_HIRE_FAILED:${specialtyId}:${result.code}`);
    state = result.state;
  }
  const advanced = executeCommand(state, {
    commandKey: 'fixture-advance',
    commandType: 'ADVANCE_TIME',
    payload: { minutes: 20_160 },
    issuedAtGameMinute: state.gameMinute,
  });
  if (!advanced.ok) throw new Error(`FIXTURE_ADVANCE_FAILED:${advanced.code}`);
  return advanced.state;
}
