import { buildingTypes, fuelTanks, getMachine, getSite, siteCatalog, type SiteDefinition } from '../data/catalog';
import { dateForGameMinute, shortDateForGameMinute } from './calendar';
import { canHitch } from './fleet';
import { fieldLabel } from './fields';
import { marketPrice } from './market';
import { workerBlockCode } from './staffing';
import type {
  Journey, JourneyLeg, LogisticsRef, LogisticsState, MachineLocation, MachinePlacement, OwnedSite, WorldStateV41,
} from './types';

/** Дорога = пряма × 1,3 (звивистість, ASSUMPTION, DEC-118), округлено до 0,1 км. */
export function roadKm(a: readonly [number, number], b: readonly [number, number]): number {
  const radians = Math.PI / 180;
  const latitudeDifference = (b[1] - a[1]) * radians;
  const longitudeDifference = (b[0] - a[0]) * radians;
  const haversine = Math.sin(latitudeDifference / 2) ** 2
    + Math.cos(a[1] * radians) * Math.cos(b[1] * radians) * Math.sin(longitudeDifference / 2) ** 2;
  return Number((6371 * 2 * Math.asin(Math.sqrt(Math.min(1, haversine))) * 1.3).toFixed(1));
}

export const DEALER_SITE_ID = 'DL-01';
export const DEALER_START_FUEL_LITERS = 25;
export const STATION_REFUEL_MINUTES = 15;
export const OUTDOOR_WEAR_PCT_PER_DAY = 0.05;
export const DEALER_FREE_DAYS = 7;
export const DEALER_FEE_UAH_PER_DAY = 300;
export const MAX_SITES_PER_PARCEL = 2;
const TANK_LOG_LIMIT = 200;

const round1 = (value: number) => Math.round(value * 10) / 10;
const round2 = (value: number) => Math.round(value * 100) / 100;
const round3 = (value: number) => Math.round(value * 1000) / 1000;

export interface LogisticsResult { ok: boolean; code: string; state: WorldStateV41; events: string[] }

export interface MoveMachinePayload {
  unitId: string;
  stops: LogisticsRef[];
  driverWorkerId?: string;
  refuelAt?: { stopIndex: number; liters: number | 'FULL' } | null;
}

export type LogisticsCommand =
  | { commandKey: string; commandType: 'BUY_SITE'; payload: { siteId: string }; issuedAtGameMinute: number }
  | { commandKey: string; commandType: 'BUILD_SITE'; payload: { fieldId: string; buildingTypeId: string }; issuedAtGameMinute: number }
  | { commandKey: string; commandType: 'BUY_FUEL_TANK'; payload: { tankId: string }; issuedAtGameMinute: number }
  | { commandKey: string; commandType: 'HITCH'; payload: { tractorUnitId: string; implementUnitId: string }; issuedAtGameMinute: number }
  | { commandKey: string; commandType: 'UNHITCH'; payload: { implementUnitId: string }; issuedAtGameMinute: number }
  | { commandKey: string; commandType: 'REFUEL_AT_STATION'; payload: { unitId: string; liters: number | 'FULL' }; issuedAtGameMinute: number }
  | { commandKey: string; commandType: 'MOVE_MACHINE'; payload: MoveMachinePayload; issuedAtGameMinute: number };

export const LOGISTICS_COMMAND_TYPES = ['BUY_SITE', 'BUILD_SITE', 'BUY_FUEL_TANK', 'HITCH', 'UNHITCH', 'REFUEL_AT_STATION', 'MOVE_MACHINE'] as const;
export function isLogisticsCommand(command: { commandType: string }): command is LogisticsCommand {
  return (LOGISTICS_COMMAND_TYPES as readonly string[]).includes(command.commandType);
}

export function createLogistics(): LogisticsState {
  return { version: 1, sites: [], machines: {}, journeys: [], pendingReturns: [], fieldPoints: {}, lastDailyStepDay: 0, sequence: 0, tankLog: [] };
}

export function selfPropelled(modelId: string): boolean {
  const machine = getMachine(modelId as Parameters<typeof getMachine>[0]);
  return machine.fuelTankLiters !== undefined && machine.roadSpeedKph !== undefined && machine.roadFuelLitersPerKm !== undefined;
}

export function tankCapacity(modelId: string): number {
  return getMachine(modelId as Parameters<typeof getMachine>[0]).fuelTankLiters ?? 0;
}

function clock(minute: number): string {
  const minuteOfDay = ((minute % 1440) + 1440) % 1440;
  return String(Math.floor(minuteOfDay / 60)).padStart(2, '0') + ':' + String(Math.floor(minuteOfDay % 60)).padStart(2, '0');
}

function pushEvent(state: WorldStateV41, events: string[], message: string, atMinute = state.gameMinute): void {
  state.eventLog.push(dateForGameMinute(atMinute) + ' ' + clock(atMinute) + ' — ' + message);
  events.push(message);
}

function logTank(logistics: LogisticsState, entry: LogisticsState['tankLog'][number]): void {
  logistics.tankLog.push(entry);
  if (logistics.tankLog.length > TANK_LOG_LIMIT) logistics.tankLog.splice(0, logistics.tankLog.length - TANK_LOG_LIMIT);
}

