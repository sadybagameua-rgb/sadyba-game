import { describe, expect, it } from 'vitest';
import { createInitialState } from '../../../core/initialState';
import { createInitialStateV40 } from '../../../core/initialStateV40';
import { makeWorker } from '../../../testUtils/workerFixture';
import { selectAnimals, selectDevelopment, selectProcessing, selectStorage } from '../../selectors/sadyba';
import { renderHospodarstvoPanel } from './HospodarstvoPanel';
import { renderAnimals } from './renderAnimals';
import { renderDevelopment } from './renderDevelopment';
import { renderProcessing } from './renderProcessing';
import { renderStorage } from './renderStorage';

describe('шухляда «Господарство»', () => {
  it('показує план вводів і кнопки закупівлі на складі', () => {
    const html = renderHospodarstvoPanel(createInitialState(), 'sklad', 'C-08', 'half', createInitialStateV40());

    expect(html).toContain('Насіння, добрива, засоби захисту');
    expect(html).toContain('data-buy-input="SKU-05"');
    expect(html).toContain('data-buy-all-inputs');
    expect(html).not.toMatch(/ASSUMPTION|crops\.json|seedPriceUahPerTon/);
  });

  it('показує доступну шухляду без дублювання наступного кроку', () => {
    for (const sheetState of ['half', 'full'] as const) {
      const html = renderHospodarstvoPanel(createInitialState(), 'oglyad', 'C-03', sheetState);
      expect(html).toContain(`data-sheet-state="${sheetState}"`);
      expect(html).toContain('aria-labelledby="hospodarstvo-title"');
      expect(html).toContain('data-sheet-close="hospodarstvo"');
      expect(html).not.toContain('sadyba-goal-detail');
      expect(html).not.toContain('data-action="goal"');
    }
  });

  it('показує активну підвкладку й чотири реальні статистики в огляді', () => {
    const state = createInitialState();
    const html = renderHospodarstvoPanel(state, 'sklad', 'C-03', 'half');

    expect(html).toContain('href="#/mapa/hospodarstvo/sklad" aria-current="page"');
    expect(html).toContain('data-buy-fuel=');
    expect(html).not.toContain('Населення');

    const overview = renderHospodarstvoPanel(state, 'oglyad', 'C-03', 'half');
    expect(overview).toContain('Активні роботи');
    expect(overview).toContain('data-action="open-journal"');
    expect((overview.match(/class="stat-tile"/g) ?? []).length).toBe(4);
  });

  it('зберігає data-* команд кожної перенесеної дії', () => {
    const state = createInitialState();
    state.batches.push({
      batchId: 'B-GRAIN', skuCode: 'SKU-21', quantityTons: 2, reservedTons: 0.5,
      moisturePct: 14, qualityPct: 90, harvestedAtMinute: 0, expiresAtMinute: 10_000,
      storageId: 'ST-LOCAL',
    });
    state.batches.push({
      batchId: 'B-SOYA', skuCode: 'SKU-26', quantityTons: 1, reservedTons: 0,
      moisturePct: 14, qualityPct: 90, harvestedAtMinute: 0, expiresAtMinute: 10_000,
      storageId: 'ST-LOCAL',
    });
    state.eggBatches.push({ batchId: 'EGG-1', quantityThousands: 1, harvestedAtMinute: 0, expiresAtMinute: 10_000 });
    state.processedBatches.push({ batchId: 'OIL-1', skuCode: 'SKU-74', quantityTons: 1, createdAtMinute: 0 });

    const storage = renderStorage(selectStorage(state));
    for (const attr of ['data-buy-fuel=', 'data-sell=', 'data-sell-eggs=', 'data-sell-processed=']) {
      expect(storage).toContain(attr);
    }
    expect(storage).toContain('Ціна сьогодні');
    expect(storage).toContain('середня за 30 діб');

    state.poultryHouseOwned = true;
    state.animals.push({ batchId: 'HERD-1', animalId: 'A-07', heads: 10, healthPct: 100, ageDays: 140 });
    const animals = renderAnimals(selectAnimals(state));
    expect(animals).toContain('data-buy-layers=');
    expect(animals).toContain('data-buy-feed=');
    expect(animals).toContain('data-buy-water=');

    state.processingPlantOwned = true;
    state.workers.push(makeWorker({ workerId: 'W-OP', specialtyId: 'S-29', grade: 3, monthlySalaryUah: 24_000 }));
    expect(renderProcessing(selectProcessing(state))).toContain('data-process-soy=');

    state.developmentStage = 2;
    state.machines.push({ unitId: 'M-22-01', modelId: 'M-22', conditionPct: 100, engineHours: 0, hoursSinceTo250: 0 });
    state.workers.push(makeWorker({ workerId: 'W-DR', specialtyId: 'S-04', grade: 3, monthlySalaryUah: 24_000 }));
    expect(renderDevelopment(selectDevelopment(state))).toContain('data-deliver=');
    expect(renderDevelopment(selectDevelopment(state))).toContain('data-upgrade-stage=');
  });
});
