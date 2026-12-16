import { assumptions } from '../../core/config';
import { busyMachineUnitIds, checkBuyMachine, checkServiceMachineFor, impliedWorkSpeedKph, machineKind, canHitch, serviceCostUah } from '../../core/fleet';
import type { MachineKind } from '../../core/fleet';
import type { MachineId, SpecialtyId, WorldState, WorldStateV41 } from '../../core/types';
import { getMachine, getSpecialty, machineryCatalog } from '../../data/catalog';
import { workerIdentity, type PortraitSpec } from './workerIdentity';
import { workerBlockCode } from '../../core/staffing';
import { explainRefusal, type ActionAvailability } from './action';
import { formatNumber } from '../format';

type PricedAction = ActionAvailability & { costUah: number };
export interface FleetUnitView {
  unitId: string; modelId: MachineId; name: string; kind: MachineKind; kindLabel: string;
  status: 'working' | 'delivery' | 'broken' | 'idle'; statusText: string;
  conditionPct: number; engineHours: number; hoursSinceTo250: number; to250Due: boolean;
  operator: { workerId: string; label: string; fullName: string; portrait: PortraitSpec; blockCode: string | null; blockText: string | null } | null; operatorNeeded: string;
  simulatedUse: string | null;
  facts: { label: string; value: string }[];
  hitch: { compatible: string[]; note: string };
  actions: { to250: PricedAction; repair: PricedAction };
}

function kindLabel(kind: MachineKind): string {
  return ({ tractor: 'Трактори', harvester: 'Комбайни', implement: 'Причіпне й навісне', truck: 'Вантажівки', loader: 'Навантажувачі', other: 'Інше' })[kind];
}

function factsFor(modelId: MachineId) {
  const def = getMachine(modelId);
  const facts: { label: string; value: string }[] = [];
  if (def.powerHp !== undefined) facts.push({ label: 'Потужність', value: `${def.powerHp} к.с.` });
  if (def.workRateHaPerHour !== undefined) facts.push({ label: 'Продуктивність', value: `${def.workRateHaPerHour} га/год` });
  if (def.workingWidthM !== undefined) {
    facts.push({ label: 'Ширина захвату', value: `${formatNumber(def.workingWidthM)} м` });
    const speed = impliedWorkSpeedKph(def);
    if (speed !== null) facts.push({ label: 'Робоча швидкість', value: `${formatNumber(speed)} км/год` });
  }
  if (def.workRateTonsPerHour !== undefined) facts.push({ label: 'Продуктивність', value: `${def.workRateTonsPerHour} т/год` });
  if (def.workRateCubicMetersPerHour !== undefined) facts.push({ label: 'Продуктивність', value: `${def.workRateCubicMetersPerHour} м³/год` });
  if (def.fuelLitersPerHour !== undefined) facts.push({ label: 'Пальне', value: `${def.fuelLitersPerHour} л/год` });
  if (def.fuelLitersPer100Km !== undefined) facts.push({ label: 'Пальне', value: `${def.fuelLitersPer100Km} л/100 км` });
  if (def.payloadTons !== undefined) facts.push({ label: 'Вантаж', value: `${def.payloadTons} т` });
  if (def.tractorPowerHpMin !== undefined) facts.push({ label: 'Потрібно', value: `Потрібен трактор ≥ ${def.tractorPowerHpMin} к.с.` });
  return facts;
}

function actionView(code: string | null, costUah: number): PricedAction {
  return { costUah, ...(code ? explainRefusal(code) : { enabled: true, reason: null, nextStep: null }) };
}

