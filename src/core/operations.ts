import { contractorLeadMinutes, getCrop, getMachine, getOperation, getAgronomy, getInput } from '../data/catalog';
import { fertilizerPlan, herbicideNeedL, seedNeedKg } from './agronomy';
import { canHitch, machineKind } from './fleet';
import { workerBlockCode } from './staffing';
import { workerWorkRate } from './workerWork';
import { isRainBlocked, weatherForDate } from './weather';
import type {
  CropId, Executor, FieldV40, InputId, MachineId, OperationId, OwnedMachine, WorldStateV40,
} from './types';

export interface SelectedEquipment {
  tractorUnitId?: string;
  implementUnitId?: string;
}

export interface OperationQuote {
  operation: OperationId;
  fieldId: string;
  executor: Executor;
  ok: boolean;
  code: string | null;
  feeUah: number;
  fuelLiters: number;
  hours: number;
  durationMinutes: number;
  inputs: { inputId: InputId; quantity: number }[];
  machineUnitIds: string[];
  operatorWorkerId: string | null;
}

function inputNeeds(field: FieldV40, operation: OperationId, cropId?: CropId, treatment?: 'FOLIAR' | 'INSECT-01'): OperationQuote['inputs'] {
  if (operation === 'SOW' && cropId) return [{ inputId: fieldSeedInput(cropId), quantity: seedNeedKg(field, cropId) }];
  if (operation === 'FERTILIZE' && cropId) {
    if (treatment === 'FOLIAR') return [{ inputId: 'FERT-AN',
      quantity: Math.ceil(getAgronomy(cropId).foliarNkgPerHa / getInput('FERT-AN').activeShare! * field.areaHa) }];
    return fertilizerPlan(field, cropId).map(({ inputId, totalKg }) => ({ inputId, quantity: totalKg }));
  }
  if (operation === 'SPRAY') return treatment === 'INSECT-01'
    ? [{ inputId: 'INSECT-01', quantity: Math.ceil(getInput('INSECT-01').ratePerHa! * field.areaHa * 10) / 10 }]
    : [{ inputId: 'HERB-01', quantity: herbicideNeedL(field) }];
  return [];
}

function fieldSeedInput(cropId: CropId): 'SKU-02' | 'SKU-05' {
  return cropId === 'C-03' ? 'SKU-02' : 'SKU-05';
}

function sowingWindowOpen(cropId: CropId, date: string): boolean {
  const crop = getCrop(cropId);
  const day = date.slice(5);
  return day >= crop.sowingWindow.start && day <= crop.sowingWindow.end;
}

export function ownExecutorFor(
  state: Pick<WorldStateV40, 'machines' | 'activeTasks'>,
  operation: OperationId,
  selected: SelectedEquipment = {},
): { tractor: OwnedMachine | null; implement: OwnedMachine | null; reason: string | null } {
  const busyMachineIds = new Set(state.activeTasks.flatMap((task) => task.kind === 'DELIVERY'
    ? [task.truckUnitId]
    : [...(task.machineUnitIds ?? []), ...(task.machineUnitId ? [task.machineUnitId] : [])]));
  const available = (machine: OwnedMachine) => !busyMachineIds.has(machine.unitId) && !machine.fault && machine.conditionPct > 10;
  const unavailable = (machines: OwnedMachine[], absent: string) => machines.some((machine) => !machine.fault && machine.conditionPct > 10)
    ? 'MACHINE_BUSY' : machines.length ? 'MACHINE_BROKEN' : absent;
  const definition = getOperation(operation);
  if (operation === 'HARVEST') {
    const combines = state.machines.filter((machine) => machine.modelId === 'M-06' && (machine.conditionPct > 10 || machine.fault));
    const combine = combines.find(available) ?? null;
    return { tractor: combine, implement: null, reason: combine ? null : unavailable(combines, 'NO_IMPLEMENT') };
  }
  const modelIds = definition.implementModelIds ?? [definition.implementModelId];
  const implementMachines = state.machines.filter((machine) => modelIds.includes(machine.modelId)
    && (!selected.implementUnitId || machine.unitId === selected.implementUnitId))
    .sort((a, b) => modelIds.indexOf(a.modelId) - modelIds.indexOf(b.modelId));
  const implement = implementMachines.find(available) ?? null;
  if (!implement) return { tractor: null, implement: null, reason: unavailable(implementMachines, 'NO_IMPLEMENT') };
  const implementDefinition = getMachine(implement.modelId);
  const tractors = state.machines
    .filter((machine) => machineKind(getMachine(machine.modelId)) === 'tractor'
      && (!selected.tractorUnitId || machine.unitId === selected.tractorUnitId))
    .sort((a, b) => (getMachine(a.modelId).powerHp ?? 0) - (getMachine(b.modelId).powerHp ?? 0));
  const capable = tractors.filter((machine) => canHitch(getMachine(machine.modelId), implementDefinition));
  const tractor = capable.find(available) ?? null;
  return {
    tractor,
    implement,
    reason: tractor ? null : capable.length
      ? unavailable(capable, 'NO_TRACTOR') : tractors.length > 0 ? 'NO_TRACTOR_POWER' : 'NO_TRACTOR',
  };
}

