import { getCrop, getInput } from '../../data/catalog';
import { getField } from '../../core/fields';
import { fertilizerPlan, seedNeedKg, herbicideNeedL } from '../../core/agronomy';
import { quoteOperation } from '../../core/operations';
import { selectCropForecast } from './cropForecast';
import type { CropId, WorldStateV40 } from '../../core/types';

export type AdviserLoopStep = 'RENT' | 'SOIL' | 'CROP' | 'INPUTS' | 'TILL' | 'FERTILIZE'
  | 'SOW' | 'SPRAY' | 'GROW' | 'HARVEST' | 'SELL' | 'REVIEW';

export interface AdviserTip {
  id: string;
  text: string;
  actionLabel?: string;
  actionAttr?: string;
}

const TIPS: Record<string, AdviserTip> = {
  welcome: { id: 'welcome', text: 'Я Степан Іванович, сорок років на землі. Почнімо з малого: орендуйте поле — я підкажу далі.', actionLabel: 'Орендувати', actionAttr: 'data-adviser-action="RENT"' },
  soil: { id: 'soil', text: 'Не сійте наосліп. Аналіз ґрунту за 4 000 грн покаже, скільки добрив не треба купувати.', actionLabel: 'Здати ґрунт на аналіз', actionAttr: 'data-adviser-action="SOIL"' },
  crop: { id: 'crop', text: 'Порівняйте прогноз. Цього року соя вигідніша; ячмінь при такій оренді може піти в мінус.' },
  inputs: { id: 'inputs', text: 'Купіть насіння, добрива й гербіцид наперед — кнопка в картці рахує кількість за нормою.' },
  till: { id: 'till', text: "Спершу культивація: розпушить ґрунт і знищить сходи бур'янів.", actionLabel: 'Культивувати', actionAttr: 'data-adviser-action="TILL"' },
  window: { id: 'window', text: 'Соя любить теплий ґрунт — сіяти з 15 квітня. Поки чекаємо, підготуйте все: час іде сам, і поле не чекатиме.' },
  rain: { id: 'rain', text: 'По мокрому не їдьте — ущільните ґрунт. Перечекаймо до сухого дня.' },
  weeds: { id: 'weeds', text: "Бур'яни пішли! Обприскайте зараз — пропустите, втратите чверть урожаю.", actionLabel: 'Обприскати', actionAttr: 'data-adviser-action="SPRAY"' },
  drought: { id: 'drought', text: 'Суховій тягне вологу. Тут ми безсилі — зрошення буде пізніше. Тримаймося.' },
  frost: { id: 'frost', text: 'Приморозок прихопив сходи. Така наша земля — у прогнозі на наступний рік врахуємо.' },
  harvest: { id: 'harvest', text: 'Дозріло! Збирайте, поки не осипалось — після кінця вікна щодня втрачаємо.', actionLabel: 'Збирати', actionAttr: 'data-adviser-action="HARVEST"' },
  sell: { id: 'sell', text: 'Ціна гуляє. Продати можна зараз або почекати — на «Базарі» видно графік.', actionLabel: 'На Базар', actionAttr: 'data-route="bazar"' },
  expand: { id: 'expand', text: 'Перший урожай у плюсі. Тепер — друге поле: земля годує того, хто її має більше.', actionLabel: 'Друге поле', actionAttr: 'data-action="goal"' },
};

function lacksInputs(state: WorldStateV40, cropId: CropId): boolean {
  const field = getField(state, 'FIELD-01');
  const seed = getCrop(cropId).seedSku;
  if (state.inputs[seed as keyof typeof state.inputs].quantity < seedNeedKg(field, cropId)) return true;
  if (fertilizerPlan(field, cropId).some((item) => state.inputs[item.inputId].quantity < item.totalKg)) return true;
  const herbicide = getInput('HERB-01');
  return state.inputs['HERB-01'].quantity < herbicideNeedL(field) && herbicide.ratePerHa !== undefined;
}

