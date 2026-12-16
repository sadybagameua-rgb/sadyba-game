import { describe, expect, it } from 'vitest';
import { createInitialStateV40 } from '../../../core/initialStateV40';
import { getCrop, getRisk } from '../../../data/catalog';
import { formatGameDate, formatMoney, formatPricePerTon } from '../../format';
import { selectCropForecasts } from '../../selectors/cropForecast';
import { renderCropComparison } from './renderCropComparison';
import { escapeHtml } from '../../html';

describe('порівняння наступного циклу', () => {
  it('показує обидва каталожні вікна, витрати на гектар і виручку за сьогоднішніми цінами', () => {
    const state = createInitialStateV40();
    const field = state.fields[0]!;
    field.previousCropId = 'C-08';
    state.market.prices['C-03'] = 19001;
    state.market.prices['C-08'] = 31003;
    const html = renderCropComparison(state, field.fieldId);
    for (const forecast of selectCropForecasts(state, field.fieldId)) {
      const crop = getCrop(forecast.cropId);
      const price = state.market.prices[forecast.cropId];
      expect(html).toContain(formatGameDate(`2026-${crop.sowingWindow.start}`));
      expect(html).toContain(formatGameDate(`2026-${crop.sowingWindow.end}`));
      expect(html).toContain(formatMoney(forecast.costsUah / field.areaHa));
      expect(html).toContain(formatMoney(forecast.tons * price));
      expect(html).toContain(formatPricePerTon(forecast.costsUah / forecast.tons));
    }
    expect(html).toContain(`Попередня культура: ${getCrop('C-08').name}`);
    expect(html).toContain(getRisk('HAIL').name.toLowerCase());
    expect(html).toContain(getRisk('PEST_SOY').name.toLowerCase());
    expect(html).toContain(escapeHtml(getRisk('PEST_BARLEY').name.toLowerCase()));
    expect(html).not.toMatch(/PEST_|HAIL|\d+\s*%/);
  });

  it('після закриття вікна показує наступний рік і видиму причину заборони', () => {
    const state = createInitialStateV40();
    state.calendarDate = '2026-06-01';
    const html = renderCropComparison(state, state.fields[0]!.fieldId);
    expect(html).toContain(formatGameDate(`2027-${getCrop('C-03').sowingWindow.start}`));
    expect(html).toContain(formatGameDate(`2027-${getCrop('C-08').sowingWindow.start}`));
    expect(html).toContain('Вікно сівби цього року минуло');
    expect(html).toContain('aria-describedby=');
    expect(selectCropForecasts(state, state.fields[0]!.fieldId).every((forecast) => forecast.expectedHarvestDate.startsWith('2027-'))).toBe(true);
  });
});
