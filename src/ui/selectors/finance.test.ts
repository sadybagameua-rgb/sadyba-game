import { describe, expect, it } from 'vitest';
import { createInitialStateV40 } from '../../core/initialStateV40';
import { migrateToV41, projectV41ForExecution } from '../../core/saveV41Migration';
import { selectCashFlow, selectFieldEconomics, selectOperationCostComparison } from './finance';
import { quoteOperation } from '../../core/operations';
import { dispatchV40 } from '../../core/dispatchV40';
import { marketPrice } from '../../core/market';
import { executeV41TimeCommand } from '../../core/engineV41';
import { uniform01 } from '../../core/random';
import { getRisk } from '../../data/catalog';
import { makeWorker } from '../../testUtils/workerFixture';
import { selectMoneyTodo } from './todoSources';
import { dateForGameMinute } from '../../core/calendar';
import { isRainBlocked, weatherForDate } from '../../core/weather';

describe('гроші з фактичних даних', () => {
  it('включає доставку між останньою північчю й кінцем горизонту', () => {
    const state = migrateToV41(createInitialStateV40());
    state.gameMinute = 60;
    state.activeTasks = [{ taskId: 'delivery', kind: 'DELIVERY', durationMinutes: 1440, remainingMinutes: 1440,
      batchId: 'grain', quantityTons: 5, routeId: 'RT-01', salePriceUahPerTon: 8000,
      truckUnitId: 'truck', operationHours: 24 }];
    expect(selectCashFlow(state, 1).receipts).toEqual([{ id: 'delivery', minute: 1500,
      amountUah: 40_000, label: 'Доставка за погодженою ціною' }]);
  });
  it('ділить саме витрати поточного циклу на площу й очікуваний урожай з ризиками', () => {
    const state = createInitialStateV40();
    const field = state.fields[0]!;
    field.plannedCropId = 'C-03';
    field.cycle.costs.SEED = 12_000;
    field.cycle.costs.SERVICES = 8_000;
    field.riskLossPct = 18;
    const result = selectFieldEconomics(state, field.fieldId);
    expect(result.costsUah).toBe(20_000);
    expect(result.costUahPerHa).toBe(20_000 / field.areaHa);
    expect(result.breakEvenUahPerTon).toBe(20_000 / result.expectedTons);
    expect(result.priceUahPerTon).toBe(marketPrice(state, 'C-03'));
    expect(selectFieldEconomics(state, field.fieldId).costsUah).toBe(result.costsUah);
  });

  it.each(['TILL', 'SOW', 'HARVEST'] as const)('пальне для %s має точний паритет із власною роботою рушія', (operation) => {
    const state = createInitialStateV40();
    state.fields[0]!.tenure = 'OWNED';
    state.fields[0]!.leaseUntilMinute = null;
    const day = Array.from({ length: 366 }, (_, day) => day).find((day) => dateForGameMinute(day * 1440).slice(5) === '05-10')!;
    state.gameMinute = day * 1440;
    state.calendarDate = dateForGameMinute(state.gameMinute);
    state.seed = Array.from({ length: 1000 }, (_, seed) => seed).find((seed) =>
      !isRainBlocked(weatherForDate(seed, state.fields[0]!.oblastId, state.calendarDate)))!;
    state.fields[0]!.plannedCropId = 'C-08';
    state.inputs['SKU-05'].quantity = 10_000;
    if (operation === 'SOW') state.fields[0]!.tilled = true;
    if (operation === 'HARVEST') Object.assign(state.fields[0]!, { cropId: 'C-08', stage: 'READY', progressPct: 100 });
    state.fuelStockLiters = 1000;
    state.machines = [
      { unitId: 'tractor', modelId: 'M-03', conditionPct: 100, engineHours: 0, hoursSinceTo250: 0 },
      { unitId: 'implement', modelId: 'M-14', conditionPct: 100, engineHours: 0, hoursSinceTo250: 0 },
      { unitId: 'sower', modelId: 'M-15', conditionPct: 100, engineHours: 0, hoursSinceTo250: 0 },
      { unitId: 'combine', modelId: 'M-06', conditionPct: 100, engineHours: 0, hoursSinceTo250: 0 },
    ];
    state.workers = [makeWorker({ workerId: 'operator', specialtyId: 'S-01' }), makeWorker({ workerId: 'harvester', specialtyId: 'S-02' })];
    const quote = quoteOperation(state, state.fields[0]!.fieldId, operation, 'OWN', 'C-08');
    const comparison = selectOperationCostComparison(state, state.fields[0]!.fieldId, operation);
    expect(comparison.fuelUah).toBe(Number((quote.fuelLiters * marketPrice(state, 'SKU-55')).toFixed(2)));
    expect(quote.ok).toBe(true);
    {
      const header = { commandKey: 'own', issuedAtGameMinute: state.gameMinute };
      const payload = { fieldId: state.fields[0]!.fieldId, executor: 'OWN' as const };
      const result = dispatchV40(state, operation === 'SOW' ? { ...header, commandType: 'SOW_CROP', payload: { ...payload, cropId: 'C-08' } }
        : { ...header, commandType: operation === 'TILL' ? 'TILL_FIELD' : 'HARVEST_FIELD', payload });
      expect(result.ok).toBe(true);
      expect(result.state.fields[0]!.cycle.costs.FUEL).toBe(comparison.fuelUah);
    }
    expect(comparison.detail).toContain('орієнтовно');
    for (const operation of ['TILL', 'SOW', 'HARVEST'] as const) {
      expect(selectOperationCostComparison(state, state.fields[0]!.fieldId, operation).contractorUah)
        .toBe(quoteOperation(state, state.fields[0]!.fieldId, operation, 'CONTRACTOR').feeUah);
    }
  });

  it('за 56 діб відомі платежі збігаються з фактичним ledger; оренда не списується автоматично', () => {
    const state = migrateToV41(createInitialStateV40());
    const worker = { ...makeWorker({ workerId: 'worker', specialtyId: 'S-01', monthlySalaryUah: 60_000 }), sickUntilMinute: null };
    state.workers = [worker];
    const seed = Array.from({ length: 2000 }, (_, seed) => seed).find((seed) =>
      Array.from({ length: 56 }, (_, index) => index + 1).every((day) =>
        uniform01(`${seed}:ill:${worker.workerId}:${day}`) >= getRisk('WORKER_ILL').dailyChance.value));
    if (seed === undefined) throw new Error('HEALTHY_SEED_MISSING');
    state.seed = seed;
    state.fields[0]!.tenure = 'LEASED';
    state.fields[0]!.leaseUntilMinute = 10 * 1440;
    const before = structuredClone(state);
    const flow = selectCashFlow(state, 56);
    expect(state).toEqual(before);
    const result = executeV41TimeCommand(state, { commandKey: '56days', commandType: 'ADVANCE_TIME',
      payload: { minutes: 56 * 1440 }, issuedAtGameMinute: 0 });
    expect(result.ok).toBe(true);
    const actual = result.state.ledger.filter((entry) => entry.kind === 'EXPENSE' && entry.key.startsWith('PAYROLL-'))
      .reduce((sum, entry) => sum + entry.amount, 0);
    expect(flow.payments.reduce((sum, payment) => sum + payment.paidUah, 0)).toBe(actual);
    expect(flow.minimumCashUah).toBe(result.state.balance.UAH);
    expect(flow.optional.some((payment) => payment.id.startsWith('renew:'))).toBe(true);
    expect(flow.payments.some((payment) => payment.id.startsWith('renew:'))).toBe(false);
    expect(projectV41ForExecution(state).fields[0]!.cycle.costs.RENT).toBe(0);
  });

  it('показує дефіцит, а не додає продажі складу до гарантованої каси', () => {
    const state = migrateToV41(createInitialStateV40());
    state.payrollArrearsUah = 10_000;
    state.balance.UAH = 0;
    expect(selectMoneyTodo(state)[0]!.detail).toContain('відкладіть роботу');
    const flow = selectCashFlow(state);
    expect(flow.inventoryUah).toBe(0);
    expect(flow.minimumCashUah).toBeLessThan(0);
  });
});
