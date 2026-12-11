import { getCrop, getInput } from '../../data/catalog';
import { getField } from '../../core/fields';
import { fertilizerPlan, seedNeedKg, herbicideNeedL } from '../../core/agronomy';
import { quoteOperation } from '../../core/operations';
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
  welcome: { id: 'welcome', text: 'Я Степан Іванович, сорок років на землі. Почнімо з малого: орендуйте поле — я підкажу далі.', actionLabel: 'Орендувати', actionAttr: 'data-action="goal"' },
  soil: { id: 'soil', text: 'Не сійте наосліп. Аналіз ґрунту за 4 000 грн покаже, скільки добрив не треба купувати.', actionLabel: 'Здати ґрунт на аналіз', actionAttr: 'data-action="goal"' },
  crop: { id: 'crop', text: 'Порівняйте прогноз. Цього року соя вигідніша; ячмінь при такій оренді може піти в мінус.', actionLabel: 'Порівняти прогноз', actionAttr: 'data-action="goal"' },
  inputs: { id: 'inputs', text: 'Купіть насіння, добрива й гербіцид наперед — кнопка в картці рахує кількість за нормою.', actionLabel: 'Купити все за планом', actionAttr: 'data-action="goal"' },
  till: { id: 'till', text: 'Спершу культивація: розпушить ґрунт і знищить сходи бур’янів.', actionLabel: 'Культивувати', actionAttr: 'data-action="goal"' },
  window: { id: 'window', text: 'Соя любить теплий ґрунт — сіяти з 15 квітня. Поки чекаємо, підготуйте все: час іде сам, і поле не чекатиме.' },
  rain: { id: 'rain', text: 'По мокрому не їдьте — ущільните ґрунт. Перечекаймо до сухого дня.' },
  weeds: { id: 'weeds', text: 'Бур’яни пішли! Обприскайте зараз — пропустите, втратите чверть урожаю.', actionLabel: 'Обприскати', actionAttr: 'data-action="goal"' },
  drought: { id: 'drought', text: 'Суховій тягне вологу. Тут ми безсилі — зрошення буде пізніше. Тримаймося.' },
  frost: { id: 'frost', text: 'Приморозок прихопив сходи. Така наша земля — у прогнозі на наступний рік врахуємо.' },
  harvest: { id: 'harvest', text: 'Дозріло! Збирайте, поки не осипалось — після кінця вікна щодня втрачаємо.', actionLabel: 'Збирати', actionAttr: 'data-action="goal"' },
  sell: { id: 'sell', text: 'Ціна гуляє. Продати можна зараз або почекати — на «Базарі» видно графік.', actionLabel: 'На Базар', actionAttr: 'data-action="navigate" data-route="#/bazar"' },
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

export function selectAdviserTip(
  state: WorldStateV40,
  loopStep: AdviserLoopStep,
  selectedCropId: CropId = 'C-08',
): AdviserTip | null {
  if (!state.adviser.enabled) return null;
  const field = state.fields[0];
  if (!field) return null;
  let id: string | null = null;
  if (field.tenure === 'NONE') id = 'welcome';
  else if (!field.soilAnalyzed) id = 'soil';
  else if (!field.cropId && loopStep === 'CROP') id = 'crop';
  else if (!field.cropId && lacksInputs(state, selectedCropId)) id = 'inputs';
  else if (!field.tilled) id = 'till';
  else if (loopStep === 'SOW' && state.calendarDate.slice(5) < getCrop(selectedCropId).sowingWindow.start) id = 'window';
  else if (loopStep === 'SPRAY' && field.growth && !field.growth.weedsControlled && !field.growth.weedWindowMissed) id = 'weeds';
  else if (loopStep === 'HARVEST' && field.stage === 'READY') id = 'harvest';
  else if (loopStep === 'SELL' && state.batches.some((batch) => batch.quantityTons > batch.reservedTons)) id = 'sell';
  else if (state.cycleHistory.some((report) =>
    report.revenueUah - Object.values(report.costs).reduce((sum, amount) => sum + amount, 0) > 0)) id = 'expand';
  else if (state.eventLog.some((event) => event.includes('посух'))) id = 'drought';
  else if (state.eventLog.some((event) => event.includes('Заморозок'))) id = 'frost';
  else if (loopStep === 'TILL' && quoteOperation(state, field.fieldId, 'TILL', 'CONTRACTOR').code === 'WEATHER_BLOCKED') id = 'rain';
  if (!id || state.adviser.seenTipIds.includes(id)) return null;
  return TIPS[id] ?? null;
}
