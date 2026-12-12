import { describe, expect, it } from 'vitest';
import { stateAtStep } from '../../../../testUtils/loopFixture';
import { renderPlotFieldOverview, renderPlotPrimary } from './PlotScreen';
import { selectLoopStep, type LoopStepId } from '../../../selectors/loopStep';
import { weatherForDate, isRainBlocked } from '../../../../core/weather';

describe('вкладка поля на мапі', () => {
  it.each<LoopStepId>([
    'RENT', 'SOIL', 'CROP', 'INPUTS', 'TILL', 'FERTILIZE',
    'SOW', 'SPRAY', 'GROW', 'HARVEST', 'SELL', 'REVIEW',
  ])('повторює головну дію кроку %s без власної логіки', (stepId) => {
    const fixture = stateAtStep(stepId);
    const field = fixture.state.fields.find((item) => item.fieldId === 'FIELD-01')!;
    if (fixture.cropChoiceConfirmed && !field.cropId) field.plannedCropId = fixture.cropId;
    const crop = field.plannedCropId ?? field.cropId ?? 'C-03';
    const step = selectLoopStep(fixture.state, crop, 'FIELD-01', Boolean(field.plannedCropId));
    const html = renderPlotPrimary(fixture.state, 'FIELD-01') + renderPlotFieldOverview(fixture.state, 'FIELD-01');
    expect(step.id).toBe(stepId);
    const visibleText = html.replace(/<[^>]*>/g, ' ');
    expect(visibleText).not.toMatch(/\b(?:FIELD|CROP|SOIL|GROWING|WEATHER_BLOCKED|ASSUMPTION|C-0[38])\b/);
    if (step.primary.code === 'WEATHER_BLOCKED') {
      expect(html).toContain('Дощ: робота можлива в сухий день');
      expect(html).toContain('data-plot-primary disabled');
      expect(html).toContain('plot-primary-reason');
    } else {
      expect(html).toContain(step.primary.label);
      expect(html.includes('data-plot-primary')).toBe(true);
      expect(renderPlotPrimary(fixture.state, 'FIELD-01').includes(' disabled')).toBe(!step.primary.enabled);
    }
  });

  it('показує зрозуміле пояснення замість недоступної дії в дощ', () => {
    const fixture = stateAtStep('TILL');
    const field = fixture.state.fields[0]!;
    field.plannedCropId = fixture.cropId;
    let rainyDate: string | null = null;
    for (let offset = 0; offset < 730 && !rainyDate; offset += 1) {
      const date = new Date(Date.parse(`${fixture.state.calendarDate}T00:00:00Z`) + offset * 86_400_000)
        .toISOString().slice(0, 10);
      if (isRainBlocked(weatherForDate(fixture.state.seed, field.oblastId, date))) rainyDate = date;
    }
    if (!rainyDate) throw new Error('RAINY_DAY_NOT_FOUND');
    fixture.state.calendarDate = rainyDate;
    const html = renderPlotPrimary(fixture.state, 'FIELD-01');
    expect(html).toContain('Дощ: робота можлива в сухий день');
    expect(html).toContain('plot-primary-reason');
    expect(html).toContain('data-plot-primary disabled');
  });
});
