import { describe, expect, it } from 'vitest';
import { buildingTypes, fuelTanks, getMachine, siteCatalog } from '../data/catalog';
import { makeWorker } from '../testUtils/workerFixture';
import { executeV41Command, executeV41TimeCommand } from './engineV41';
import { createInitialStateV40 } from './initialStateV40';
import {
  checkOwnOperationPlacement, machineLonLat, migrateLogistics, quoteRoute, roadKm, stationFuelPrice, totalTankFuel,
  type LogisticsCommand,
} from './logistics';
import { marketPrice } from './market';
import { executeOwnFieldOperationV41 } from './ownOperation';
import { deserializeSaveV41, serializeSaveV41 } from './save';
import { migrateToV41 } from './saveV41Migration';
import type { WorldStateV41 } from './types';

const FIELD_POINT: [number, number] = [30.8526, 49.8026];
let sequence = 0;
const command = <T extends LogisticsCommand['commandType']>(commandType: T, payload: Extract<LogisticsCommand, { commandType: T }>['payload'], state: WorldStateV41) =>
  ({ commandKey: 'logi-' + (sequence += 1), commandType, payload, issuedAtGameMinute: state.gameMinute }) as Extract<LogisticsCommand, { commandType: T }>;

function fixture(options: { fuelStock?: number; owned?: boolean } = {}): WorldStateV41 {
  const v40 = createInitialStateV40(20260301, 'UA-32');
  const field = v40.fields[0]!;
  field.tenure = options.owned === false ? 'LEASED' : 'OWNED';
  field.leaseUntilMinute = options.owned === false ? 365 * 1440 : null;
  v40.machines = [
    { unitId: 'tractor', modelId: 'M-01', conditionPct: 100, engineHours: 0, hoursSinceTo250: 0 },
    { unitId: 'disc', modelId: 'M-19', conditionPct: 100, engineHours: 0, hoursSinceTo250: 0 },
  ];
  v40.workers = [makeWorker({ workerId: 'driver', specialtyId: 'S-01' })];
  if (options.fuelStock) {
    v40.fuelStockLiters = options.fuelStock;
    v40.processedCommandKeys.push('fixture-fuel');
    v40.fuelMovements.push({ movementId: 'fixture-fuel', minute: 0, direction: 'IN', liters: options.fuelStock, reason: 'Закупівля пального' });
  }
  return migrateLogistics(migrateToV41(v40), { [field.fieldId]: FIELD_POINT });
}

function atDealer(state: WorldStateV41): WorldStateV41 {
  for (const [unitId, placement] of Object.entries(state.logistics!.machines)) {
    placement.location = { kind: 'DEALER', siteId: 'DL-01', sinceMinute: state.gameMinute };
    placement.fuelLiters = unitId === 'tractor' ? 25 : 0;
  }
  return state;
}

function run(state: WorldStateV41, cmd: LogisticsCommand) {
  return executeV41Command(state, cmd);
}

function advance(state: WorldStateV41, minutes: number) {
  const result = executeV41TimeCommand(state, { commandKey: 'time-' + (sequence += 1), commandType: 'ADVANCE_TIME', payload: { minutes }, issuedAtGameMinute: state.gameMinute });
  expect(result.code).toBe('OK');
  return result;
}

