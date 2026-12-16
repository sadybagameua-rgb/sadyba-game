import { expect, it } from 'vitest';
import { createInitialStateV40 } from '../../../core/initialStateV40';
import type { CycleReport } from '../../../core/types';
import { selectCycleReport } from '../../selectors/cycleReport';
import { selectNextExpansion } from '../../selectors/nextExpansion';
import { renderCycleSummary } from './renderCycleSummary';

const report: CycleReport = {
  fieldId: 'FIELD-01',
  cycleNo: 1,
  cropId: 'C-08',
  areaHa: 20,
  sownAtMinute: 60,
  harvestedAtMinute: 120,
  costs: { RENT: 100, SOIL: 200, SEED: 300, FERTILIZER: 400, HERBICIDE: 500, SERVICES: 600, FUEL: 0 },
  harvestedTons: 48,
  soldTons: 48,
  revenueUah: 1_000_000,
  factors: { water: 0.95, nutrients: 1, weeds: 1, frost: 1, late: 1 },
};

it('показує всі категорії витрат і позитивний прибуток у підсумку', () => {
  const state = createInitialStateV40();
  state.cycleHistory.push(report);
  const view = selectCycleReport(state, 'FIELD-01', 1);
  if (!view) throw new Error('CYCLE_REPORT_MISSING');
  const html = renderCycleSummary(view, selectNextExpansion(state));

  expect(html).toContain('Урожай 2026 · Соя · 20 га');
  expect(html).toContain('Прибуток');
  expect(html).toContain('class="is-positive"');
  expect(html.indexOf('data-sheet-close="cycle-summary"'))
    .toBeLessThan(html.indexOf('class="ui-button ui-button--secondary sheet-scrim"'));
  for (const label of ['Оренда', 'Аналіз ґрунту', 'Насіння', 'Добрива', 'Захист рослин', 'Послуги', 'Пальне']) {
    expect(html).toContain(label);
  }
});

it('показує ідентифікатор та керування другого поля в підсумку', () => {
  const state = createInitialStateV40();
  state.cycleHistory.push(report);
  const view = selectCycleReport(state, 'FIELD-01', 1);
  if (!view) throw new Error('CYCLE_REPORT_MISSING');
  const html = renderCycleSummary(view, selectNextExpansion(state));

  expect(html).toContain('data-expansion="SECOND_FIELD"');
  expect(html).toContain('data-expansion-map=');
});