function charge(state: WorldStateV41, key: string, amount: number, description: string, minute = state.gameMinute): boolean {
  const value = round2(amount);
  if (value <= 0) return true;
  if (state.balance.UAH + 1e-9 < value) return false;
  state.balance.UAH = round2(state.balance.UAH - value);
  state.ledger.push({ key, minute, kind: 'EXPENSE', currency: 'UAH', amount: value, description });
  if (!state.processedCommandKeys.includes(key)) state.processedCommandKeys.push(key);
  return true;
}

/** Ціна дизелю на АЗС = ціна SKU-55 × коефіцієнт АЗС (₴/л, до копійки). */
export function stationFuelPrice(state: WorldStateV41, siteId: string): number {
  const site = getSite(siteId);
  const factor = site.kind === 'FUEL_STATION' ? site.priceFactor : 1;
  return round2(marketPrice(state, 'SKU-55') * factor);
}

export function sitesForOblast(oblastId: string): SiteDefinition[] {
  return siteCatalog.filter((site) => site.oblastId === oblastId);
}

export function siteForSale(state: WorldStateV41, siteId: string): SiteDefinition | null {
  const site = siteCatalog.find((item) => item.id === siteId);
  if (!site || (site.kind !== 'HANGAR_FOR_SALE' && site.kind !== 'WAREHOUSE_FOR_SALE')) return null;
  return state.logistics?.sites.some((owned) => owned.siteId === siteId) ? null : site;
}

export function ownedSite(state: WorldStateV41, siteId: string): OwnedSite | undefined {
  return state.logistics?.sites.find((site) => site.siteId === siteId);
}

export function refLonLat(state: WorldStateV41, ref: LogisticsRef): [number, number] | null {
  if (ref.kind === 'FIELD') return state.logistics?.fieldPoints[ref.fieldId] ?? null;
  const owned = ownedSite(state, ref.siteId);
  if (owned) return owned.lonLat;
  const site = siteCatalog.find((item) => item.id === ref.siteId);
  return site ? [site.lonLat[0], site.lonLat[1]] : null;
}

export function refName(state: WorldStateV41, ref: LogisticsRef, fieldName?: (fieldId: string) => string): string {
  if (ref.kind === 'FIELD') {
    if (fieldName) return fieldName(ref.fieldId);
    const field = state.fields.find((item) => item.fieldId === ref.fieldId);
    return field ? fieldLabel(state, field) : 'Поле';
  }
  const owned = ownedSite(state, ref.siteId);
  if (owned) return owned.name;
  const site = siteCatalog.find((item) => item.id === ref.siteId);
  return site?.name ?? ref.siteId;
}

export function locationRef(location: MachineLocation): LogisticsRef | null {
  if (location.kind === 'ROAD') return null;
  if (location.kind === 'FIELD_EDGE') return { kind: 'FIELD', fieldId: location.fieldId };
  return { kind: 'SITE', siteId: location.siteId };
}

export function sameRef(a: LogisticsRef | null, b: LogisticsRef | null): boolean {
  if (!a || !b) return false;
  return a.kind === 'FIELD' ? b.kind === 'FIELD' && a.fieldId === b.fieldId : b.kind === 'SITE' && a.siteId === b.siteId;
}

function locationFor(state: WorldStateV41, ref: LogisticsRef, minute: number): MachineLocation {
  if (ref.kind === 'FIELD') return { kind: 'FIELD_EDGE', fieldId: ref.fieldId, sinceMinute: minute };
  if (ownedSite(state, ref.siteId)) return { kind: 'HANGAR', siteId: ref.siteId, sinceMinute: minute };
  const site = getSite(ref.siteId);
  if (site.kind === 'FUEL_STATION') return { kind: 'STATION', siteId: ref.siteId, sinceMinute: minute };
  return { kind: 'DEALER', siteId: ref.siteId, sinceMinute: minute };
}

function unitHitchedTo(logistics: LogisticsState, tractorUnitId: string): string[] {
  return Object.entries(logistics.machines).filter(([, placement]) => placement.hitchedToUnitId === tractorUnitId).map(([unitId]) => unitId);
}

export function hitchedImplements(state: WorldStateV41, tractorUnitId: string): string[] {
  return state.logistics ? unitHitchedTo(state.logistics, tractorUnitId) : [];
}

function machineBusy(state: WorldStateV41, unitId: string): boolean {
  return state.activeTasks.some((task) => (task.kind === 'DELIVERY'
    ? task.truckUnitId === unitId
    : task.machineUnitId === unitId || task.machineUnitIds?.includes(unitId)));
}

function workerBusy(state: WorldStateV41, workerId: string): boolean {
  return state.activeTasks.some((task) => task.kind !== 'DELIVERY' && task.operatorWorkerId === workerId)
    || (state.logistics?.journeys.some((journey) => journey.driverWorkerId === workerId) ?? false);
}

/** Вільний працівник, що може керувати цією машиною (staff.json → machineIds). */
export function availableDriver(state: WorldStateV41, unitId: string, preferred?: string): string | null {
  const machine = state.machines.find((item) => item.unitId === unitId);
  if (!machine) return null;
  const specialty = getMachine(machine.modelId).specialtyId;
  const candidates = state.workers.filter((worker) => worker.specialtyId === specialty && !workerBlockCode(worker) && !workerBusy(state, worker.workerId));
  return (preferred ? candidates.find((worker) => worker.workerId === preferred) : undefined)?.workerId ?? candidates[0]?.workerId ?? null;
}

