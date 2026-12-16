import { buildingTypes, fuelTanks, getMachine, getSite, siteCatalog } from '../../data/catalog';
import { fieldLabel } from '../../core/fields';
import { canHitch } from '../../core/fleet';
import {
  checkOwnOperationPlacement, currentJourney, machineLonLat, DEALER_START_FUEL_LITERS, hangarFreeSlots, hitchedImplements, locationRef, nearestStation,
  quoteRoute, refLonLat, refName, roadKm, sameRef, selfPropelled, stationFuelPrice, tankCapacity, type RouteQuote,
} from '../../core/logistics';
import type { LogisticsRef, WorldStateV41 } from '../../core/types';
import { explainRefusal, type ActionAvailability } from './action';
import { operationCatalog } from '../../data/catalog';
import { quoteOperation } from '../../core/operations';
import { projectV41ForExecution } from '../../core/saveV41Migration';
import { formatDuration, formatLiters, formatMoney, formatNumber } from '../format';

const ok: ActionAvailability = { enabled: true, reason: null, nextStep: null };
const clock = (minute: number) => String(Math.floor(((minute % 1440) + 1440) % 1440 / 60)).padStart(2, '0') + ':' + String(Math.floor(minute % 60)).padStart(2, '0');
export const refKey = (ref: LogisticsRef) => ref.kind === 'FIELD' ? 'FIELD:' + ref.fieldId : 'SITE:' + ref.siteId;
export function parseRefKey(key: string): LogisticsRef | null {
  const [kind, id] = key.split(':');
  if (!id) return null;
  return kind === 'FIELD' ? { kind: 'FIELD', fieldId: id } : kind === 'SITE' ? { kind: 'SITE', siteId: id } : null;
}

function fieldName(state: WorldStateV41) {
  return (fieldId: string) => {
    const field = state.fields.find((item) => item.fieldId === fieldId);
    return field ? fieldLabel(state, field) : 'Поле';
  };
}

function cityOf(siteName: string): string {
  return siteName.split(' · ').at(-1) ?? siteName;
}

export interface MachinePlaceView {
  placeText: string;
  tankText: string | null;
  hitchText: string | null;
  onRoad: boolean;
  here: LogisticsRef | null;
}

export function selectMachinePlace(state: WorldStateV41, unitId: string): MachinePlaceView | null {
  const placement = state.logistics?.machines[unitId];
  const machine = state.machines.find((item) => item.unitId === unitId);
  if (!placement || !machine) return null;
  const names = fieldName(state);
  const location = placement.location;
  let placeText: string;
  if (location.kind === 'DEALER') placeText = 'Стоїть: майданчик дилера · ' + cityOf(getSite(location.siteId).name);
  else if (location.kind === 'HANGAR') placeText = 'Стоїть: ' + refName(state, { kind: 'SITE', siteId: location.siteId });
  else if (location.kind === 'FIELD_EDGE') placeText = 'Стоїть: край поля · ' + names(location.fieldId) + ' · просто неба';
  else if (location.kind === 'STATION') placeText = 'На заправці · ' + getSite(location.siteId).name;
  else {
    const journey = currentJourney(state, unitId);
    const last = journey?.legs.at(-1);
    placeText = last ? 'У дорозі → ' + refName(state, last.to, names) + ' · прибуде ' + clock(last.arriveMinute) : 'У дорозі';
  }
  const capacity = tankCapacity(machine.modelId);
  const definition = getMachine(machine.modelId);
  const hours = definition.fuelLitersPerHour ? placement.fuelLiters / definition.fuelLitersPerHour : null;
  const tankText = selfPropelled(machine.modelId)
    ? 'Бак ' + formatNumber(Math.round(placement.fuelLiters * 10) / 10, 1) + ' / ' + formatNumber(capacity) + ' л' + (hours !== null ? ' · вистачить на ≈ ' + formatNumber(Math.round(hours * 10) / 10, 1) + ' год роботи' : '')
    : null;
  const hitched = hitchedImplements(state, unitId).map((id) => state.machines.find((item) => item.unitId === id)).filter((item) => item !== undefined);
  const hitchText = hitched.length ? 'Причеплено: ' + hitched.map((item) => getMachine(item.modelId).name).join(', ')
    : placement.hitchedToUnitId ? 'Причеплено до: ' + getMachine(state.machines.find((item) => item.unitId === placement.hitchedToUnitId)!.modelId).name : null;
  return { placeText, tankText, hitchText, onRoad: location.kind === 'ROAD', here: locationRef(location) };
}

