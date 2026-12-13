import { describe, expect, it } from 'vitest';
import { createStaffedState } from '../../testUtils/staffingFixture';
import { createInitialState } from '../../core/initialState';
import { executeCommand } from '../../core/engine';
import { messageForCode } from '../messageForCode';
import { explainRefusal } from './action';
import { selectFleet, selectMachineOffers } from './fleet';

describe('селектор парку', () => {
  it('показує ширину й виведену швидкість лише за наявності даних', () => {
    const offers = selectMachineOffers(createInitialState()).flatMap((group) => group.offers);
    expect(offers.find((offer) => offer.machineId === 'M-13')?.facts).toEqual(expect.arrayContaining([
      { label: 'Ширина захвату', value: '6 м' },
      { label: 'Робоча швидкість', value: '9,2 км/год' },
    ]));
    expect(offers.find((offer) => offer.machineId === 'M-11')?.facts.some((fact) =>
      fact.label === 'Ширина захвату' || fact.label === 'Робоча швидкість')).toBe(false);
  });
  it('має 6 груп і 30 пропозицій з доступністю за коштами', () => {
    const fresh = createInitialState();
    fresh.balance.UAH = 1_000_000;
    const groups = selectMachineOffers(fresh);
    expect(groups).toHaveLength(6);
    expect(groups.reduce((sum, group) => sum + group.offers.length, 0)).toBe(30);
    for (const offer of groups.flatMap((group) => group.offers)) {
      expect(offer.buy.enabled).toBe(offer.priceUah <= fresh.balance.UAH);
      expect(offer.buy.reason).toBe(offer.priceUah <= fresh.balance.UAH ? null : explainRefusal('INSUFFICIENT_FUNDS').reason);
    }
  });

  it('показує операторів, ремонт, факти й агрегатування', () => {
    const state = createStaffedState();
    const fleet = selectFleet(state);
    expect(fleet.units.find((item) => item.unitId === 'M-06-01')?.operator?.workerId).toBe('WORKER-S-02-1');
    expect(fleet.units.find((item) => item.unitId === 'M-02-01')?.operator?.workerId).toBe('WORKER-S-01-3');
    expect(fleet.units.find((item) => item.unitId === 'M-06-01')?.actions.repair.reason).toBe(messageForCode('MACHINE_REPAIR_NOT_NEEDED'));
    expect(selectFleet(state).units.find((item) => item.unitId === 'M-22-01')?.facts).toEqual(expect.arrayContaining([
      { label: 'Пальне', value: '24 л/100 км' }, { label: 'Вантаж', value: '20 т' },
    ]));
    expect(selectFleet(state).units.find((item) => item.unitId === 'M-01-01')?.facts.some((fact) => fact.value.includes('л/100 км'))).not.toBe(true);

    const withImplement = executeCommand(state, { commandKey: 'buy-m11', commandType: 'BUY_MACHINE', payload: { machineId: 'M-11' }, issuedAtGameMinute: state.gameMinute }).state;
    expect(selectFleet(withImplement).units.find((item) => item.unitId === 'M-11-01')?.hitch).toEqual({
      compatible: [], note: 'Потрібен трактор ≥ 150 к.с.',
    });
    const withTractor = executeCommand(withImplement, { commandKey: 'buy-m03', commandType: 'BUY_MACHINE', payload: { machineId: 'M-03' }, issuedAtGameMinute: withImplement.gameMinute }).state;
    expect(selectFleet(withTractor).units.find((item) => item.unitId === 'M-11-01')?.hitch.compatible).toEqual(['M-03-01']);
  });
});