function hangarLoad(state: WorldStateV41, siteId: string): number {
  const logistics = state.logistics;
  if (!logistics) return 0;
  const standing = Object.values(logistics.machines).filter((placement) => placement.location.kind === 'HANGAR' && placement.location.siteId === siteId).length;
  const incoming = logistics.journeys.filter((journey) => {
    const last = journey.legs[journey.legs.length - 1];
    return last && last.to.kind === 'SITE' && last.to.siteId === siteId;
  }).reduce((sum, journey) => sum + 1 + unitHitchedTo(logistics, journey.unitId).length, 0);
  return standing + incoming;
}

export function hangarFreeSlots(state: WorldStateV41, siteId: string): number {
  const site = ownedSite(state, siteId);
  return site && site.kind === 'HANGAR' ? Math.max(0, site.capacity - hangarLoad(state, siteId)) : 0;
}

export interface RouteLegQuote { from: LogisticsRef; to: LogisticsRef; distanceKm: number; minutes: number; fuelLiters: number; departMinute: number; arriveMinute: number; fuelAfterLiters: number; refuelLiters: number; refuelCostUah: number }
export interface RouteQuote { ok: boolean; code: string | null; detail: Record<string, number | string>; legs: RouteLegQuote[]; totalKm: number; totalMinutes: number; fuelAtEnd: number; refuelCostUah: number; driverWorkerId: string | null; arriveMinute: number }

/** Перевіряє маршрут наперед: пальне з урахуванням заправки, гроші, водій, місця зупинок. */
export function quoteRoute(state: WorldStateV41, payload: MoveMachinePayload, departMinute = state.gameMinute, options: { driverWorkerId?: string; startFuel?: number; startRef?: LogisticsRef } = {}): RouteQuote {
  const fail = (code: string, detail: Record<string, number | string> = {}, legs: RouteLegQuote[] = []): RouteQuote => ({ ok: false, code, detail, legs, totalKm: 0, totalMinutes: 0, fuelAtEnd: 0, refuelCostUah: 0, driverWorkerId: null, arriveMinute: departMinute });
  const logistics = state.logistics;
  if (!logistics) return fail('LOGISTICS_UNAVAILABLE');
  const machine = state.machines.find((item) => item.unitId === payload.unitId);
  const placement = logistics.machines[payload.unitId];
  if (!machine || !placement) return fail('MACHINE_NOT_FOUND');
  if (!selfPropelled(machine.modelId)) return fail(placement.hitchedToUnitId ? 'IMPLEMENT_MOVES_WITH_TRACTOR' : 'IMPLEMENT_NEEDS_TRACTOR');
  if (!options.startRef && placement.location.kind === 'ROAD') return fail('MACHINE_ON_ROAD');
  if (!options.startRef && machineBusy(state, payload.unitId)) return fail('MACHINE_BUSY');
  if (machine.fault) return fail('MACHINE_BROKEN');
  if (payload.stops.length < 1 || payload.stops.length > 4) return fail('ROUTE_STOPS_INVALID');
  const definition = getMachine(machine.modelId);
  const speed = definition.roadSpeedKph!;
  const perKm = definition.roadFuelLitersPerKm!;
  const capacity = definition.fuelTankLiters!;
  let driver: string | null = options.driverWorkerId ?? null;
  if (!driver) {
    driver = availableDriver(state, payload.unitId, payload.driverWorkerId);
    if (!driver) return fail(state.workers.some((worker) => worker.specialtyId === definition.specialtyId) ? 'DRIVER_BUSY' : 'NO_DRIVER');
  }
  let from: LogisticsRef | null = options.startRef ?? locationRef(placement.location);
  if (!from) return fail('MACHINE_ON_ROAD');
  let fuel = options.startFuel ?? placement.fuelLiters;
  let minute = departMinute;
  let balance = state.balance.UAH;
  const legs: RouteLegQuote[] = [];
  const attached = 1 + unitHitchedTo(logistics, payload.unitId).length;
  for (let index = 0; index < payload.stops.length; index += 1) {
    const to = payload.stops[index]!;
    if (sameRef(from, to)) return fail('ROUTE_SAME_PLACE', {}, legs);
    const isLast = index === payload.stops.length - 1;
    if (to.kind === 'FIELD') {
      const field = state.fields.find((item) => item.fieldId === to.fieldId);
      if (!field || field.tenure === 'NONE') return fail('STOP_NOT_MY_FIELD', {}, legs);
    } else {
      const owned = ownedSite(state, to.siteId);
      const site = siteCatalog.find((item) => item.id === to.siteId);
      if (owned) {
        if (owned.kind !== 'HANGAR') return fail('STOP_NOT_ALLOWED', {}, legs);
        if (owned.readyAtMinute > minute) return fail('SITE_UNDER_CONSTRUCTION', {}, legs);
        if (isLast && hangarFreeSlots(state, owned.siteId) < attached) return fail('HANGAR_FULL', {}, legs);
      } else if (!site || site.kind !== 'FUEL_STATION') return fail('STOP_NOT_ALLOWED', {}, legs);
      else if (isLast) return fail('ROUTE_ENDS_AT_STATION', {}, legs);
    }
    const a = refLonLat(state, from);
    const b = refLonLat(state, to);
    if (!a || !b) return fail('STOP_POINT_MISSING', {}, legs);
    const distanceKm = roadKm(a, b);
    const minutes = Math.ceil(distanceKm / speed * 60);
    const fuelLiters = round1(distanceKm * perKm);
    if (fuel + 1e-9 < fuelLiters) return fail('NOT_ENOUGH_FUEL_FOR_TRIP', { needLiters: fuelLiters, tankLiters: round1(fuel), stop: index }, legs);
    fuel = round3(fuel - fuelLiters);
    const arrive = minute + minutes;
    let refuelLiters = 0;
    let refuelCostUah = 0;
    const refuel = payload.refuelAt && payload.refuelAt.stopIndex === index ? payload.refuelAt : null;
    if (refuel) {
      if (to.kind !== 'SITE' || getSite(to.siteId).kind !== 'FUEL_STATION') return fail('REFUEL_ONLY_AT_STATION', {}, legs);
      const free = round3(capacity - fuel);
      const wanted = refuel.liters === 'FULL' ? free : refuel.liters;
      if (!Number.isFinite(wanted) || wanted <= 0 || wanted > free + 1e-9) return fail('REFUEL_OVER_CAPACITY', { freeLiters: round1(free) }, legs);
      refuelLiters = round1(wanted);
      // АЗС бере оплату в цілих гривнях (чек округлюється до 1 ₴).
      refuelCostUah = Math.round(refuelLiters * stationFuelPrice(state, to.siteId));
      if (balance + 1e-9 < refuelCostUah) return fail('INSUFFICIENT_FUNDS', { costUah: refuelCostUah }, legs);
      balance -= refuelCostUah;
      fuel = round3(Math.min(capacity, fuel + refuelLiters));
    }
    legs.push({ from, to, distanceKm, minutes, fuelLiters, departMinute: minute, arriveMinute: arrive, fuelAfterLiters: fuel, refuelLiters, refuelCostUah });
    minute = arrive + (refuel ? STATION_REFUEL_MINUTES : 0);
    from = to;
  }
  if (payload.refuelAt && payload.refuelAt.stopIndex >= payload.stops.length) return fail('REFUEL_ONLY_AT_STATION', {}, legs);
  return {
    ok: true, code: null, detail: {}, legs,
    totalKm: round1(legs.reduce((sum, leg) => sum + leg.distanceKm, 0)),
    totalMinutes: minute - departMinute,
    fuelAtEnd: fuel,
    refuelCostUah: round2(legs.reduce((sum, leg) => sum + leg.refuelCostUah, 0)),
    driverWorkerId: driver,
    arriveMinute: legs[legs.length - 1]?.arriveMinute ?? departMinute,
  };
}

