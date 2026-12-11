import { getCrop } from '../../data/catalog';
import { dateForGameMinute } from '../../core/calendar';
import { getField, taskForField } from '../../core/fields';
import { quoteOperation } from '../../core/operations';
import { selectCropForecast } from './cropForecast';
import type { Command, CropId, Executor, WorldStateV40 } from '../../core/types';

export type LoopStepId = 'RENT' | 'SOIL' | 'CROP' | 'INPUTS' | 'TILL' | 'FERTILIZE'
  | 'SOW' | 'SPRAY' | 'GROW' | 'HARVEST' | 'SELL' | 'REVIEW';
export interface LoopAction {
  label: string;
  attr: string;
  command?: Command;
  enabled: boolean;
  code: string | null;
  costText: string | null;
}
export interface NextEventHint { text: string; date: string; inDays: number }
export interface LoopStepView {
  id: LoopStepId;
  index: number;
  total: 12;
  title: string;
  detail: string;
  primary: LoopAction;
  secondary: LoopAction[];
  nextEvent: NextEventHint | null;
  fieldId: string;
}

const ORDER: LoopStepId[] = ['RENT', 'SOIL', 'CROP', 'INPUTS', 'TILL', 'FERTILIZE', 'SOW', 'SPRAY', 'GROW', 'HARVEST', 'SELL', 'REVIEW'];

function command(state: WorldStateV40, commandType: Command['commandType'], payload: Command['payload']): Command {
  return {
    commandKey: `loop-${commandType}-${state.gameMinute}-${state.processedCommandKeys.length}`,
    commandType,
    payload,
    issuedAtGameMinute: state.gameMinute,
  } as Command;
}

function eventHint(state: WorldStateV40, text: string, minute: number): NextEventHint {
  const date = dateForGameMinute(minute);
  return { text, date, inDays: Math.max(0, Math.ceil((minute - state.gameMinute) / 1440)) };
}

function executorFor(state: WorldStateV40, fieldId: string, operation: Parameters<typeof quoteOperation>[2], cropId: CropId): Executor {
  return quoteOperation(state, fieldId, operation, 'OWN', cropId).ok ? 'OWN' : 'CONTRACTOR';
}