export function selectFleet(state: WorldState, current?: WorldStateV41): { units: FleetUnitView[]; summary: { total: number; working: number; idle: number; broken: number }; tank: { liters: number; capacityLiters: number } } {
  const busy = current ? new Set(current.activeTasks.flatMap((task) => task.kind === 'DELIVERY'
    ? [task.truckUnitId] : [...(task.machineUnitIds ?? []), ...(task.machineUnitId ? [task.machineUnitId] : [])]))
    : busyMachineUnitIds(state);
  const workers = new Map(state.workers.map((worker) => [worker.specialtyId, worker]));
  const identities = new Map(state.workers.map((worker) => [worker.workerId, workerIdentity(state.seed, worker)]));
  const compatibleByModel = new Map<MachineId, string[]>();
  for (const definition of machineryCatalog) {
    const kind = machineKind(definition);
    if (kind !== 'tractor' && kind !== 'implement') continue;
    compatibleByModel.set(definition.id, state.machines.filter((machine) => {
      const other = getMachine(machine.modelId);
      return kind === 'tractor' ? canHitch(definition, other) : canHitch(other, definition);
    }).map((machine) => machine.unitId));
  }
  const units = state.machines.map((unit): FleetUnitView => {
    const def = getMachine(unit.modelId);
    const kind = machineKind(def);
    const task = current?.activeTasks.find((entry) => entry.kind !== 'DELIVERY'
      && (entry.machineUnitId === unit.unitId || entry.machineUnitIds?.includes(unit.unitId)));
    const assignedWorkerId = task && task.kind !== 'DELIVERY' ? task.operatorWorkerId : undefined;
    const worker = assignedWorkerId ? state.workers.find((item) => item.workerId === assignedWorkerId)
      : workers.get(def.specialtyId as SpecialtyId);
    const identity = worker ? identities.get(worker.workerId) : null;
    const blockCode = workerBlockCode(worker);
    const blockText = blockCode === 'WORKER_TRAINING' ? 'Оператор на навчанні' : blockCode === 'WORKER_EXHAUSTED' ? 'Оператор виснажений' : null;
    let status: FleetUnitView['status'] = busy.has(unit.unitId) ? 'working' : 'idle';
    let statusText = current ? 'Вільний' : 'Вільна';
    if (unit.fault || unit.conditionPct <= 10) {
      status = 'broken';
      statusText = unit.fault?.repairStartedAtMinute !== undefined
        ? (current ? 'У ремонті' : 'Ремонт виконується') : (current ? 'Потребує ремонту' : 'Потрібен ремонт');
    }
    else if (current?.activeTasks.some((task) => task.kind === 'DELIVERY' && task.truckUnitId === unit.unitId)
      || (state.activeTask?.kind === 'DELIVERY' && state.activeTask.truckUnitId === unit.unitId)) { status = 'delivery'; statusText = 'У рейсі'; }
    else if (busy.has(unit.unitId)) statusText = !current && state.activeTask?.kind === 'HARVEST' ? 'Працює: збирання стартового поля' : 'Працює';

    let hitch: FleetUnitView['hitch'] = { compatible: [], note: '—' };
    if (kind === 'tractor') {
      const compatible = compatibleByModel.get(unit.modelId) ?? [];
      hitch = { compatible, note: compatible.length ? '' : 'Немає сумісних знарядь у парку' };
    } else if (kind === 'implement') {
      const compatible = compatibleByModel.get(unit.modelId) ?? [];
      hitch = { compatible, note: compatible.length ? '' : `Потрібен трактор ≥ ${def.tractorPowerHpMin} к.с.` };
    }
    const to250Code = checkServiceMachineFor(unit, busy.has(unit.unitId), state.balance.UAH, 'TO250');
    const repairCode = checkServiceMachineFor(unit, busy.has(unit.unitId), state.balance.UAH, 'REPAIR');
    const simulatedUse = unit.modelId === 'M-06' ? 'Жнива стартового поля' :
      unit.modelId === 'M-22' ? 'Рейси до регіонів' : null;
    return {
      unitId: unit.unitId, modelId: unit.modelId, name: def.name, kind, kindLabel: kindLabel(kind),
      status, statusText, conditionPct: unit.conditionPct, engineHours: unit.engineHours,
      hoursSinceTo250: unit.hoursSinceTo250, to250Due: unit.hoursSinceTo250 >= 250,
      operator: worker && identity ? { workerId: worker.workerId, ...identity, label: `${identity.fullName} · ${getSpecialty(worker.specialtyId).name} · розряд ${worker.grade}`, blockCode, blockText } : null,
      operatorNeeded: '', simulatedUse,
      facts: factsFor(unit.modelId), hitch,
      actions: {
        to250: actionView(to250Code, serviceCostUah('TO250')),
        repair: actionView(repairCode, unit.fault?.repairCostUah ?? serviceCostUah('REPAIR')),
      },
    };
  }).map((item) => ({ ...item, operatorNeeded: getSpecialty(getMachine(item.modelId).specialtyId as SpecialtyId).name }));
  const summary = {
    total: units.length,
    working: units.filter((item) => item.status === 'working' || item.status === 'delivery').length,
    idle: units.filter((item) => item.status === 'idle').length,
    broken: units.filter((item) => item.status === 'broken').length,
  };
  return { units, summary, tank: { liters: state.fuelStockLiters, capacityLiters: assumptions.fuelStoreCapacityLiters } };
}

export interface MachineOfferView { machineId: MachineId; name: string; kind: MachineKind; priceUah: number; facts: FleetUnitView['facts']; operatorNeeded: string; operatorHired: boolean; simulatedUse: string | null; ownedCount: number; buy: PricedAction; balanceAfter: number }
export function selectMachineOffers(state: WorldState): { kind: MachineKind; label: string; offers: MachineOfferView[] }[] {
  const order: { kind: MachineKind; label: string }[] = [
    { kind: 'tractor', label: 'Трактори' }, { kind: 'harvester', label: 'Комбайни' },
    { kind: 'implement', label: 'Причіпне й навісне' }, { kind: 'truck', label: 'Вантажівки' },
    { kind: 'loader', label: 'Навантажувачі' }, { kind: 'other', label: 'Інше' },
  ];
  return order.map((group) => ({
    ...group,
    offers: machineryCatalog.filter((def) => machineKind(def) === group.kind).map((def) => {
      const code = checkBuyMachine(state, def.id);
      const ownedCount = state.machines.filter((item) => item.modelId === def.id).length;
      return {
        machineId: def.id, name: def.name, kind: group.kind, priceUah: def.priceUah, facts: factsFor(def.id),
        operatorNeeded: getSpecialty(def.specialtyId as SpecialtyId).name, operatorHired: state.workers.some((item) => item.specialtyId === def.specialtyId),
        simulatedUse: def.id === 'M-06' ? 'Жнива стартового поля' : def.id === 'M-22' ? 'Рейси до регіонів' : null,
        ownedCount, buy: actionView(code, def.priceUah), balanceAfter: state.balance.UAH - def.priceUah,
      };
    }),
  }));
}