export interface HitchOptionView { unitId: string; name: string; hitched: boolean; availability: ActionAvailability }
export function selectHitchOptions(state: WorldStateV41, tractorUnitId: string): HitchOptionView[] {
  const logistics = state.logistics;
  const tractor = state.machines.find((item) => item.unitId === tractorUnitId);
  if (!logistics || !tractor) return [];
  const here = locationRef(logistics.machines[tractorUnitId]!.location);
  return state.machines.filter((item) => getMachine(item.modelId).tractorPowerHpMin !== undefined).map((item) => {
    const placement = logistics.machines[item.unitId]!;
    const model = getMachine(item.modelId);
    const hitched = placement.hitchedToUnitId === tractorUnitId;
    const code = hitched ? null : !sameRef(here, locationRef(placement.location)) ? 'NOT_SAME_PLACE'
      : !canHitch(getMachine(tractor.modelId), model) ? 'NO_TRACTOR_POWER'
        : placement.hitchedToUnitId ? 'IMPLEMENT_HITCHED_ELSEWHERE'
          : hitchedImplements(state, tractorUnitId).length ? 'TRACTOR_ALREADY_HITCHED' : null;
    const availability = code === 'NO_TRACTOR_POWER' ? { enabled: false, reason: 'Потрібен трактор від ' + model.tractorPowerHpMin + ' к.с.', nextStep: null }
      : code ? explainRefusal(code) : ok;
    return { unitId: item.unitId, name: model.name, hitched, availability };
  });
}

export interface RouteUiState { unitId: string; stationId: string | null; refuel: boolean; destination: string | null }
export interface RouteOptionView { value: string; label: string }
export interface RouteDialogView {
  machineName: string;
  placeText: string;
  stations: RouteOptionView[];
  destinations: RouteOptionView[];
  legs: { text: string }[];
  totalText: string | null;
  action: ActionAvailability;
  quote: RouteQuote | null;
  /** Попередження: після дороги пального не вистачить на роботу з причепленим знаряддям. */
  warning: string | null;
  /** АЗС з найменшим об'їздом до місця призначення — для кнопки «Маршрут через АЗС». */
  viaStationId: string | null;
}

/** АЗС, після якої в баку на місці призначення лишиться найбільше пального: досяжна з поточним баком, найближча до цілі. */
function bestStationFor(state: WorldStateV41, unitId: string, from: [number, number] | null, target: [number, number] | null, oblastId: string | undefined): string | null {
  const machine = state.machines.find((item) => item.unitId === unitId);
  const fuel = state.logistics?.machines[unitId]?.fuelLiters ?? 0;
  const rate = machine ? getMachine(machine.modelId).roadFuelLitersPerKm ?? 0 : 0;
  if (!from || !target) return null;
  return siteCatalog.filter((site) => site.kind === 'FUEL_STATION' && site.oblastId === oblastId && roadKm(from, site.lonLat) * rate <= fuel)
    .sort((a, b) => roadKm(a.lonLat, target) - roadKm(b.lonLat, target))[0]?.id ?? null;
}

/** Скільки пального піде на роботу причепленим знаряддям на полі (за тими самими правилами, що й «Відправити на роботу»). */
export function hitchedWorkFuel(state: WorldStateV41, tractorUnitId: string, fieldId: string): { liters: number; operationName: string } | null {
  const implementUnitId = hitchedImplements(state, tractorUnitId)[0];
  const implement = state.machines.find((item) => item.unitId === implementUnitId);
  if (!implement || !implementUnitId) return null;
  const operation = operationCatalog.find((item) => item.id !== 'HARVEST'
    && (item.implementModelIds ?? [item.implementModelId]).includes(implement.modelId));
  if (!operation || operation.id === 'HARVEST' || operation.id === 'SOW' || operation.id === 'FERTILIZE') return null;
  const execution = { ...projectV41ForExecution(state), fuelStockLiters: 1_000_000 };
  const quote = quoteOperation(execution, fieldId, operation.id, 'OWN', undefined, undefined, undefined, { tractorUnitId, implementUnitId });
  return quote.ok ? { liters: quote.fuelLiters, operationName: operation.name.toLowerCase() } : null;
}