/** Найближча АЗС від точки (у межах області, якщо задано). */
export function nearestStation(from: [number, number], oblastId?: string): SiteDefinition | null {
  const stations = siteCatalog.filter((site) => site.kind === 'FUEL_STATION' && (!oblastId || site.oblastId === oblastId))
    .map((site) => ({ site, km: roadKm(from, site.lonLat) })).sort((a, b) => a.km - b.km);
  return stations[0]?.site ?? null;
}

function setLocation(state: WorldStateV41, unitId: string, location: MachineLocation): void {
  const logistics = state.logistics!;
  const placement = logistics.machines[unitId];
  if (placement) placement.location = location;
  for (const implementId of unitHitchedTo(logistics, unitId)) logistics.machines[implementId]!.location = structuredClone(location);
}

function machineName(state: WorldStateV41, unitId: string): string {
  const machine = state.machines.find((item) => item.unitId === unitId);
  return machine ? getMachine(machine.modelId).name : unitId;
}

function startJourney(state: WorldStateV41, unitId: string, driverWorkerId: string, legs: RouteLegQuote[], refuel: MoveMachinePayload['refuelAt'], events: string[], fieldName?: (id: string) => string): Journey {
  const logistics = state.logistics!;
  logistics.sequence += 1;
  const journey: Journey = {
    journeyId: 'TRIP-' + logistics.sequence + '-' + unitId,
    unitId, driverWorkerId,
    legs: legs.map((leg, index): JourneyLeg => ({
      from: leg.from, to: leg.to, departMinute: leg.departMinute, arriveMinute: leg.arriveMinute,
      distanceKm: leg.distanceKm, fuelLiters: leg.fuelLiters,
      refuel: refuel && refuel.stopIndex === index ? refuel.liters : null,
      started: false, done: false,
    })),
  };
  logistics.journeys.push(journey);
  advanceJourney(state, journey, state.gameMinute, events, fieldName);
  return journey;
}

