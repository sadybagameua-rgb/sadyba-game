import { getCrop, getInput } from '../../data/catalog';
import { getField } from '../../core/fields';
import { fertilizerPlan, seedNeedKg, herbicideNeedL } from '../../core/agronomy';
import { quoteOperation } from '../../core/operations';
import { selectCropForecast } from './cropForecast';
import type { CropId, RiskEvent, WorldStateV40 } from '../../core/types';
import { assumptions } from '../../core/config';
import { moodLevel } from '../../core/mood';
import { formatMoney } from '../format';

export type AdviserLoopStep = 'RENT' | 'SOIL' | 'CROP' | 'INPUTS' | 'TILL' | 'FERTILIZE'
  | 'SOW' | 'SPRAY' | 'GROW' | 'HARVEST' | 'SELL' | 'REVIEW';

export interface AdviserTip {
  id: string;
  text: string;
  why: string;
  ifNot: string;
  actionLabel?: string;
  actionAttr?: string;
}

export const TIPS: Record<string, AdviserTip> = {
  welcome: { id: 'welcome', text: 'Я Степан Іванович, сорок років на землі. Почнімо з малого: орендуйте поле — я підкажу далі.', why: 'Оренда дає право обробляти поле.', ifNot: 'Без оренди роботи цього поля недоступні.', actionLabel: 'Орендувати', actionAttr: 'data-adviser-action="RENT"' },
  soil: { id: 'soil', text: `Не сійте наосліп. Аналіз ґрунту за ${formatMoney(assumptions.soilAnalysisCostUah)} покаже, скільки добрив не треба купувати.`, why: 'Аналіз показує запас живлення для розрахунку добрив.', ifNot: 'Без аналізу план закупівлі використовує повну норму.', actionLabel: 'Здати ґрунт на аналіз', actionAttr: 'data-adviser-action="SOIL"' },
  crop: { id: 'crop', text: 'Порівняйте прогноз. Цього року соя вигідніша; ячмінь при такій оренді може піти в мінус.', why: 'Культури мають різні норми, витрати й вікна сівби.', ifNot: 'Без порівняння легко обрати дорожчий цикл.' },
  inputs: { id: 'inputs', text: 'Купіть насіння, добрива й гербіцид наперед — кнопка в картці рахує кількість за нормою.', why: 'Матеріали потрібні до початку відповідної роботи.', ifNot: 'Роботу не можна розпочати без потрібного залишку на складі.' },
  till: { id: 'till', text: "Спершу культивація: розпушить ґрунт і знищить сходи бур'янів.", why: 'Підготовлений ґрунт — умова початку сівби.', ifNot: 'Без культивації посіяти не можна.', actionLabel: 'Культивувати', actionAttr: 'data-adviser-action="TILL"' },
  window: { id: 'window', text: 'Соя любить теплий ґрунт — сіяти з 15 квітня. Поки чекаємо, підготуйте все: час іде сам, і поле не чекатиме.', why: 'Сівба дозволена лише у вікні культури з каталогу.', ifNot: 'Пропущене вікно відкладе сівбу до наступного сезону.' },
  rain: { id: 'rain', text: 'По мокрому не їдьте — ущільните ґрунт. Перечекаймо до сухого дня.', why: 'Дощ або надмірна вологість блокують польову роботу.', ifNot: 'Рушій не дозволить почати роботу до придатної погоди.' },
  weeds: { id: 'weeds', text: "Бур'яни пішли! Обприскайте зараз — пропустите, втратите чверть урожаю.", why: 'Обробка має встигнути у вікно захисту культури.', ifNot: `Бур'яни можуть забрати ${assumptions.weedYieldLossPct} % урожаю.`, actionLabel: 'Обприскати', actionAttr: 'data-adviser-action="SPRAY"' },
  drought: { id: 'drought', text: 'Суховій тягне вологу. Тут ми безсилі — зрошення буде пізніше. Тримаймося.', why: 'Дефіцит вологи зменшує водний множник урожайності.', ifNot: 'Нестача вологи забере частину врожаю; зрошення ще недоступне.' },
  frost: { id: 'frost', text: 'Приморозок прихопив сходи. Така наша земля — у прогнозі на наступний рік врахуємо.', why: 'Заморозок пошкоджує посіви за порогом температури культури.', ifNot: 'Пошкодження вже враховано в очікуваному врожаї.' },
  harvest: { id: 'harvest', text: 'Дозріло! Збирайте, поки не осипалось — після кінця вікна щодня втрачаємо.', why: 'Після вікна збирання накопичуються втрати.', ifNot: 'Запізнення зменшить кількість урожаю на складі.', actionLabel: 'Збирати', actionAttr: 'data-adviser-action="HARVEST"' },
  sell: { id: 'sell', text: 'Ціна гуляє. Продати можна зараз або почекати — на «Базарі» видно графік.', why: 'Продаж перетворює урожай на кошти для наступних робіт.', ifNot: 'Кошти залишаться у запасах; ціна може як зрости, так і знизитися.', actionLabel: 'На Базар', actionAttr: 'data-route="bazar"' },
  expand: { id: 'expand', text: 'Перший урожай у плюсі. Тепер — друге поле: земля годує того, хто її має більше.', why: 'Друге поле дозволяє рознести культури й пікові роботи.', ifNot: 'Розширення можна відкласти: штрафу чи втрати нагороди немає.', actionLabel: 'Друге поле', actionAttr: 'data-action="goal"' },
};