export function routePayload(ui: RouteUiState) {
  const destination = ui.destination ? parseRefKey(ui.destination) : null;
  const stops: LogisticsRef[] = [];
  if (ui.stationId) stops.push({ kind: 'SITE', siteId: ui.stationId });
  if (destination) stops.push(destination);
  return { unitId: ui.unitId, stops, refuelAt: ui.stationId && ui.refuel ? { stopIndex: 0, liters: 'FULL' as const } : null };
}

export function selectRouteDialog(state: WorldStateV41, ui: RouteUiState): RouteDialogView | null {
  const machine = state.machines.find((item) => item.unitId === ui.unitId);
  const place = selectMachinePlace(state, ui.unitId);
  if (!machine || !place || !state.logistics) return null;
  const names = fieldName(state);
  const from = place.here ? refLonLat(state, place.here) : null;
  const destinationRef = ui.destination ? parseRefKey(ui.destination) : null;
  const target = destinationRef ? refLonLat(state, destinationRef) : null;
  const oblastId = state.fields.find((field) => field.tenure !== 'NONE')?.oblastId ?? state.fields[0]?.oblastId;
  const stations = siteCatalog.filter((site) => site.kind === 'FUEL_STATION' && site.oblastId === oblastId)
    .map((site) => ({ site, km: from ? roadKm(from, site.lonLat) : 0, detour: from && target ? roadKm(from, site.lonLat) + roadKm(site.lonLat, target) : 0 }))
    .sort((a, b) => a.detour - b.detour || a.km - b.km)
    .map(({ site, km }) => ({ value: site.id, label: site.name + ' · ' + formatNumber(km, 1) + ' км · ' + formatNumber(stationFuelPrice(state, site.id), 2) + ' ₴/л' }));
  const destinations: RouteOptionView[] = [
    ...state.logistics.sites.filter((site) => site.kind === 'HANGAR').map((site) => ({
      value: refKey({ kind: 'SITE', siteId: site.siteId }),
      label: 'Мій ангар · ' + site.name + (site.readyAtMinute > state.gameMinute ? ' · будується' : ' · вільно ' + hangarFreeSlots(state, site.siteId) + ' місць'),
    })),
    ...state.fields.filter((field) => field.tenure !== 'NONE').map((field) => ({ value: refKey({ kind: 'FIELD', fieldId: field.fieldId }), label: 'Поле · ' + names(field.fieldId) + ' · ' + formatNumber(field.areaHa, 1) + ' га' })),
  ].filter((option) => !place.here || option.value !== refKey(place.here));
  const payload = routePayload(ui);
  const quote = payload.stops.length && ui.destination ? quoteRoute(state, payload) : null;
  const legs = (quote?.legs ?? []).map((leg) => ({
    text: refName(state, leg.from, names) + ' → ' + refName(state, leg.to, names) + ': ' + formatNumber(leg.distanceKm, 1) + ' км · ' + formatDuration(leg.minutes)
      + ' · ' + formatLiters(leg.fuelLiters) + ' · прибуде ' + clock(leg.arriveMinute)
      + (leg.refuelLiters > 0 ? ' · заправка ' + formatLiters(leg.refuelLiters) + ' = ' + formatMoney(leg.refuelCostUah) : '')
      + ' · у баку ' + formatLiters(leg.fuelAfterLiters),
  }));
  const work = quote?.ok && !ui.stationId && destinationRef?.kind === 'FIELD' ? hitchedWorkFuel(state, ui.unitId, destinationRef.fieldId) : null;
  const warning = work && quote && quote.fuelAtEnd < work.liters
    ? 'Після дороги в баку лишиться ' + formatLiters(quote.fuelAtEnd) + ', а на ' + work.operationName + ' треба ' + formatLiters(work.liters) + '. Маршрут через АЗС.'
    : null;
  const action = !ui.destination ? { enabled: false, reason: 'Оберіть, куди їхати.', nextStep: null }
    : !quote ? { enabled: false, reason: 'Оберіть маршрут.', nextStep: null }
      : quote.ok ? ok : quote.code === 'NOT_ENOUGH_FUEL_FOR_TRIP'
        ? { enabled: false, reason: 'Не вистачить пального: на дорогу ' + formatLiters(Number(quote.detail.needLiters)) + ', у баку ' + formatLiters(Number(quote.detail.tankLiters)) + '. Спершу заправка на АЗС.', nextStep: null }
        : explainRefusal(quote.code ?? 'ROUTE_INVALID');
  return {
    machineName: getMachine(machine.modelId).name,
    placeText: place.placeText,
    stations, destinations, legs,
    totalText: quote?.ok ? 'Разом ' + formatNumber(quote.totalKm, 1) + ' км · ' + formatDuration(quote.totalMinutes) + ' · у баку на кінці ' + formatLiters(quote.fuelAtEnd) + (quote.refuelCostUah > 0 ? ' · пальне ' + formatMoney(quote.refuelCostUah) : '') : null,
    action, quote,
    warning, viaStationId: bestStationFor(state, ui.unitId, from, target, oblastId) ?? stations[0]?.value ?? null,
  };
}

