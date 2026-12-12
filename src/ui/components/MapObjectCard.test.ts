import { describe, expect, it } from 'vitest';
import { stateAtStep } from '../../testUtils/loopFixture';
import { renderMapObjectCard, selectMapObjectCard } from './MapObjectCard';
import { selectLoopStep, type LoopStepId } from '../selectors/loopStep';
import { weatherForDate, isRainBlocked } from '../../core/weather';

describe('картка поля на мапі', () => {
  it.each<LoopStepId>([
    'RENT', 'SOIL', 'CROP', 'INPUTS', 'TILL', 'FERTILIZE',
    'SOW', 'SPRAY', 'GROW', 'HARVEST', 'SELL', 'REVIEW',
  ])('повторює головну дію кроку %s без власної логіки', (stepId) => {
    const fixture = stateAtStep(stepId);
    const field = fixture.state.fields.find((item) => item.fieldId === 'FIELD-01')!;
    if (fixture.cropChoiceConfirmed && !field.cropId) field.plannedCropId = fixture.cropId;
    const card = selectMapObjectCard(fixture.state, 'FIELD-01');
    const html = renderMapObjectCard(card);
    expect(card.loopStep.id).toBe(stepId);
    const visibleText = html.replace(/<[^>]*>/g, ' ');
    expect(visibleText).not.toMatch(/\b(?:FIELD|CROP|SOIL|GROWING|WEATHER_BLOCKED|ASSUMPTION|C-0[38])\b/);
    expect(card.loopStep.primary).toEqual(selectLoopStep(
      fixture.state, card.cropId, 'FIELD-01', Boolean(field.plannedCropId),
    ).primary);
    if (card.loopStep.primary.code === 'WEATHER_BLOCKED') {
      expect(html).toContain('Дощ: робота можлива в сухий день');
      expect(html).toContain('data-map-object-primary disabled');
    } else {
      expect(html).toContain(card.loopStep.primary.label);
      expect(html.includes('data-map-object-primary')).toBe(true);
      expect(html.includes(' disabled')).toBe(!card.loopStep.primary.enabled);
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
    const html = renderMapObjectCard(selectMapObjectCard(fixture.state, 'FIELD-01'));
    expect(html).toContain('Дощ: робота можлива в сухий день');
    expect(html).toContain('data-map-object-primary disabled');
  });
});