export function selectLoopStep(
  state: WorldStateV40,
  selectedCropId: CropId,
  fieldId = 'FIELD-01',
): LoopStepView {
  const field = getField(state, fieldId);
  const task = taskForField(state, fieldId);
  let id: LoopStepId;
  if (field.tenure === 'NONE') id = 'RENT';
  else if (!field.soilAnalyzed) id = 'SOIL';
  else if (field.stage === 'READY' || field.stage === 'HARVESTING') id = 'HARVEST';
  else if (field.stage === 'GROWING') id = field.growth?.weedsControlled ? 'GROW' : 'SPRAY';
  else if (field.stage === 'SOWN') id = 'GROW';
  else if (field.stage === 'FALLOW' && !field.cropId
    && state.inputs[selectedCropId === 'C-03' ? 'SKU-02' : 'SKU-05']?.quantity === 0) id = 'CROP';
  else if (field.stage === 'FALLOW' && !field.tilled) id = 'TILL';
  else if (field.stage === 'FALLOW' && field.appliedNpk.n === 0 && field.appliedNpk.p === 0 && field.appliedNpk.k === 0) id = 'FERTILIZE';
  else id = 'SOW';

  const index = ORDER.indexOf(id) + 1;
  const crop = getCrop(selectedCropId);
  const isBusy = Boolean(task);
  let title = '';
  let detail = '';
  let primary: LoopAction = { label: 'Продовжити', attr: 'data-action="goal"', enabled: false, code: null, costText: null };
  let secondary: LoopAction[] = [];
  let nextEvent: NextEventHint | null = null;
  if (id === 'RENT') {
    title = 'Орендуйте перше поле';
    const rent = Math.round(field.areaHa * 13_000);
    primary = { label: `Орендувати · ${rent.toLocaleString('uk-UA')} ₴`, attr: 'data-action="goal"', command: command(state, 'RENT_FIELD', { fieldId: 'FIELD-01' }), enabled: state.balance.UAH >= rent, code: state.balance.UAH >= rent ? null : 'INSUFFICIENT_FUNDS', costText: `${rent} ₴` };
  } else if (id === 'SOIL') {
    title = 'Перевірте ґрунт';
    primary = { label: 'Здати ґрунт на аналіз · 4 000 ₴', attr: 'data-action="goal"', command: command(state, 'ANALYZE_SOIL', { fieldId: 'FIELD-01' }), enabled: !isBusy && state.balance.UAH >= 4_000, code: isBusy ? 'FIELD_BUSY' : null, costText: '4 000 ₴' };
    secondary = [{ label: 'Пропустити аналіз', attr: 'data-loop-skip-soil', enabled: true, code: null, costText: null }];
  } else if (id === 'CROP') {
    const forecast = selectCropForecast(state, fieldId, selectedCropId);
    title = 'Оберіть культуру';
    primary = { label: `Обрати ${selectedCropId === 'C-08' ? 'сою' : 'ячмінь'} · ${forecast.profitUah.toLocaleString('uk-UA')} ₴ (прогноз)`, attr: 'data-crop-choice', enabled: true, code: null, costText: null };
  } else if (id === 'TILL' || id === 'FERTILIZE' || id === 'SOW' || id === 'SPRAY' || id === 'HARVEST') {
    const operation = id;
    const executor = executorFor(state, fieldId, operation, selectedCropId);
    const quote = quoteOperation(state, fieldId, operation, executor, selectedCropId);
    title = { TILL: 'Підготуйте ґрунт', FERTILIZE: 'Внесіть добрива', SOW: 'Посійте', SPRAY: 'Захистіть посіви', HARVEST: 'Зберіть урожай' }[id];
    detail = quote.code === 'WEATHER_BLOCKED' ? 'Дощ: робота можлива в сухий день' : '';
    primary = {
      label: `${executor === 'OWN' ? 'Власна техніка' : 'Підрядник'} · ${executor === 'OWN' ? `${quote.fuelLiters} л` : `${Math.round(quote.feeUah).toLocaleString('uk-UA')} ₴`}`,
      attr: 'data-action="goal"',
      command: id === 'SOW'
        ? command(state, 'SOW_CROP', { fieldId: 'FIELD-01', cropId: selectedCropId })
        : id === 'HARVEST' ? command(state, 'HARVEST_FIELD', { fieldId: 'FIELD-01' })
          : undefined,
      enabled: !isBusy && quote.ok,
      code: isBusy ? 'FIELD_BUSY' : quote.code,
      costText: executor === 'OWN' ? `${quote.fuelLiters} л` : `${quote.feeUah} ₴`,
    };
    if (!quote.ok && quote.code === 'WEATHER_BLOCKED') nextEvent = eventHint(state, 'Наступна суха доба', state.gameMinute + 1440);
    if (id === 'SOW' && state.calendarDate.slice(5) < crop.sowingWindow.start) {
      const target = Date.parse(`${state.calendarDate.slice(0, 4)}-${crop.sowingWindow.start}T00:00:00Z`);
      const inDays = Math.max(0, Math.ceil((target - Date.parse(`${state.calendarDate}T00:00:00Z`)) / 86_400_000));
      nextEvent = eventHint(state, `Вікно сівби ${crop.name}`, state.gameMinute + inDays * 1440);
      primary.enabled = false;
      primary.code = 'OUTSIDE_SOWING_WINDOW';
    }
  } else if (id === 'GROW') {
    title = 'Посіви ростуть';
    detail = `${crop.name} · ${field.progressPct.toFixed(1)} %`;
    const minutes = Math.max(0, field.growthRemainingMinutes);
    nextEvent = eventHint(state, `Дозрівання ${crop.name}`, state.gameMinute + minutes);
  } else if (id === 'SELL') {
    title = 'Продайте врожай';
    primary = { label: 'Продати врожай', attr: 'data-action="goal"', enabled: false, code: 'NO_BATCH', costText: null };
  } else {
    title = 'Підсумок циклу';
    primary = { label: 'Відкрити підсумок', attr: 'data-cycle-summary', enabled: true, code: null, costText: null };
  }
  if (task) detail = `${task.kind} · ${Math.round(100 * (task.durationMinutes - task.remainingMinutes) / task.durationMinutes)} % · ще ${Math.ceil(task.remainingMinutes / 60)} год`;
  return { id, index, total: 12, title, detail, primary, secondary, nextEvent, fieldId };
}
