import { getCrop, getInput, getRisk } from '../data/catalog';
import { fieldLabel } from './fields';
import { quoteOperation } from './operations';
import { projectV41ForExecution } from './saveV41Migration';
import { uniform01 } from './random';
import { marketName } from './market';
import type { CommandV40, CropId, RiskEvent, WorldStateV41 } from './types';

export function pestData(state: WorldStateV41, risk: RiskEvent) {
  const field = state.fields.find((field) => field.fieldId === risk.targetId);
  if (!field?.cropId) throw new Error('PEST_CROP_MISSING');
  const data = getRisk(field.cropId === 'C-03' ? 'PEST_BARLEY' : 'PEST_SOY');
  const [low, high] = data.threshold.value;
  const [min, max] = data.densityThresholdMultiplier.value;
  const density = Number((low * min + (high * max - low * min) * uniform01(`${state.seed}:density:${risk.eventId}`)).toFixed(1));
  return { data, density, low, high, scouted: field.pestScoutedAtMinute !== null
    && field.pestScoutedAtMinute >= risk.createdAtMinute };
}

export function marketNewsTopic(seed: number, dayIndex: number): number {
  return Math.floor(uniform01(`${seed}:news-topic:${dayIndex}`) * getRisk('MARKET_NEWS').topics.length);
}

export function marketNewsDescription(seed: number, risk: RiskEvent): string {
  const day = Math.floor(risk.createdAtMinute / 1440);
  const cropId = risk.targetId === 'C-03' ? 'C-03' : 'C-08';
  return `Новина: ${getRisk('MARKET_NEWS').topics[marketNewsTopic(seed, day)]} · ${marketName(cropId)}. Тимчасова зміна ціни ${risk.severityPct > 0 ? '+' : ''}${risk.severityPct.toLocaleString('uk-UA')} %.`;
}

export function riskDescription(state: WorldStateV41, risk: RiskEvent): string {
  const field = state.fields.find((field) => field.fieldId === risk.targetId);
  const label = field ? fieldLabel(state, field) : '';
  if (risk.kind === 'HAIL') return `Град пошкодив посіви · ${label}: ризик втрати ${risk.severityPct.toLocaleString('uk-UA')} % урожаю.`;
  if (risk.kind === 'PEST') {
    if (!field?.cropId) return `Огляд шкідників · ${label}: посів уже завершено.`;
    const pest = pestData(state, risk);
    return pest.scouted ? `${label} · ${pest.data.name}: щільність ${pest.density.toLocaleString('uk-UA')} · поріг ${pest.low.toLocaleString('uk-UA')}–${pest.high.toLocaleString('uk-UA')}.`
      : `Огляньте ${label}: можливі шкідники. Щільність стане відома після двогодинного огляду.`;
  }
  if (risk.kind === 'MARKET_NEWS') {
    return marketNewsDescription(state.seed, risk);
  }
  if (risk.kind === 'MACHINE_FAULT') return 'Техніка зламалася: роботу призупинено. Можна ремонтувати або доробити підрядником.';
  return 'Працівник захворів: його робота стоїть. Можна залучити підрядника або найняти заміну.';
}

export function fieldRiskPlan(current: WorldStateV41, risk: RiskEvent, optionId: string) {
  const state = structuredClone(current);
  const field = state.fields.find((field) => field.fieldId === risk.targetId);
  const reject = (code: string) => ({ code, state, commands: [] as CommandV40[], costUah: 0 });
  if (!field?.cropId) return reject('FIELD_NOT_AVAILABLE');
  const cropId: CropId = field.cropId;
  if (optionId === 'replant') {
    const window = getCrop(cropId).sowingWindow;
    const date = state.calendarDate.slice(5);
    if (date < window.start || date > window.end) return reject('OUTSIDE_SOWING_WINDOW');
    field.cropId = null;
    field.stage = 'FALLOW';
    field.progressPct = 0;
    field.growthRemainingMinutes = 0;
    field.growth = null;
    field.tilled = true;
    field.riskLossPct = 0;
    field.pestScoutedAtMinute = null;
  }
  const operation = optionId === 'replant' ? 'SOW' : optionId === 'foliar' ? 'FERTILIZE' : 'SPRAY';
  const treatment = optionId === 'foliar' ? 'FOLIAR' : optionId === 'spray' ? 'INSECT-01' : undefined;
  const quote = quoteOperation(projectV41ForExecution(state), field.fieldId, operation, 'CONTRACTOR', cropId, undefined, treatment);
  if (quote.code && quote.code !== 'INSUFFICIENT_INPUT' && quote.code !== 'INSUFFICIENT_FUNDS') return reject(quote.code);
  const commands: CommandV40[] = [];
  let costUah = Number(quote.feeUah.toFixed(2));
  for (const input of quote.inputs) {
    const definition = getInput(input.inputId);
    const shortage = input.quantity - state.inputs[input.inputId].quantity;
    if (shortage <= 0) continue;
    const quantity = Math.ceil(shortage / definition.packUnits) * definition.packUnits;
    costUah += Number((quantity * definition.priceUahPerUnit).toFixed(2));
    commands.push({ commandKey: `risk:${risk.eventId}:${optionId}:buy:${input.inputId}`,
      commandType: 'BUY_INPUT', payload: { inputId: input.inputId, quantity }, issuedAtGameMinute: state.gameMinute });
  }
  const header = { commandKey: `risk:${risk.eventId}:${optionId}:work`, issuedAtGameMinute: state.gameMinute };
  const payload = { fieldId: field.fieldId, executor: 'CONTRACTOR' as const };
  commands.push(optionId === 'replant' ? { ...header, commandType: 'SOW_CROP', payload: { ...payload, cropId } }
    : optionId === 'foliar' ? { ...header, commandType: 'FERTILIZE_FIELD', payload: { ...payload, cropId, riskTreatment: 'FOLIAR' } }
      : { ...header, commandType: 'SPRAY_FIELD', payload: { ...payload, inputId: 'INSECT-01' } });
  return { code: current.balance.UAH < costUah ? 'INSUFFICIENT_FUNDS' : null,
    state, commands, costUah: Number(costUah.toFixed(2)) };
}