/** Чи готова техніка до роботи на полі; якщо ні — пояснення й підказка (маршрут, зчіпка, АЗС). */
export function selectWorkPlacement(state: WorldStateV41, fieldId: string, tractorUnitId: string, implementUnitId: string, fuelLiters: number) {
  if (!state.logistics || !fieldId || !implementUnitId) return null;
  const check = checkOwnOperationPlacement(state, fieldId, tractorUnitId, [implementUnitId], fuelLiters);
  if (!check.code) return null;
  const reason = check.code === 'NOT_ENOUGH_FUEL_IN_TANK'
    ? 'У баку ' + formatLiters(Number(check.detail.tankLiters)) + ', на роботу треба ' + formatLiters(Number(check.detail.needLiters)) + '. Маршрут через АЗС.'
    : explainRefusal(check.code).reason ?? '';
  return { code: check.code, reason };
}

export interface ReturnOptionView { value: string; label: string; selected: boolean }
export function selectReturnOptions(state: WorldStateV41, fieldId: string, tractorUnitId: string, chosen: string | null | undefined): { options: ReturnOptionView[]; summary: string | null } {
  const logistics = state.logistics;
  if (!logistics || !fieldId) return { options: [], summary: null };
  const from = refLonLat(state, { kind: 'FIELD', fieldId });
  const hangars = logistics.sites.filter((site) => site.kind === 'HANGAR' && site.readyAtMinute <= state.gameMinute);
  const sorted = hangars.map((site) => ({ site, km: from ? roadKm(from, site.lonLat) : 0 })).sort((a, b) => a.km - b.km);
  const defaultValue = sorted.find(({ site }) => hangarFreeSlots(state, site.siteId) >= 1 + hitchedImplements(state, tractorUnitId).length)?.site.siteId;
  const value = chosen === undefined ? (defaultValue ? 'SITE:' + defaultValue : 'STAY') : chosen ?? 'STAY';
  const machine = state.machines.find((item) => item.unitId === tractorUnitId);
  const definition = machine ? getMachine(machine.modelId) : null;
  const options = [
    ...sorted.map(({ site, km }) => ({ value: 'SITE:' + site.siteId, label: 'Мій ангар · ' + site.name + ' · ' + formatNumber(km, 1) + ' км', selected: value === 'SITE:' + site.siteId })),
    { value: 'STAY', label: 'Лишитися на краю поля (просто неба)', selected: value === 'STAY' },
  ];
  const target = sorted.find(({ site }) => 'SITE:' + site.siteId === value);
  const summary = target && definition?.roadSpeedKph && definition.roadFuelLitersPerKm
    ? 'Після роботи — ' + target.site.name + ': ' + formatNumber(target.km, 1) + ' км · ' + formatDuration(Math.ceil(target.km / definition.roadSpeedKph * 60)) + ' · ' + formatLiters(Math.round(target.km * definition.roadFuelLitersPerKm * 10) / 10)
    : value === 'STAY' ? 'Після роботи трактор лишиться на краю поля (знос просто неба).' : null;
  return { options, summary };
}

export interface SitesView {
  owned: { siteId: string; name: string; kindText: string; statusText: string; machinesText: string }[];
  forSale: { siteId: string; name: string; detailText: string; priceText: string; availability: ActionAvailability }[];
  build: { fieldId: string; fieldName: string; types: { id: string; label: string; availability: ActionAvailability }[] }[];
  tanks: { id: string; name: string; priceText: string; reason: string }[];
  dealerText: string;
  hasPoints: boolean;
}

