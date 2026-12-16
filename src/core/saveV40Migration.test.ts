import { describe, expect, it } from 'vitest';
import { assumptions } from './config';
import { soilSupply } from './agronomy';
import { selectFieldCatalog } from './data/fieldCatalog/selectFieldCatalog';
import { createInitialState } from './initialState';
import { mergeV39IntoV40, migrateToV40, projectV40ToV39 } from './saveV40Migration';

describe('міграція полів до v40', () => {
  it('зберігає посів, задачу, баланс і відновлює запаси проаналізованого ґрунту', () => {
    const old = createInitialState();
    old.gameMinute = 123;
    old.field = {
      ...old.field, leased: true, soilAnalyzed: true, cropId: 'C-08',
      stage: 'GROWING', progressPct: 60, growthRemainingMinutes: 456,
    };
    old.activeTask = {
      taskId: 'task-1', kind: 'SOWING', targetFieldId: 'FIELD-01',
      durationMinutes: 50, remainingMinutes: 12, machineUnitId: 'machine-1',
    };
    const migrated = migrateToV40(old);
    expect(migrated.schemaVersion).toBe(40);
    expect(migrated.balance).toEqual(old.balance);
    expect(migrated.fields[0]).toMatchObject({
      fieldId: 'FIELD-01', tenure: 'LEASED', leaseUntilMinute: 123 + assumptions.parcelRentTermGameMinutes,
      cropId: 'C-08', growthRemainingMinutes: 456,
      appliedNpk: { n: 40, p: 60, k: 60 },
      growth: { sownAtMinute: 123, weedsControlled: true, lastPhaseIndex: 3 },
    });
    expect(migrated.fields[0]!.npk.n).toBeGreaterThan(0);
    expect(migrated.activeTasks[0]).toMatchObject({ remainingMinutes: 12, executor: 'OWN' });
    expect(migrated.adviser.enabled).toBe(false);
  });

  it.each([false, true])('переносить ділянки, зберігає витрати та запаси (метадані: %s)', (metadata) => {
    const old = createInitialState();
    old.seed = 12345;
    const [first, second] = selectFieldCatalog(old);
    old.catalog.parcels[first!.id] = { mode: 'rented', since: 20 };
    old.catalog.parcels[second!.id] = { mode: 'owned', since: 30 };
    old.ledger.push({
      key: 'rent-first', minute: 20, kind: 'EXPENSE', currency: 'UAH', amount: 12_345,
      description: metadata ? 'Оренда: Поле 2 на рік' : `Оренда ділянки ${first!.id} на рік`,
      ...(metadata ? { targetFieldId: first!.id } : {}),
    });
    const migrated = migrateToV40(old);
    expect(migrated.fields).toHaveLength(3);
    expect(migrated.fields.find((field) => field.fieldId === first!.id)).toMatchObject({
      tenure: 'LEASED', leaseUntilMinute: 20 + assumptions.parcelRentTermGameMinutes,
    });
    expect(migrated.fields.find((field) => field.fieldId === second!.id)).toMatchObject({
      tenure: 'OWNED', leaseUntilMinute: null,
    });
    expect(migrated.fields.find((field) => field.fieldId === first!.id)?.cycle.costs.RENT).toBe(12_345);
    expect(migrated.fields.find((field) => field.fieldId === first!.id)!.npk)
      .toEqual(soilSupply(old.seed, first!.id));
    expect(migrated.fields.find((field) => field.fieldId === second!.id)!.npk)
      .toEqual(soilSupply(old.seed, second!.id));
    const extendedCatalog = structuredClone(old);
    extendedCatalog.gameMinute = 300;
    extendedCatalog.catalog.parcels[first!.id] = { mode: 'rented', since: 300 };
    const preservedLease = mergeV39IntoV40(migrated, extendedCatalog);
    expect(preservedLease.fields.find((field) => field.fieldId === first!.id)?.leaseUntilMinute)
      .toBe(20 + assumptions.parcelRentTermGameMinutes);
    old.catalog.parcels[first!.id] = { mode: 'owned', since: 0 };
    const purchased = mergeV39IntoV40(migrated, old);
    expect(purchased.fields.find((field) => field.fieldId === first!.id)).toMatchObject({
      tenure: 'OWNED', leaseUntilMinute: null, cycle: { costs: { RENT: 12_345 } },
    });
    migrated.inputs['SKU-02'].quantity = 10;
    expect(migrated.inputs['SKU-05'].quantity).toBe(0);
    expect(old.field.leased).toBe(false);
  });

  it('проєктує v40 для наявного UI та зберігає розширені дані після оновлення v39', () => {
    const old = createInitialState();
    old.field.leased = true;
    const current = migrateToV40(old);
    current.inputs['SKU-05'] = { quantity: 75, valueUah: 2400 };
    current.adviser.seenTipIds.push('welcome');

    const projection = projectV40ToV39(current);
    expect(projection.field.leased).toBe(true);
    expect(projection.field.fieldId).toBe('FIELD-01');
    const changed = structuredClone(projection);
    changed.balance.UAH -= 500;
    const merged = mergeV39IntoV40(current, changed);

    expect(merged.balance.UAH).toBe(changed.balance.UAH);
    expect(merged.inputs['SKU-05']).toEqual({ quantity: 75, valueUah: 2400 });
    expect(merged.adviser.seenTipIds).toContain('welcome');
    expect(merged.fields[0]?.tenure).toBe('LEASED');
  });

  it('під час оновлення v39 зберігає ріст, оренду та події v40-задачі', () => {
    const current = migrateToV40(createInitialState());
    const home = current.fields[0]!;
    home.cropId = 'C-08';
    home.growth = {
      sownAtMinute: 0, sumEtcMm: 18.2, sumEtaMm: 12.4, frostLossPct: 10, lateLossPct: 0,
      weedsControlled: false, weedWindowMissed: false, lastPhaseIndex: 2,
    };
    home.tenure = 'LEASED';
    home.leaseUntilMinute = 50_000;
    current.activeTasks.push({
      taskId: 'till-1', kind: 'TILL', targetFieldId: home.fieldId,
      durationMinutes: 60, remainingMinutes: 45, executor: 'CONTRACTOR',
    });
    current.scheduledEvents.push({
      eventId: 'EVENT-1-TASK-till-1', dueGameMinute: 45, priority: 1, sequence: 1,
      kind: 'TASK_COMPLETION', taskId: 'till-1',
    });
    current.nextScheduledEventSequence = 2;

    const changed = projectV40ToV39(current);
    changed.balance.UAH -= 500;
    const merged = mergeV39IntoV40(current, changed);

    expect(merged.fields[0]).toMatchObject({
      tenure: 'LEASED', leaseUntilMinute: 50_000, growth: home.growth,
    });
    expect(merged.activeTasks).toContainEqual(current.activeTasks[0]);
    expect(merged.scheduledEvents).toContainEqual(current.scheduledEvents[1]);
  });
});