export function selectAdviserEventTip(state: WorldStateV40, risk: RiskEvent): AdviserTip | null {
  const id = `risk:${risk.eventId}`;
  if (!state.adviser.enabled || state.adviser.seenTipIds.includes(id)) return null;
  const words = {
    HAIL: { text: 'Град — біда, але не кінець. Якщо вікно сівби ще відкрите, пересів може окупитися — порівняйте ціни.',
      why: 'Вікно сівби визначає, чи можна почати культуру заново.', ifNot: `Без рішення залишаться втрати до ${Math.max(0, risk.severityPct).toLocaleString('uk-UA')} % урожаю.` },
    PEST: { text: 'Не прискайте наосліп: огляньте поле. Нижче порогу шкідливості обробка не окупиться.',
      why: 'Огляд відкриває щільність для порівняння з порогом.', ifNot: 'Вище порогу необроблені шкідники зменшать урожай.' },
    MACHINE_FAULT: { text: 'Техніка ламається, коли пропускаєш ТО. Підрядник дорожчий, але поле не чекатиме.',
      why: 'Поломка зупиняє власну роботу до ремонту або передачі.', ifNot: 'Без ремонту чи підрядника задача стоятиме.' },
    WORKER_ILL: { text: 'Людина захворіла — не женіть її. Роботу поля може взяти підрядник.',
      why: 'Хворий працівник не може бути оператором.', ifNot: 'Його задачі чекатимуть одужання або заміни.' },
    MARKET_NEWS: { text: 'Новина — не наказ. Подивіться графік за 90 днів, перш ніж продавати.',
      why: 'Новина тимчасово змінює ціну, але не гарантує вигідного продажу.', ifNot: 'Шок поступово зникне; майбутній напрям ціни невідомий.' },
  }[risk.kind];
  return { id, ...words, actionLabel: 'Розглянути', actionAttr: `data-adviser-risk="${risk.eventId}"` };
}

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
  for (const risk of [...(state.riskEvents ?? [])].sort((a, b) => b.createdAtMinute - a.createdAtMinute)) {
    const tip = selectAdviserEventTip(state, risk);
    if (tip) candidates.push(tip);
  }
  for (const unit of state.machines.filter((unit) => unit.hoursSinceTo250 > assumptions.to250IntervalEngineHours)) {
    candidates.push({ id: `overdue:${unit.unitId}:${Math.round((unit.engineHours - unit.hoursSinceTo250) * 1000)}`,
      text: 'ТО прострочене. Порівняйте ціну обслуговування з ризиком простою.',
      why: 'Прострочене ТО підвищує знос і ймовірність поломки.', ifNot: 'Машина швидше зношуватиметься й може зупинити роботу.' });
  }
  for (const worker of state.workers) {
    if (worker.notice) candidates.push({ id: `notice:${worker.workerId}:${worker.notice.untilMinute}`,
      text: 'Людина попередила про звільнення. Перевірте оплату й навантаження, поки є час.',
      why: 'Попередження має строк; причину ще можна усунути.', ifNot: 'Після строку незайнятий працівник може піти.' });
    if (moodLevel(worker.moodPct) === 'critical') candidates.push({ id: `critical:${worker.workerId}`,
      text: 'Настрій оператора критичний. Перевірте оплату й дайте відпочинок.',
      why: 'Критичний настрій знижує темп роботи й підвищує ризик поломки.', ifNot: 'Роботи триватимуть довше; працівник може попросити підвищення або піти.' });
  }
  if (field.cropId && state.fields.filter((item) => item.tenure !== 'NONE').length < 2) {
    const secondCrop = getCrop(field.cropId === 'C-03' ? 'C-08' : 'C-03');
    const closed = state.calendarDate.slice(5) > secondCrop.sowingWindow.end;
    candidates.push({
      id: 'second-field',
      why: 'Різні вікна культур розділяють пікові польові роботи.',
      ifNot: 'Розширення можна відкласти; штрафу за це немає.',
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