/** Обробляє виїзди й приїзди поїздки до вказаної хвилини включно. */
function advanceJourney(state: WorldStateV41, journey: Journey, until: number, events: string[], fieldName?: (id: string) => string): void {
  const logistics = state.logistics!;
  const placement = logistics.machines[journey.unitId];
  if (!placement) {
    logistics.journeys = logistics.journeys.filter((item) => item.journeyId !== journey.journeyId);
    return;
  }
  for (let index = 0; index < journey.legs.length; index += 1) {
    const leg = journey.legs[index]!;
    if (!leg.started) {
      if (leg.departMinute > until) return;
      leg.started = true;
      placement.fuelLiters = round3(Math.max(0, placement.fuelLiters - leg.fuelLiters));
      logTank(logistics, { minute: leg.departMinute, unitId: journey.unitId, liters: -leg.fuelLiters, reason: 'ROAD' });
      setLocation(state, journey.unitId, { kind: 'ROAD', journeyId: journey.journeyId });
      if (index === 0) {
        const last = journey.legs[journey.legs.length - 1]!;
        pushEvent(state, events, machineName(state, journey.unitId) + ' виїхав → ' + refName(state, last.to, fieldName) + ' · прибуде ' + clock(last.arriveMinute), leg.departMinute);
      }
    }
    if (!leg.done) {
      if (leg.arriveMinute > until) return;
      leg.done = true;
      setLocation(state, journey.unitId, locationFor(state, leg.to, leg.arriveMinute));
      if (leg.refuel !== null && leg.to.kind === 'SITE') {
        const capacity = tankCapacity(state.machines.find((item) => item.unitId === journey.unitId)!.modelId);
        const free = round3(capacity - placement.fuelLiters);
        const price = stationFuelPrice(state, leg.to.siteId);
        const affordable = Math.floor(state.balance.UAH / price * 10) / 10;
        const liters = Math.max(0, Math.min(round1(Math.min(free, leg.refuel === 'FULL' ? free : leg.refuel)), affordable));
        const site = getSite(leg.to.siteId);
        if (liters > 0) {
          charge(state, journey.journeyId + ':refuel:' + index, Math.round(liters * price), 'Пальне · ' + site.name + ' · ' + liters.toLocaleString('uk-UA') + ' л', leg.arriveMinute);
          placement.fuelLiters = round3(Math.min(capacity, placement.fuelLiters + liters));
          logTank(logistics, { minute: leg.arriveMinute, unitId: journey.unitId, liters, reason: 'STATION' });
          pushEvent(state, events, machineName(state, journey.unitId) + ' заправився · ' + site.name + ' · ' + liters.toLocaleString('uk-UA') + ' л', leg.arriveMinute);
        }
      }
      if (index === journey.legs.length - 1) {
        pushEvent(state, events, machineName(state, journey.unitId) + ' прибув · ' + refName(state, leg.to, fieldName), leg.arriveMinute);
        logistics.journeys = logistics.journeys.filter((item) => item.journeyId !== journey.journeyId);
        return;
      }
    }
  }
}

