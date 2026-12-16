import { describe, expect, it } from 'vitest';
import { createInitialStateV40 } from '../../core/initialStateV40';
import { dateForGameMinute } from '../../core/calendar';
import { migrateToV41, projectV41ToV40 } from '../../core/saveV41Migration';
import { makeWorker } from '../../testUtils/workerFixture';
import { stateAtStep } from '../../testUtils/loopFixture';
import { selectLoopStep, type LoopStepId } from './loopStep';
import { selectTodo } from './todo';
import { selectFieldTodo, selectGoalTodo, selectMachineTodo, selectMarketTodo, selectMoneyTodo, selectRiskTodo, selectWeeklyTodo, selectWorkerTodo } from './todoSources';

const initial = () => migrateToV41(createInitialStateV40());

describe('черга справ', () => {
  it.each<LoopStepId>(['RENT', 'SOIL', 'CROP', 'INPUTS', 'TILL', 'FERTILIZE', 'SOW', 'SPRAY', 'GROW', 'HARVEST', 'SELL', 'REVIEW'])(
    'зберігає команди й доступність кроку %s', (id) => {
      const fixture = stateAtStep(id);
      const state = migrateToV41(fixture.state);
      const field = state.fields[0]!;
      if (fixture.cropChoiceConfirmed && !field.cropId) field.plannedCropId = fixture.cropId;
      const step = selectLoopStep(projectV41ToV40(state), field.plannedCropId ?? field.cropId ?? 'C-03', field.fieldId, Boolean(field.plannedCropId));
      const item = selectFieldTodo(state).find((todo) => todo.mapTarget?.fieldId === field.fieldId);
      if (!step.primary.enabled) expect(item).toBeUndefined();
      else {
        expect(item?.primary.commands).toEqual(step.primary.commands ?? (step.primary.command ? [step.primary.command] : undefined));
        expect(item?.primary.label).toBe(step.primary.label);
      }
    },
  );

  it('показує справи всіх полів, а не лише вибраного', () => {
    const state = initial();
    state.fields.push({ ...structuredClone(state.fields[0]!), fieldId: 'FIELD-02' });
    expect(selectFieldTodo(state).map((item) => item.mapTarget?.fieldId)).toEqual(['FIELD-01', 'FIELD-02']);
  });

  it('ризик має строк рішення та ціль мапи; вирішений зникає', () => {
    const state = initial();
    state.riskEvents.push({ eventId: 'hail', kind: 'HAIL', createdAtMinute: 0, deadlineMinute: 720,
      targetId: 'FIELD-01', severityPct: 15, defaultOptionId: 'wait', resolvedOptionId: null, resolvedAtMinute: null,
      options: [{ id: 'wait', label: 'Зачекати', costUah: 0 }, { id: 'feed', label: 'Підживити', costUah: 100 }] });
    expect(selectRiskTodo(state)[0]).toMatchObject({ urgency: 'NOW', mapTarget: { fieldId: 'FIELD-01' } });
    expect(selectTodo(state)[0]?.kind).toBe('RISK');
    state.riskEvents[0]!.resolvedOptionId = 'wait';
    expect(selectRiskTodo(state)).toEqual([]);
  });

  it('показує ТО від 225 мотогодин і несправність', () => {
    const state = initial();
    state.machines.push({ unitId: 'UNIT-1', modelId: 'M-06', conditionPct: 90, engineHours: 225, hoursSinceTo250: 225, fault: null });
    expect(selectMachineTodo(state)[0]?.title).toContain('ТО-250 скоро');
    state.machines[0]!.fault = { sinceMinute: 0, repairDays: 2, repairCostUah: 1000, taskId: null };
    expect(selectMachineTodo(state)[0]?.id).toBe('fault:UNIT-1');
  });

  it('люди: попередження й хвороба без здорової заміни', () => {
    const state = initial();
    const worker = makeWorker({ workerId: 'WRK-1', specialtyId: 'S-01' });
    state.workers.push({ ...worker, sickUntilMinute: 1440, notice: { untilMinute: 2880, reason: 'PAY' } });
    expect(selectWorkerTodo(state).map((item) => item.id)).toEqual(['notice:WRK-1', 'ill:WRK-1']);
    state.workers.push({ ...worker, workerId: 'WRK-2', sickUntilMinute: null });
    expect(selectWorkerTodo(state).some((item) => item.id === 'ill:WRK-1')).toBe(false);
  });

  it('ринок показує сигнал лише після досягнення порога', () => {
    const state = initial();
    state.priceAlerts.push({ marketId: 'C-08', targetUahPerTon: 1, direction: 'ABOVE', createdAtMinute: 0 });
    expect(selectMarketTodo(state)[0]?.kind).toBe('MARKET');
    state.priceAlerts[0]!.targetUahPerTon = Number.MAX_SAFE_INTEGER;
    expect(selectMarketTodo(state)).toEqual([]);
  });

  it('довга ціль з’являється після початку вирощування', () => {
    const state = initial();
    expect(selectGoalTodo(state)).toEqual([]);
    state.fields[0]!.cropId = 'C-03';
    expect(selectGoalTodo(state)[0]?.kind).toBe('GOAL');
  });

  it('після сівби першого поля пропонує оренду й план другої культури, а не чекає врожаю', () => {
    const state = initial();
    const field = state.fields[0]!;
    expect(selectGoalTodo(state).find((item) => item.id === 'goal:second-field')).toBeUndefined();
    field.tenure = 'LEASED';
    field.leaseUntilMinute = state.gameMinute + 365 * 1440;
    field.cropId = 'C-03';
    field.stage = 'SOWN';
    const goal = selectGoalTodo(state).find((item) => item.id === 'goal:second-field');
    expect(goal?.title).toContain('соя');
    expect(goal?.primary.commands?.map((command) => command.commandType)).toEqual(['RENT_PARCEL', 'SELECT_CROP']);
    expect(goal?.primary.commands?.[1]?.payload).toMatchObject({ cropId: 'C-08' });
    expect(goal?.mapTarget?.fieldId).toBeTruthy();
    expect(selectTodo(state).some((item) => item.id === goal?.id)).toBe(true);
    state.fields.push({ ...structuredClone(field), fieldId: goal!.mapTarget!.fieldId!, cropId: null });
    expect(selectGoalTodo(state).find((item) => item.id === 'goal:second-field')).toBeUndefined();
  });

  it('гроші рахують тільки зарплату в межах 14 діб і заборгованість', () => {
    const state = initial();
    state.workers.push({ ...makeWorker({ workerId: 'WRK-1', specialtyId: 'S-01', monthlySalaryUah: 30_000 }), sickUntilMinute: null });
    state.balance.UAH = 0;
    expect(selectMoneyTodo(state)).toEqual([]);
    state.gameMinute = 20 * 1440;
    state.calendarDate = dateForGameMinute(state.gameMinute);
    expect(selectMoneyTodo(state)[0]?.kind).toBe('MONEY');
  });

  it('підсумки беруть збережені позначки й черга має максимум 6 справ', () => {
    const state = initial();
    state.gameMinute = 14 * 1440;
    state.calendarDate = dateForGameMinute(state.gameMinute);
    state.pendingReturnReport = { fromMinute: 0, toMinute: state.gameMinute };
    expect(selectWeeklyTodo(state)).toHaveLength(2);
    for (let index = 2; index <= 10; index += 1) state.fields.push({ ...structuredClone(state.fields[0]!), fieldId: `FIELD-${index}` });
    expect(selectTodo(state)).toHaveLength(6);
    expect(selectTodo(state)).toEqual(selectTodo(state));
  });
});