export function selectSites(state: WorldStateV41): SitesView | null {
  const logistics = state.logistics;
  if (!logistics) return null;
  const names = fieldName(state);
  const oblastId = state.fields.find((field) => field.tenure !== 'NONE')?.oblastId ?? state.fields[0]?.oblastId;
  const myFields = state.fields.filter((field) => field.tenure !== 'NONE' && logistics.fieldPoints[field.fieldId]);
  const owned = logistics.sites.map((site) => {
    const total = Math.max(1, Math.round((site.readyAtMinute - site.sinceMinute) / 1440));
    const done = Math.min(total, Math.max(0, Math.floor((state.gameMinute - site.sinceMinute) / 1440)));
    const here = Object.entries(logistics.machines).filter(([, placement]) => placement.location.kind === 'HANGAR' && placement.location.siteId === site.siteId)
      .map(([unitId]) => getMachine(state.machines.find((item) => item.unitId === unitId)!.modelId).name);
    return {
      siteId: site.siteId, name: site.name,
      kindText: (site.kind === 'HANGAR' ? 'Ангар' : 'Склад') + ' · ' + formatNumber(site.areaM2) + ' м² · ' + formatNumber(site.capacity) + (site.kind === 'HANGAR' ? ' місць' : ' т'),
      statusText: site.readyAtMinute > state.gameMinute ? 'Будується · ' + done + ' з ' + total + ' діб' : site.kind === 'HANGAR' ? 'Готовий · вільно ' + hangarFreeSlots(state, site.siteId) + ' місць' : 'Готовий',
      machinesText: site.kind === 'HANGAR' ? (here.length ? 'Тут: ' + here.join(', ') : 'Техніки тут ще немає') + ' · заправної бочки немає' : 'Зерно й ресурси прив\'язуються до складу наступним етапом',
    };
  });
  const forSale = siteCatalog.filter((site) => (site.kind === 'HANGAR_FOR_SALE' || site.kind === 'WAREHOUSE_FOR_SALE') && site.oblastId === oblastId
    && !logistics.sites.some((item) => item.siteId === site.id)).map((site) => {
    if (site.kind !== 'HANGAR_FOR_SALE' && site.kind !== 'WAREHOUSE_FOR_SALE') throw new Error('SITE_KIND');
    const nearestField = myFields.map((field) => ({ field, km: roadKm(logistics.fieldPoints[field.fieldId]!, site.lonLat) })).sort((a, b) => a.km - b.km)[0];
    const station = nearestStation([site.lonLat[0], site.lonLat[1]], site.oblastId);
    return {
      siteId: site.id, name: site.name,
      detailText: formatNumber(site.areaM2) + ' м² · ' + formatNumber(site.capacity) + (site.kind === 'HANGAR_FOR_SALE' ? ' місць для техніки' : ' т') + ' · б/в'
        + (nearestField ? ' · ' + formatNumber(nearestField.km, 1) + ' км до поля «' + names(nearestField.field.fieldId) + '»' : '')
        + (station ? ' · ' + formatNumber(roadKm(site.lonLat, station.lonLat), 1) + ' км до ' + station.name : ''),
      priceText: formatMoney(site.priceUah),
      availability: state.balance.UAH >= site.priceUah ? ok : explainRefusal('INSUFFICIENT_FUNDS'),
    };
  });
  const build = state.fields.filter((field) => field.tenure === 'OWNED').map((field) => ({
    fieldId: field.fieldId, fieldName: names(field.fieldId),
    types: buildingTypes.map((type) => ({
      id: type.id,
      label: type.name + ' · ' + formatMoney(type.priceUah) + ' · ' + Math.round(type.buildHours / 24) + ' діб',
      availability: !logistics.fieldPoints[field.fieldId] ? explainRefusal('STOP_POINT_MISSING')
        : logistics.sites.filter((site) => site.fieldId === field.fieldId).length >= 2 ? explainRefusal('PARCEL_SITE_LIMIT')
          : state.balance.UAH < type.priceUah ? explainRefusal('INSUFFICIENT_FUNDS') : ok,
    })),
  }));
  const dealer = siteCatalog.find((site) => site.kind === 'DEALER' && site.oblastId === oblastId);
  return {
    owned, forSale, build,
    tanks: fuelTanks.map((tank) => ({ id: tank.id, name: tank.name, priceText: formatMoney(tank.priceUah), reason: explainRefusal('NEEDS_OWN_TRANSPORT').reason ?? '' })),
    dealerText: dealer ? dealer.name : 'У цій області ще немає АЗС і дилера',
    hasPoints: siteCatalog.some((site) => site.oblastId === oblastId),
  };
}

