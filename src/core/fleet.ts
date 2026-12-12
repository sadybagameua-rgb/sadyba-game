import { getMachine } from '../data/catalog';
import type { MachineDefinition } from '../data/catalog';
import { assumptions } from './config';
import type { MachineId, OwnedMachine, Worker, WorldState } from './types';

export type MachineKind = 'tractor' | 'harvester' | 'implement' | 'truck' | 'loader' | 'other';

export function impliedWorkSpeedKph(def: MachineDefinition): number | null {
  if (def.workingWidthM === undefined || def.workRateHaPerHour === undefined) return null;
  return Math.round(def.workRateHaPerHour * 100 / def.workingWidthM) / 10;
}

export function machineKind(def: MachineDefinition): MachineKind {
  if (def.powerHp !== undefined) return 'tractor';
  if (def.tractorPowerHpMin !== undefined) return 'implement';
  if (def.fuelLitersPer100Km !== undefined) return 'truck';
  if (def.workRateTonsPerHour !== undefined) return 'loader';
  if (def.workRateHaPerHour !== undefined) return 'harvester';
  return 'other';
}

export function busyMachineUnitIds(state: WorldState): Set<string> {
  const busy = new Set<string>();
  if (!state.activeTask) return busy;
  if (state.activeTask.kind === 'DELIVERY') busy.add(state.activeTask.truckUnitId);
  else if (state.activeTask.machineUnitId) busy.add(state.activeTask.machineUnitId);
  return busy;
}

export function busyWorkerIds(state: WorldState): Set<string> {
  const busy = new Set(state.workers.filter((worker) => worker.training !== null).map((worker) => worker.workerId));
  if (!state.activeTask) return busy;
  if (state.activeTask.kind === 'DELIVERY') {
    const worker = state.workers.find((item) => item.specialtyId === 'S-04');
    if (worker) busy.add(worker.workerId);
  } else if (state.activeTask.machineUnitId) {
    const task = state.activeTask;
    const machine = state.machines.find((item) => item.unitId === task.machineUnitId);
    if (machine) {
      const specialtyId = getMachine(machine.modelId).specialtyId;
      const worker = state.workers.find((item) => item.specialtyId === specialtyId);
      if (worker) busy.add(worker.workerId);
    }
  }
  return busy;
}

export function operatorFor(state: WorldState, unitId: string): Worker | null {
  const machine = state.machines.find((item) => item.unitId === unitId);
  if (!machine) return null;
  const specialtyId = getMachine(machine.modelId).specialtyId;
  return state.workers.find((item) => item.specialtyId === specialtyId) ?? null;
}

export function canHitch(tractor: MachineDefinition, implement: MachineDefinition): boolean {
  return tractor.powerHp !== undefined
    && implement.tractorPowerHpMin !== undefined
    && tractor.powerHp >= implement.tractorPowerHpMin;
}

export function checkBuyMachine(state: WorldState, machineId: MachineId): string | null {
  const machine = getMachine(machineId);
  if (state.balance.UAH < machine.priceUah) return 'INSUFFICIENT_FUNDS';
  return null;
}

export function checkServiceMachine(state: WorldState, unitId: string, serviceType: 'TO250' | 'REPAIR'): string | null {
  const machine = state.machines.find((item) => item.unitId === unitId);
  return checkServiceMachineFor(machine, busyMachineUnitIds(state).has(unitId), state.balance.UAH, serviceType);
}

export function checkServiceMachineFor(machine: OwnedMachine | undefined, busy: boolean, balanceUah: number, serviceType: 'TO250' | 'REPAIR'): string | null {
  if (!machine) return 'MACHINE_NOT_FOUND';
  const repairingFault = serviceType === 'REPAIR' && machine.fault !== undefined && machine.fault !== null;
  if (machine.fault?.repairStartedAtMinute !== undefined) return 'MACHINE_BUSY';
  if (busy && !repairingFault) return 'MACHINE_BUSY';
  if (serviceType === 'TO250') {
    if (machine.hoursSinceTo250 < 250) return 'TO250_NOT_DUE';
  } else if (machine.conditionPct >= 100 && !repairingFault) {
    return 'MACHINE_REPAIR_NOT_NEEDED';
  }
  if (balanceUah < (serviceType === 'REPAIR' && machine.fault ? machine.fault.repairCostUah : serviceCostUah(serviceType))) return 'INSUFFICIENT_FUNDS';
  return null;
}

export function serviceCostUah(serviceType: 'TO250' | 'REPAIR'): number {
  return serviceType === 'TO250' ? assumptions.to250ServiceCostUah : assumptions.machineRepairCostUah;
}