function positiveCycle(report: WorldStateV40['cycleHistory'][number]): boolean {
  return report.revenueUah - Object.values(report.costs).reduce((sum, amount) => sum + amount, 0) > 0;
}

export function selectAdviserTip(
  state: WorldStateV40,
  loopStep: AdviserLoopStep,
  selectedCropId: CropId = 'C-08',
): AdviserTip | null {
  if (!state.adviser.enabled) return null;
  const field = state.fields.find((item) => item.fieldId === 'FIELD-01') ?? state.fields[0];
  if (!field) return null;
  const candidates: AdviserTip[] = [];
  if (field.cropId && state.fields.filter((item) => item.tenure !== 'NONE').length < 2) {
    const secondCrop = getCrop(field.cropId === 'C-03' ? 'C-08' : 'C-03');
    const closed = state.calendarDate.slice(5) > secondCrop.sowingWindow.end;
    candidates.push({
      id: 'second-field',
      text: `Поки ${field.cropId === 'C-03' ? 'ячмінь' : 'соя'} росте — плануйте друге поле під ${field.cropId === 'C-03' ? 'сою' : 'ячмінь'}${closed ? ' на наступну весну: вікно цього року минуло.' : ': різні вікна сівби розділять роботи.'}`,
      actionLabel: 'Друге поле', actionAttr: 'data-todo-target="goal:second-field"',
    });
  }
  if (field.tenure === 'NONE') candidates.push(TIPS.welcome!);
  if (field.tenure !== 'NONE' && !field.soilAnalyzed) candidates.push(TIPS.soil!);
  if (field.soilAnalyzed && !field.cropId && loopStep === 'CROP') {
    const barleyForecast = selectCropForecast(state, field.fieldId, 'C-03');
    candidates.push({
      ...TIPS.crop!,
      text: barleyForecast.profitUah < 0
        ? 'Порівняйте прогноз. Цього року соя вигідніша; ячмінь при такій оренді може піти в мінус.'
        : 'Порівняйте прогноз. Цього року соя вигідніша.',
    });
  }
  if (loopStep === 'INPUTS' && lacksInputs(state, selectedCropId)) candidates.push(TIPS.inputs!);
  if (loopStep === 'TILL' && field.tenure !== 'NONE' && !field.tilled && !lacksInputs(state, selectedCropId)) {
    candidates.push(TIPS.till!);
  }
  if (loopStep === 'SOW' && field.tilled
    && state.calendarDate.slice(5) < getCrop(selectedCropId).sowingWindow.start) candidates.push(TIPS.window!);

  const blockedOperation = loopStep === 'TILL' ? 'TILL'
    : loopStep === 'FERTILIZE' ? 'FERTILIZE'
      : loopStep === 'SOW' ? 'SOW'
        : loopStep === 'SPRAY' ? 'SPRAY'
          : loopStep === 'HARVEST' ? 'HARVEST'
            : null;
  if (blockedOperation && quoteOperation(state, field.fieldId, blockedOperation, 'CONTRACTOR', selectedCropId).code === 'WEATHER_BLOCKED') {
    candidates.push(TIPS.rain!);
  }
  if (loopStep === 'SPRAY' && field.growth && !field.growth.weedsControlled && !field.growth.weedWindowMissed) {
    candidates.push(TIPS.weeds!);
  }
  if (state.eventLog.some((event) => event.includes('посух'))) candidates.push(TIPS.drought!);
  if ((field.growth?.frostLossPct ?? 0) > 0
    || state.eventLog.some((event) => event.includes('Заморозок'))) candidates.push(TIPS.frost!);
  if (loopStep === 'HARVEST' && field.stage === 'READY') candidates.push(TIPS.harvest!);
  if (loopStep === 'SELL' && state.batches.some((batch) => batch.quantityTons > batch.reservedTons)) candidates.push(TIPS.sell!);
  if (state.cycleHistory.some(positiveCycle)) candidates.push(TIPS.expand!);
  return candidates.find((tip) => !state.adviser.seenTipIds.includes(tip.id)) ?? null;
}