export function operationDurationMinutes(
  operation: OperationId,
  areaHa: number,
  executor: Executor,
  implementModelId?: MachineId,
): number {
  const definition = getOperation(operation);
  const machine = getMachine(implementModelId ?? definition.implementModelId as MachineId);
  const rate = machine.workRateHaPerHour;
  if (!rate || rate <= 0) throw new Error(`OPERATION_WORK_RATE_MISSING:${definition.implementModelId}`);
  const workMinutes = Math.ceil(areaHa / rate * 60);
  return Math.ceil((workMinutes + (executor === 'CONTRACTOR' ? contractorLeadMinutes : 0)) / 15) * 15;
}

export function quoteOperation(
  state: WorldStateV40,
  fieldId: string,
  operation: OperationId,
  executor: Executor,
  cropId?: CropId,
  continuationTaskId?: string,
  treatment?: 'FOLIAR' | 'INSECT-01',
  selected?: SelectedEquipment,
): OperationQuote {
  let code: string | null = null;
  const originalField = state.fields.find((item) => item.fieldId === fieldId);
  const continuation = state.activeTasks.find((task) => task.kind !== 'DELIVERY' && task.taskId === continuationTaskId
    && task.targetFieldId === fieldId && task.executor === 'OWN');
  const field = originalField && continuation ? { ...originalField,
    areaHa: originalField.areaHa * continuation.remainingMinutes / continuation.durationMinutes } : originalField;
  const safeField = field ?? state.fields[0]!;
  const definition = getOperation(operation);
  const selectedCropId = cropId ?? field?.cropId ?? undefined;
  const needs = field && !continuation ? inputNeeds(field, operation, selectedCropId, treatment) : [];
  const feeUah = executor === 'CONTRACTOR' ? definition.contractorFeeUahPerHa * safeField.areaHa : 0;
  let fuelLiters = 0;
  let hours = 0;
  let durationMinutes = 0;
  let machineUnitIds: string[] = [];
  let operatorWorkerId: string | null = null;

  if (!field) code = 'FIELD_NOT_FOUND';
  else if (continuationTaskId !== undefined && (!continuation || executor !== 'CONTRACTOR'
    || (continuation.kind === 'SOWING' ? 'SOW' : continuation.kind) !== operation)) code = 'OPERATION_BLOCKED';
  else if (field.tenure === 'NONE') code = 'FIELD_NOT_RENTED';
  else if (state.activeTasks.some((task) => task.kind !== 'DELIVERY' && task.targetFieldId === fieldId && task.taskId !== continuationTaskId)) code = 'FIELD_BUSY';

  if (!code && field && !continuation) {
    if ((operation === 'TILL' || operation === 'DISC') && (field.stage !== 'FALLOW' || field.cropId || field.tilled)) {
      code = field.tilled ? 'ALREADY_TILLED' : 'FIELD_NOT_AVAILABLE';
    } else if (operation === 'FERTILIZE'
      && (!selectedCropId || (treatment !== 'FOLIAR' && fertilizerPlan(field, selectedCropId).length === 0))) {
      code = 'NOTHING_TO_APPLY';
    } else if (operation === 'FERTILIZE' && treatment !== 'FOLIAR' && field.stage !== 'FALLOW'
      && !(field.stage === 'GROWING' && field.progressPct < 35)) code = 'FERTILIZE_TOO_LATE';
    else if (operation === 'SOW' && (!field.tilled || field.stage !== 'FALLOW')) code = 'SOIL_NOT_TILLED';
    else if (operation === 'SOW' && cropId && !sowingWindowOpen(cropId, state.calendarDate)) code = 'OUTSIDE_SOWING_WINDOW';
    else if (operation === 'SPRAY' && field.stage !== 'GROWING') code = 'FIELD_NOT_AVAILABLE';
    else if (operation === 'SPRAY' && treatment !== 'INSECT-01' && !field.growth?.weedsControlled
      && field.growth?.weedWindowMissed) code = 'WEED_WINDOW_MISSED';
    else if (operation === 'SPRAY' && treatment !== 'INSECT-01' && (!field.growth || field.growth.weedsControlled
      || field.progressPct < 5 || field.progressPct > 35)) code = 'WEED_WINDOW_NOT_OPEN';
    else if (operation === 'HARVEST' && field.stage !== 'READY') code = 'CROP_NOT_READY';
  }

  if (!code && field) {
    const day = weatherForDate(state.seed, field.oblastId, state.calendarDate);
    if (isRainBlocked(day) || ((operation === 'TILL' || operation === 'DISC' || operation === 'SOW') && field.moisturePct > 85)) {
      code = 'WEATHER_BLOCKED';
    }
  }
  if (!code && needs.some(({ inputId, quantity }) => state.inputs[inputId].quantity < quantity)) {
    code = 'INSUFFICIENT_INPUT';
  }
  if (!code && executor === 'CONTRACTOR' && state.balance.UAH < feeUah) code = 'INSUFFICIENT_FUNDS';

  if (field) {
    const equipment = executor === 'OWN' ? ownExecutorFor(state, operation, selected) : null;
    const machineModel = getMachine(equipment?.implement?.modelId ?? definition.implementModelId as MachineId);
    const rate = machineModel.workRateHaPerHour;
    if (!rate || rate <= 0) throw new Error(`OPERATION_WORK_RATE_MISSING:${definition.implementModelId}`);
    const exactHours = field.areaHa / rate;
    hours = Number(exactHours.toFixed(2));
    if (executor === 'OWN') {
      if (!equipment) throw new Error('OPERATION_EQUIPMENT_MISSING');
      if (!code && equipment.reason) code = equipment.reason;
      if (equipment.tractor) {
        machineUnitIds = [equipment.tractor.unitId];
        const operatorSpecialty = operation === 'HARVEST' ? 'S-02' : 'S-01';
        const isBusy = (workerId: string) => state.activeTasks.some((task) =>
          task.kind !== 'DELIVERY' && task.operatorWorkerId === workerId);
        const worker = state.workers.find((item) => item.specialtyId === operatorSpecialty
          && !workerBlockCode(item) && !isBusy(item.workerId))
          ?? state.workers.find((item) => item.specialtyId === operatorSpecialty && !isBusy(item.workerId))
          ?? state.workers.find((item) => item.specialtyId === operatorSpecialty);
        operatorWorkerId = worker?.workerId ?? null;
        if (!code && !worker) code = 'NO_OPERATOR';
        if (!code && worker && isBusy(worker.workerId)) code = 'OPERATOR_BUSY';
        const operatorCode = workerBlockCode(worker);
        if (!code && operatorCode) code = operatorCode;
        const tractorModel = getMachine(equipment.tractor.modelId);
        if (tractorModel.fuelLitersPerHour === undefined) throw new Error(`OPERATION_FUEL_RATE_MISSING:${tractorModel.id}`);
        fuelLiters = Number((exactHours * tractorModel.fuelLitersPerHour).toFixed(3));
        if (!code && state.fuelStockLiters < fuelLiters) code = 'INSUFFICIENT_FUEL_STOCK';
      }
      if (equipment.implement) machineUnitIds.push(equipment.implement.unitId);
    }
    durationMinutes = operationDurationMinutes(operation, field.areaHa, executor, equipment?.implement?.modelId);
    const operator = state.workers.find((worker) => worker.workerId === operatorWorkerId);
    if (executor === 'OWN' && operator) durationMinutes = Math.ceil(durationMinutes / workerWorkRate(operator));
  }
  return {
    operation, fieldId, executor, ok: code === null, code, feeUah, fuelLiters, hours, durationMinutes,
    inputs: needs, machineUnitIds, operatorWorkerId,
  };
}