describe('логістика DEC-118 — рушій', () => {
  it('мігрує старий сейв: техніка на краю поля, спільне пальне — у бак, залишок — компенсація', async () => {
    const state = fixture({ fuelStock: 100 });
    const price = marketPrice(state, 'SKU-55');
    expect(state.logistics!.machines.tractor).toMatchObject({ location: { kind: 'FIELD_EDGE', fieldId: state.fields[0]!.fieldId }, fuelLiters: 55, hitchedToUnitId: null });
    expect(state.logistics!.machines.disc!.fuelLiters).toBe(0);
    expect(state.fuelStockLiters).toBe(0);
    const compensation = state.ledger.find((entry) => entry.key === 'logistics-migration-fuel')!;
    expect(compensation.kind).toBe('INCOME');
    expect(compensation.amount).toBeCloseTo(45 * price, 2);
    expect(compensation.description).toContain('45 л');
    const restored = await deserializeSaveV41(await serializeSaveV41(state));
    expect(restored.logistics).toEqual(state.logistics);
  });

  it('купує готовий ангар: гроші, власність, зникає з продажу', () => {
    const state = fixture();
    const hangar = siteCatalog.find((site) => site.id === 'HG-01')!;
    const result = run(state, command('BUY_SITE', { siteId: 'HG-01' }, state));
    expect(result.ok).toBe(true);
    expect(result.state.balance.UAH).toBeCloseTo(state.balance.UAH - 1_950_000, 2);
    expect(result.state.ledger.at(-1)!.description).toBe('Купівля: ' + hangar.name);
    expect(result.state.logistics!.sites).toEqual([expect.objectContaining({ siteId: 'HG-01', kind: 'HANGAR', capacity: 8, origin: 'BOUGHT' })]);
    expect(run(result.state, command('BUY_SITE', { siteId: 'HG-01' }, result.state)).code).toBe('SITE_NOT_FOR_SALE');
    expect(run(state, command('BUY_SITE', { siteId: 'ST-01' }, state)).code).toBe('SITE_NOT_FOR_SALE');
  });

  it('будує лише на власній ділянці, за реальний час, і до завершення не приймає техніку', () => {
    expect(buildingTypes.map((type) => [type.id, type.priceUah, type.buildHours])).toEqual([
      ['BLD-HG-S', 835200, 504], ['BLD-HG-M', 1620000, 720], ['BLD-WH-M', 3187800, 1080],
    ]);
    const leased = fixture({ owned: false });
    expect(run(leased, command('BUILD_SITE', { fieldId: leased.fields[0]!.fieldId, buildingTypeId: 'BLD-HG-M' }, leased)).code).toBe('BUILD_NEEDS_OWNED_PARCEL');
    const state = fixture();
    const fieldId = state.fields[0]!.fieldId;
    const built = run(state, command('BUILD_SITE', { fieldId, buildingTypeId: 'BLD-HG-M' }, state));
    expect(built.ok).toBe(true);
    const site = built.state.logistics!.sites[0]!;
    expect(site).toMatchObject({ kind: 'HANGAR', origin: 'BUILT', readyAtMinute: state.gameMinute + 720 * 60, lonLat: FIELD_POINT });
    expect(built.state.balance.UAH).toBeCloseTo(state.balance.UAH - 1_620_000, 2);
    built.state.logistics!.machines.tractor!.location = { kind: 'FIELD_EDGE', fieldId, sinceMinute: 0 };
    built.state.logistics!.machines.tractor!.fuelLiters = 55;
    const early = quoteRoute(built.state, { unitId: 'tractor', stops: [{ kind: 'SITE', siteId: 'ST-01' }, { kind: 'SITE', siteId: site.siteId }] });
    expect(early.code).toBe('SITE_UNDER_CONSTRUCTION');
    const later = advance(built.state, 720 * 60);
    expect(later.events.some((event) => event.includes('збудовано'))).toBe(true);
    expect(later.state.logistics!.sites[0]!.completionAnnounced).toBe(true);
  });

  it('бочку в дилера купити не можна — потрібен власний транспорт', () => {
    const state = fixture();
    expect(fuelTanks.map((tank) => [tank.id, tank.priceUah, tank.sellerSiteId])).toEqual([['TK-2000', 56300, 'DL-01'], ['TK-5000', 114400, 'DL-01']]);
    const result = run(state, command('BUY_FUEL_TANK', { tankId: 'TK-2000' }, state));
    expect(result).toMatchObject({ ok: false, code: 'NEEDS_OWN_TRANSPORT' });
    expect(result.state).toBe(state);
  });

  it('причеплює лише в одному місці й лише до досить потужного трактора', () => {
    const state = atDealer(fixture());
    state.logistics!.machines.disc!.location = { kind: 'FIELD_EDGE', fieldId: state.fields[0]!.fieldId, sinceMinute: 0 };
    expect(run(state, command('HITCH', { tractorUnitId: 'tractor', implementUnitId: 'disc' }, state)).code).toBe('NOT_SAME_PLACE');
    const together = atDealer(fixture());
    const hitched = run(together, command('HITCH', { tractorUnitId: 'tractor', implementUnitId: 'disc' }, together));
    expect(hitched.ok).toBe(true);
    expect(hitched.state.logistics!.machines.disc!.hitchedToUnitId).toBe('tractor');
    const weak = atDealer(fixture());
    weak.machines.push({ unitId: 'big-disc', modelId: 'M-13', conditionPct: 100, engineHours: 0, hoursSinceTo250: 0, fault: null });
    migrateLogistics(weak);
    expect(run(weak, command('HITCH', { tractorUnitId: 'tractor', implementUnitId: 'big-disc' }, weak)).code).toBe('NO_TRACTOR_POWER');
  });

  it('везе трактор із бороною: дилер → АЗС Кагарлик (заправка до повного) → поле, у дорозі — ROAD', async () => {
    const start = atDealer(fixture());
    const hitched = run(start, command('HITCH', { tractorUnitId: 'tractor', implementUnitId: 'disc' }, start)).state;
    const fieldId = hitched.fields[0]!.fieldId;
    expect(roadKm(siteCatalog.find((site) => site.id === 'ST-01')!.lonLat, FIELD_POINT)).toBe(8.3);
    // напряму з дилера доїхати можна, але на дорогу + дискування (44,3 л) пального не вистачить
    const direct = quoteRoute(hitched, { unitId: 'tractor', stops: [{ kind: 'FIELD', fieldId }] });
    expect(direct.ok).toBe(true);
    expect(direct.fuelAtEnd).toBeLessThan(44.3);
    const empty = structuredClone(hitched);
    empty.logistics!.machines.tractor!.fuelLiters = 5;
    expect(quoteRoute(empty, { unitId: 'tractor', stops: [{ kind: 'FIELD', fieldId }] }).code).toBe('NOT_ENOUGH_FUEL_FOR_TRIP');
    const payload = { unitId: 'tractor', stops: [{ kind: 'SITE', siteId: 'ST-01' }, { kind: 'FIELD', fieldId }] as const, refuelAt: { stopIndex: 0, liters: 'FULL' as const } };
    const quote = quoteRoute(hitched, { ...payload, stops: [...payload.stops] });
    expect(quote.ok).toBe(true);
    expect(quote.legs.map((leg) => [leg.distanceKm, leg.minutes, leg.fuelLiters])).toEqual([[67.1, 162, 13.4], [8.3, 20, 1.7]]);
    expect(quote.legs[0]!.refuelLiters).toBe(43.4);
    const price = stationFuelPrice(hitched, 'ST-01');
    const moved = run(hitched, command('MOVE_MACHINE', { ...payload, stops: [...payload.stops] }, hitched));
    expect(moved.code).toBe('OK');
    expect(moved.state.logistics!.machines.tractor).toMatchObject({ location: { kind: 'ROAD' }, fuelLiters: 11.6 });
    expect(moved.state.logistics!.machines.disc!.location.kind).toBe('ROAD');
    const halfway = advance(moved.state, 90);
    const point = machineLonLat(halfway.state, 'tractor')!;
    expect(point[0]).toBeGreaterThan(30.108);
    expect(point[0]).toBeLessThan(30.823);
    const saved = await deserializeSaveV41(await serializeSaveV41(halfway.state));
    expect(saved.logistics!.machines.tractor!.location.kind).toBe('ROAD');
    const atStation = advance(halfway.state, 75);
    expect(atStation.state.logistics!.machines.tractor).toMatchObject({ location: { kind: 'STATION', siteId: 'ST-01' }, fuelLiters: 55 });
    expect(atStation.state.ledger.at(-1)).toMatchObject({ kind: 'EXPENSE', amount: Math.round(43.4 * price * 100) / 100, description: 'Пальне · АЗС · Кагарлик · 43,4 л' });
    const arrived = advance(atStation.state, 45);
    expect(arrived.state.logistics!.machines.tractor).toMatchObject({ location: { kind: 'FIELD_EDGE', fieldId }, fuelLiters: 53.3 });
    expect(arrived.state.logistics!.machines.disc!.location).toMatchObject({ kind: 'FIELD_EDGE', fieldId });
    expect(arrived.state.logistics!.journeys).toEqual([]);
    expect(checkOwnOperationPlacement(arrived.state, fieldId, 'tractor', ['disc'], 44.3).code).toBeNull();
    expect(checkOwnOperationPlacement(arrived.state, fieldId, 'tractor', ['disc'], 60).code).toBe('NOT_ENOUGH_FUEL_IN_TANK');
    // інваріант: пальне в баках змінилося лише дорогою й заправкою
    expect(totalTankFuel(arrived.state)).toBeCloseTo(25 - 13.4 + 43.4 - 1.7, 3);
  });

  it('дискування бере пальне з бака трактора на полі, а після роботи трактор сам їде в ангар', () => {
    let state = fixture();
    const field = state.fields[0]!;
    field.areaHa = 6.2;
    state = run(state, command('BUY_SITE', { siteId: 'HG-01' }, state)).state;
    state.logistics!.machines.tractor!.fuelLiters = 53.3;
    state.logistics!.machines.disc!.hitchedToUnitId = 'tractor';
    const stock = state.fuelStockLiters;
    const disc = { commandKey: 'disc-own', commandType: 'DISC_FIELD' as const, payload: { fieldId: field.fieldId, executor: 'OWN' as const, tractorUnitId: 'tractor', implementUnitId: 'disc' }, issuedAtGameMinute: state.gameMinute };
    const unhitched = structuredClone(state);
    unhitched.logistics!.machines.disc!.hitchedToUnitId = null;
    expect(executeOwnFieldOperationV41(unhitched, disc, undefined).code).toBe('IMPLEMENT_NOT_HITCHED');
    const dry = structuredClone(state);
    dry.logistics!.machines.tractor!.fuelLiters = 20;
    expect(executeOwnFieldOperationV41(dry, disc, undefined).code).toBe('NOT_ENOUGH_FUEL_IN_TANK');
    const started = executeOwnFieldOperationV41(state, disc, undefined);
    expect(started.code).toBe('OK');
    const working = started.state as WorldStateV41;
    expect(working.fuelStockLiters).toBe(stock);
    expect(working.fuelMovements.some((movement) => movement.movementId === 'disc-own')).toBe(false);
    expect(working.logistics!.machines.tractor!.fuelLiters).toBeCloseTo(53.3 - 6.2 / 1.4 * 10, 2);
    expect(working.logistics!.pendingReturns).toEqual([expect.objectContaining({ unitId: 'tractor', to: { kind: 'SITE', siteId: 'HG-01' } })]);
    let later = advance(working, 6 * 60);
    later = advance(later.state, 60);
    expect(later.state.fields[0]!.tilled).toBe(true);
    expect(later.state.logistics!.machines.tractor!.location).toMatchObject({ kind: 'HANGAR', siteId: 'HG-01' });
    expect(later.state.logistics!.machines.disc!.location).toMatchObject({ kind: 'HANGAR', siteId: 'HG-01' });
    expect(later.state.logistics!.machines.tractor!.fuelLiters).toBeCloseTo(7.6, 1);
    expect(later.state.fuelStockLiters).toBe(stock);
  });

  it('знаряддя без трактора не їде, а техніка в дилера чи не на полі не працює', () => {
    const state = atDealer(fixture());
    const fieldId = state.fields[0]!.fieldId;
    expect(quoteRoute(state, { unitId: 'disc', stops: [{ kind: 'FIELD', fieldId }] }).code).toBe('IMPLEMENT_NEEDS_TRACTOR');
    expect(checkOwnOperationPlacement(state, fieldId, 'tractor', ['disc'], 1).code).toBe('IMPLEMENT_NOT_HITCHED');
    state.logistics!.machines.disc!.hitchedToUnitId = 'tractor';
    expect(checkOwnOperationPlacement(state, fieldId, 'tractor', ['disc'], 1).code).toBe('MACHINE_NOT_AT_FIELD');
    state.workers = [];
    expect(quoteRoute(state, { unitId: 'tractor', stops: [{ kind: 'SITE', siteId: 'ST-03' }, { kind: 'FIELD', fieldId }] }).code).toBe('NO_DRIVER');
  });

  it('просто неба машина зношується, а в дилера після 7 діб платимо за стоянку', () => {
    const outdoor = fixture();
    const later = advance(outdoor, 10 * 1440);
    expect(later.state.machines.find((machine) => machine.unitId === 'tractor')!.conditionPct).toBeLessThan(100);
    const dealer = atDealer(fixture());
    const fees = advance(dealer, 10 * 1440);
    const feeEntries = fees.state.ledger.filter((entry) => entry.key.startsWith('logistics-dealer-fee-'));
    expect(feeEntries.length).toBeGreaterThanOrEqual(2);
    expect(feeEntries[0]!.amount).toBe(600);
    expect(fees.state.machines.find((machine) => machine.unitId === 'tractor')!.conditionPct).toBe(100);
    expect(getMachine('M-01')).toMatchObject({ fuelTankLiters: 55, roadSpeedKph: 25, roadFuelLitersPerKm: 0.2 });
  });
});