/** Поточні координати машини (у дорозі — лінійна інтерполяція між точками відрізка). */
export function machineLonLat(state: WorldStateV41, unitId: string, minute = state.gameMinute): [number, number] | null {
  const placement = state.logistics?.machines[unitId];
  if (!placement) return null;
  if (placement.location.kind !== 'ROAD') return refLonLat(state, locationRef(placement.location)!);
  const journeyId = placement.location.journeyId;
  const journey = state.logistics!.journeys.find((item) => item.journeyId === journeyId);
  const leg = journey?.legs.find((item) => item.started && !item.done);
  if (!journey || !leg) return null;
  const a = refLonLat(state, leg.from);
  const b = refLonLat(state, leg.to);
  if (!a || !b) return null;
  const t = Math.max(0, Math.min(1, (minute - leg.departMinute) / Math.max(1, leg.arriveMinute - leg.departMinute)));
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

export function currentJourney(state: WorldStateV41, unitId: string): Journey | undefined {
  const placement = state.logistics?.machines[unitId];
  const id = placement?.location.kind === 'ROAD' ? placement.location.journeyId : undefined;
  return state.logistics?.journeys.find((journey) => journey.journeyId === id || journey.unitId === unitId);
}

/**
 * Додає логістику до стану або синхронізує її: нова техніка — на майданчику дилера (самохідна з 25 л),
 * продана — прибирається, точки моїх полів — з каталогу ділянок.
 * Міграція старого сейву: техніка — на краю першого мого поля, спільне пальне — у баки,
 * залишок — компенсація за ціною SKU-55 (DEC-118). Змінює переданий стан.
 */
export function migrateLogistics(state: WorldStateV41, fieldPoints: Record<string, [number, number]> = {}): WorldStateV41 {
  const fresh = !state.logistics;
  const logistics = state.logistics ?? createLogistics();
  state.logistics = logistics;
  for (const field of state.fields) {
    const point = fieldPoints[field.fieldId];
    if (point && field.tenure !== 'NONE') logistics.fieldPoints[field.fieldId] = [point[0], point[1]];
  }
  if (fresh) {
    logistics.lastDailyStepDay = Math.floor(state.gameMinute / 1440);
    const firstField = state.fields.find((field) => field.tenure !== 'NONE');
    let stock = state.fuelStockLiters;
    for (const machine of state.machines) {
      const capacity = selfPropelled(machine.modelId) ? tankCapacity(machine.modelId) : 0;
      const liters = round3(Math.min(capacity, stock));
      stock = round3(stock - liters);
      logistics.machines[machine.unitId] = {
        location: firstField ? { kind: 'FIELD_EDGE', fieldId: firstField.fieldId, sinceMinute: state.gameMinute }
          : { kind: 'DEALER', siteId: DEALER_SITE_ID, sinceMinute: state.gameMinute },
        fuelLiters: liters, hitchedToUnitId: null,
      };
      if (liters > 0) logTank(logistics, { minute: state.gameMinute, unitId: machine.unitId, liters, reason: 'MIGRATION' });
    }
    if (state.fuelStockLiters > 0) {
      const key = 'logistics-migration-fuel';
      const minute = Math.max(Math.floor(state.gameMinute), state.fuelMovements.at(-1)?.minute ?? 0);
      state.fuelMovements.push({ movementId: key, minute, direction: 'OUT', liters: state.fuelStockLiters, reason: 'Перенесено в баки техніки (DEC-118)' });
      if (!state.processedCommandKeys.includes(key)) state.processedCommandKeys.push(key);
      if (stock > 0) {
        const amount = round2(stock * marketPrice(state, 'SKU-55'));
        if (amount > 0) {
          state.balance.UAH = round2(state.balance.UAH + amount);
          state.ledger.push({ key, minute: state.gameMinute, kind: 'INCOME', currency: 'UAH', amount, description: 'Компенсація: пальне без ємності, ' + round1(stock).toLocaleString('uk-UA') + ' л' });
        }
      }
      state.fuelStockLiters = 0;
    }
  }
  const unitIds = new Set(state.machines.map((machine) => machine.unitId));
  for (const unitId of Object.keys(logistics.machines)) if (!unitIds.has(unitId)) delete logistics.machines[unitId];
  for (const machine of state.machines) {
    if (logistics.machines[machine.unitId]) continue;
    const liters = selfPropelled(machine.modelId) ? Math.min(DEALER_START_FUEL_LITERS, tankCapacity(machine.modelId)) : 0;
    logistics.machines[machine.unitId] = { location: { kind: 'DEALER', siteId: DEALER_SITE_ID, sinceMinute: state.gameMinute }, fuelLiters: liters, hitchedToUnitId: null };
    if (liters > 0) logTank(logistics, { minute: state.gameMinute, unitId: machine.unitId, liters, reason: 'DEALER' });
  }
  for (const placement of Object.values(logistics.machines)) {
    if (placement.hitchedToUnitId && !logistics.machines[placement.hitchedToUnitId]) placement.hitchedToUnitId = null;
  }
  return state;
}

export function executeLogisticsCommand(current: WorldStateV41, command: LogisticsCommand, fieldName?: (id: string) => string): LogisticsResult {
  const reject = (code: string): LogisticsResult => ({ ok: false, code, state: current, events: [] });
  if (current.processedCommandKeys.includes(command.commandKey)) return { ok: true, code: 'IDEMPOTENT', state: current, events: [] };
  if (!current.logistics) return reject('LOGISTICS_UNAVAILABLE');
  const state = structuredClone(current);
  const logistics = state.logistics!;
  const events: string[] = [];
  switch (command.commandType) {
    case 'BUY_SITE': {
      const site = siteForSale(state, command.payload.siteId);
      if (!site || (site.kind !== 'HANGAR_FOR_SALE' && site.kind !== 'WAREHOUSE_FOR_SALE')) return reject('SITE_NOT_FOR_SALE');
      if (state.balance.UAH + 1e-9 < site.priceUah) return reject('INSUFFICIENT_FUNDS');
      charge(state, command.commandKey, site.priceUah, 'Купівля: ' + site.name);
      logistics.sites.push({
        siteId: site.id, kind: site.kind === 'HANGAR_FOR_SALE' ? 'HANGAR' : 'WAREHOUSE', name: site.name,
        lonLat: [site.lonLat[0], site.lonLat[1]], capacity: site.capacity, areaM2: site.areaM2, origin: 'BOUGHT',
        sinceMinute: state.gameMinute, readyAtMinute: state.gameMinute, fieldId: null, buildingTypeId: null, completionAnnounced: true,
      });
      pushEvent(state, events, site.name + ' — куплено за ' + Math.round(site.priceUah).toLocaleString('uk-UA') + ' ₴');
      break;
    }
    case 'BUILD_SITE': {
      const field = state.fields.find((item) => item.fieldId === command.payload.fieldId);
      const type = buildingTypes.find((item) => item.id === command.payload.buildingTypeId);
      if (!type) return reject('UNKNOWN_BUILDING_TYPE');
      if (!field || field.tenure !== 'OWNED') return reject('BUILD_NEEDS_OWNED_PARCEL');
      const point = logistics.fieldPoints[field.fieldId];
      if (!point) return reject('STOP_POINT_MISSING');
      if (logistics.sites.filter((site) => site.fieldId === field.fieldId).length >= MAX_SITES_PER_PARCEL) return reject('PARCEL_SITE_LIMIT');
      if (state.balance.UAH + 1e-9 < type.priceUah) return reject('INSUFFICIENT_FUNDS');
      logistics.sequence += 1;
      const label = fieldName?.(field.fieldId) ?? 'моя ділянка';
      charge(state, command.commandKey, type.priceUah, 'Будівництво: ' + type.name + ' · ' + label);
      logistics.sites.push({
        siteId: 'OWN-' + logistics.sequence, kind: type.kind, name: type.name + ' · ' + label, lonLat: [point[0], point[1]],
        capacity: type.capacity, areaM2: type.areaM2, origin: 'BUILT', sinceMinute: state.gameMinute,
        readyAtMinute: state.gameMinute + type.buildHours * 60, fieldId: field.fieldId, buildingTypeId: type.id, completionAnnounced: false,
      });
      pushEvent(state, events, 'Почали будувати: ' + type.name + ' · ' + label + ' · готово ' + shortDateForGameMinute(state.gameMinute + type.buildHours * 60));
      break;
    }
    case 'BUY_FUEL_TANK': {
      if (!fuelTanks.some((tank) => tank.id === command.payload.tankId)) return reject('UNKNOWN_FUEL_TANK');
      return reject('NEEDS_OWN_TRANSPORT');
    }
    case 'HITCH': {
      const { tractorUnitId, implementUnitId } = command.payload;
      const tractor = state.machines.find((item) => item.unitId === tractorUnitId);
      const implement = state.machines.find((item) => item.unitId === implementUnitId);
      const a = logistics.machines[tractorUnitId];
      const b = logistics.machines[implementUnitId];
      if (!tractor || !implement || !a || !b) return reject('MACHINE_NOT_FOUND');
      if (machineBusy(state, tractorUnitId) || machineBusy(state, implementUnitId)) return reject('MACHINE_BUSY');
      if (a.location.kind === 'ROAD' || a.location.kind === 'STATION' || !sameRef(locationRef(a.location), locationRef(b.location))) return reject('NOT_SAME_PLACE');
      if (!canHitch(getMachine(tractor.modelId), getMachine(implement.modelId))) return reject('NO_TRACTOR_POWER');
      if (b.hitchedToUnitId === tractorUnitId) return reject('ALREADY_HITCHED');
      if (b.hitchedToUnitId) return reject('IMPLEMENT_HITCHED_ELSEWHERE');
      if (unitHitchedTo(logistics, tractorUnitId).length > 0) return reject('TRACTOR_ALREADY_HITCHED');
      b.hitchedToUnitId = tractorUnitId;
      pushEvent(state, events, getMachine(implement.modelId).name + ' причеплено до ' + getMachine(tractor.modelId).name);
      break;
    }
    case 'UNHITCH': {
      const placement = logistics.machines[command.payload.implementUnitId];
      if (!placement?.hitchedToUnitId) return reject('NOT_HITCHED');
      if (placement.location.kind === 'ROAD' || machineBusy(state, command.payload.implementUnitId)) return reject('MACHINE_BUSY');
      placement.hitchedToUnitId = null;
      pushEvent(state, events, machineName(state, command.payload.implementUnitId) + ' відчеплено');
      break;
    }
    case 'REFUEL_AT_STATION': {
      const { unitId, liters } = command.payload;
      const placement = logistics.machines[unitId];
      const machine = state.machines.find((item) => item.unitId === unitId);
      if (!placement || !machine) return reject('MACHINE_NOT_FOUND');
      if (placement.location.kind !== 'STATION') return reject('NOT_AT_STATION');
      const free = round3(tankCapacity(machine.modelId) - placement.fuelLiters);
      const wanted = round1(liters === 'FULL' ? free : liters);
      if (!Number.isFinite(wanted) || wanted <= 0 || wanted > free + 1e-9) return reject('REFUEL_OVER_CAPACITY');
      const price = stationFuelPrice(state, placement.location.siteId);
      const site = getSite(placement.location.siteId);
      if (!charge(state, command.commandKey, wanted * price, 'Пальне · ' + site.name + ' · ' + wanted.toLocaleString('uk-UA') + ' л')) return reject('INSUFFICIENT_FUNDS');
      placement.fuelLiters = round3(placement.fuelLiters + wanted);
      logTank(logistics, { minute: state.gameMinute, unitId, liters: wanted, reason: 'STATION' });
      pushEvent(state, events, machineName(state, unitId) + ' заправився · ' + site.name + ' · ' + wanted.toLocaleString('uk-UA') + ' л');
      break;
    }
    case 'MOVE_MACHINE': {
      const quote = quoteRoute(state, command.payload);
      if (!quote.ok || !quote.driverWorkerId) return reject(quote.code ?? 'ROUTE_INVALID');
      startJourney(state, command.payload.unitId, quote.driverWorkerId, quote.legs, command.payload.refuelAt ?? null, events, fieldName);
      break;
    }
  }
  if (!state.processedCommandKeys.includes(command.commandKey)) state.processedCommandKeys.push(command.commandKey);
  return { ok: true, code: 'OK', state, events };
}

/** Наступна хвилина, коли логістиці треба щось зробити (межа кроку часу). */
export function nextLogisticsMinute(state: WorldStateV41): number {
  const logistics = state.logistics;
  if (!logistics) return Infinity;
  let next = Infinity;
  for (const pending of logistics.pendingReturns) {
    const due = state.scheduledEvents.find((event) => event.kind === 'TASK_COMPLETION' && event.taskId === pending.taskId);
    if (due) next = Math.min(next, due.dueGameMinute);
  }
  return next;
}

/** Крок логістики до поточної хвилини стану: поїздки, будівництво, повернення після роботи, щоденні знос і плата дилеру. */
export function stepLogistics(state: WorldStateV41, fieldName?: (id: string) => string): string[] {
  const logistics = state.logistics;
  if (!logistics) return [];
  const events: string[] = [];
  const minute = state.gameMinute;
  for (const journey of [...logistics.journeys]) advanceJourney(state, journey, minute, events, fieldName);
  for (const site of logistics.sites) {
    if (!site.completionAnnounced && site.readyAtMinute <= minute) {
      site.completionAnnounced = true;
      pushEvent(state, events, site.name + ' — збудовано', site.readyAtMinute);
    }
  }
  for (const pending of [...logistics.pendingReturns]) {
    if (state.activeTasks.some((task) => task.kind !== 'DELIVERY' && task.taskId === pending.taskId)) continue;
    logistics.pendingReturns = logistics.pendingReturns.filter((item) => item !== pending);
    const placement = logistics.machines[pending.unitId];
    if (!placement || placement.location.kind !== 'FIELD_EDGE') continue;
    const quote = quoteRoute(state, { unitId: pending.unitId, stops: [pending.to], driverWorkerId: pending.driverWorkerId }, minute);
    if (!quote.ok || !quote.driverWorkerId) {
      pushEvent(state, events, machineName(state, pending.unitId) + ' лишився на краю поля: ' + (quote.code === 'NOT_ENOUGH_FUEL_FOR_TRIP' ? 'не вистачає пального на дорогу' : 'повернення неможливе'));
      continue;
    }
    startJourney(state, pending.unitId, quote.driverWorkerId, quote.legs, null, events, fieldName);
  }
  const day = Math.floor(minute / 1440);
  while (logistics.lastDailyStepDay < day) {
    logistics.lastDailyStepDay += 1;
    const dayStart = logistics.lastDailyStepDay * 1440;
    let fee = 0;
    for (const machine of state.machines) {
      const placement = logistics.machines[machine.unitId];
      if (!placement) continue;
      if (placement.location.kind === 'FIELD_EDGE') machine.conditionPct = Math.max(10, round3(machine.conditionPct - OUTDOOR_WEAR_PCT_PER_DAY));
      if (placement.location.kind === 'DEALER' && dayStart - placement.location.sinceMinute > DEALER_FREE_DAYS * 1440) fee += DEALER_FEE_UAH_PER_DAY;
    }
    if (fee > 0 && charge(state, 'logistics-dealer-fee-' + logistics.lastDailyStepDay, fee, 'Стоянка техніки в дилера · ' + fee.toLocaleString('uk-UA') + ' ₴ за добу', dayStart)) {
      events.push('Техніка стоїть у дилера понад ' + DEALER_FREE_DAYS + ' діб — ' + fee.toLocaleString('uk-UA') + ' ₴ за добу');
    }
  }
  return events;
}

/** Для роботи власною технікою: трактор і знаряддя на краю цього поля, знаряддя причеплене, у баку досить пального. */
export function checkOwnOperationPlacement(state: WorldStateV41, fieldId: string, tractorUnitId: string, implementUnitIds: string[], fuelLiters: number): { code: string | null; detail: Record<string, number> } {
  const logistics = state.logistics;
  if (!logistics) return { code: null, detail: {} };
  const tractor = logistics.machines[tractorUnitId];
  if (!tractor) return { code: 'MACHINE_NOT_FOUND', detail: {} };
  const atField = (placement: MachinePlacement | undefined) => placement?.location.kind === 'FIELD_EDGE' && placement.location.fieldId === fieldId;
  for (const implementId of implementUnitIds) {
    const implement = logistics.machines[implementId];
    if (!implement || implement.hitchedToUnitId !== tractorUnitId) return { code: 'IMPLEMENT_NOT_HITCHED', detail: {} };
  }
  if (!atField(tractor)) return { code: 'MACHINE_NOT_AT_FIELD', detail: {} };
  if (implementUnitIds.some((id) => !atField(logistics.machines[id]))) return { code: 'MACHINE_NOT_AT_FIELD', detail: {} };
  if (tractor.fuelLiters + 1e-9 < fuelLiters) return { code: 'NOT_ENOUGH_FUEL_IN_TANK', detail: { needLiters: round1(fuelLiters), tankLiters: round1(tractor.fuelLiters) } };
  return { code: null, detail: {} };
}

/** Після старту роботи: пальне — з бака трактора, а не зі спільного запасу; за потреби — повернення після роботи. */
export function applyOwnOperationFuel(state: WorldStateV41, before: WorldStateV41, commandKey: string, tractorUnitId: string, fuelLiters: number, returnTo: LogisticsRef | null): void {
  const logistics = state.logistics;
  if (!logistics) return;
  state.fuelStockLiters = before.fuelStockLiters;
  state.fuelMovements = state.fuelMovements.filter((movement) => movement.movementId !== commandKey);
  const placement = logistics.machines[tractorUnitId];
  if (placement) {
    placement.fuelLiters = round3(Math.max(0, placement.fuelLiters - fuelLiters));
    logTank(logistics, { minute: state.gameMinute, unitId: tractorUnitId, liters: -round3(fuelLiters), reason: 'WORK' });
  }
  const task = state.activeTasks.find((item) => item.kind !== 'DELIVERY' && item.machineUnitIds?.includes(tractorUnitId)
    && !before.activeTasks.some((old) => old.kind !== 'DELIVERY' && old.taskId === item.taskId));
  if (task && task.kind !== 'DELIVERY' && returnTo && task.operatorWorkerId) {
    logistics.pendingReturns.push({ taskId: task.taskId, unitId: tractorUnitId, driverWorkerId: task.operatorWorkerId, to: returnTo });
  }
}

/** Сума пального в баках (інваріант: змінюється лише заправкою, роботою й дорогою). */
export function totalTankFuel(state: WorldStateV41): number {
  return round3(Object.values(state.logistics?.machines ?? {}).reduce((sum, placement) => sum + placement.fuelLiters, 0));
}