export function dealerHeading(state: WorldStateV41 | undefined): { title: string; note: string } | null {
  if (!state?.logistics) return null;
  const oblastId = state.fields.find((field) => field.tenure !== 'NONE')?.oblastId ?? state.fields[0]?.oblastId;
  const dealer = siteCatalog.find((site) => site.kind === 'DEALER' && site.oblastId === oblastId);
  if (!dealer) return { title: 'Дилер техніки', note: 'У цій області ще немає АЗС і дилера.' };
  return { title: dealer.name, note: 'Куплена техніка чекатиме на майданчику дилера в ' + (cityOf(dealer.name) === 'Біла Церква' ? 'Білій Церкві' : cityOf(dealer.name)) + ' (у тракторі ' + DEALER_START_FUEL_LITERS + ' л). Забрати можна своїм трактористом.' };
}


export interface MapMarkerView { id: string; kind: 'station' | 'dealer' | 'sale' | 'mine' | 'machine'; lonLat: [number, number]; label: string; title: string }

/** Маркери карти області (DEC-118): АЗС, дилер, об'єкти на продаж, мої ангари й склади, моя техніка. */
export function selectRegionMarkers(state: WorldStateV41 | undefined, oblastId: string): MapMarkerView[] {
  const logistics = state?.logistics;
  if (!state || !logistics) return [];
  const owned = new Set(logistics.sites.map((site) => site.siteId));
  const markers: MapMarkerView[] = siteCatalog.filter((site) => site.oblastId === oblastId && !owned.has(site.id)).map((site) => ({
    id: site.id,
    kind: site.kind === 'FUEL_STATION' ? 'station' as const : site.kind === 'DEALER' ? 'dealer' as const : 'sale' as const,
    lonLat: [site.lonLat[0], site.lonLat[1]] as [number, number],
    label: site.kind === 'FUEL_STATION' ? 'АЗС' : site.kind === 'DEALER' ? 'Дилер' : 'На продаж',
    title: site.kind === 'FUEL_STATION' ? site.name + ' · ' + formatNumber(stationFuelPrice(state, site.id), 2) + ' ₴/л'
      : site.kind === 'DEALER' ? site.name : site.name + ' · на продаж · ' + formatMoney(site.priceUah),
  }));
  for (const site of logistics.sites) {
    const siteOblast = siteCatalog.find((item) => item.id === site.siteId)?.oblastId ?? state.fields.find((field) => field.fieldId === site.fieldId)?.oblastId;
    if (siteOblast !== oblastId) continue;
    markers.push({ id: site.siteId, kind: 'mine', lonLat: [site.lonLat[0], site.lonLat[1]], label: site.kind === 'HANGAR' ? 'Мій ангар' : 'Мій склад',
      title: site.name + (site.readyAtMinute > state.gameMinute ? ' · будується' : '') });
  }
  for (const machine of state.machines) {
    if (!selfPropelled(machine.modelId)) continue;
    const lonLat = machineLonLat(state, machine.unitId);
    const place = selectMachinePlace(state, machine.unitId);
    if (!lonLat || !place) continue;
    markers.push({ id: machine.unitId, kind: 'machine', lonLat, label: getMachine(machine.modelId).name, title: getMachine(machine.modelId).name + ' · ' + place.placeText });
  }
  return markers;
}


/** Карта країни показує лише мої об'єкти й техніку (DEC-118). */
export function selectCountryMarkers(state: WorldStateV41 | undefined): MapMarkerView[] {
  if (!state?.logistics) return [];
  const oblasts = new Set(state.fields.map((field) => field.oblastId));
  const seen = new Set<string>();
  return [...oblasts].flatMap((oblastId) => selectRegionMarkers(state, oblastId))
    .filter((marker) => (marker.kind === 'mine' || marker.kind === 'machine') && !seen.has(marker.id) && seen.add(marker.id));
}
