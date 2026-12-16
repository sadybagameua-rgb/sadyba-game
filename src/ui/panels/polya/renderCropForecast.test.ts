import { expect, it } from 'vitest';
import { createInitialStateV40 } from '../../../core/initialStateV40';
import { renderCropForecast } from './renderCropForecast';

it('порівнює ячмінь і сою у двох колонках з діями вибору', () => {
  const html = renderCropForecast(createInitialStateV40(), 'FIELD-01');

  expect(html).toContain('class="crop-forecast-grid"');
  expect(html).toContain('Ярий ячмінь');
  expect(html).toContain('Соя');
  expect(html).toContain('data-crop-choice="C-03"');
  expect(html).toContain('data-crop-choice="C-08"');
  expect(html).toContain('Прогноз прибутку');
  expect(html).not.toMatch(/ASSUMPTION|crops\.json|seedPriceUahPerTon|\d{4}-\d{2}-\d{2}/);
});
