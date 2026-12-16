import { getRisk } from '../data/catalog';
import { assumptions } from './config';
import { moodLevel } from './mood';
import { uniform01 } from './random';
import type { OwnedMachine, Worker } from './types';

export function machineFaultChance(machine: OwnedMachine, operator: Worker | undefined): number {
  const risk = getRisk('MACHINE_FAULT');
  const condition = 1 + (100 - machine.conditionPct) / risk.conditionDivisor.value;
  const overdue = machine.hoursSinceTo250 > assumptions.to250IntervalEngineHours
    ? risk.overdueToMultiplier.value : 1;
  const mood = operator ? assumptions.moodFaultMultiplier[moodLevel(operator.moodPct)] : 1;
  return Math.min(1, risk.baseChancePerEngineHour.value * condition * overdue * mood);
}

export function creditMachineHours(machine: OwnedMachine, hours: number): void {
  const normal = Math.min(hours, Math.max(0, assumptions.to250IntervalEngineHours - machine.hoursSinceTo250));
  const wear = normal + (hours - normal) * assumptions.overdueTo250WearMultiplier;
  machine.engineHours += hours;
  machine.hoursSinceTo250 += hours;
  machine.conditionPct = Math.max(10, machine.conditionPct - wear * assumptions.machineWearPercentPerEngineHour);
}

export function rollMachineFault(
  machine: OwnedMachine, operator: Worker | undefined, seed: number, hour: number, atMinute: number,
): boolean {
  if (machine.fault === undefined || machine.fault !== null) return false;
  if (uniform01(`${seed}:fault:${machine.unitId}:${hour}`) >= machineFaultChance(machine, operator)) return false;
  const [minDays, maxDays] = getRisk('MACHINE_FAULT').repairDays.value;
  const repairDays = minDays + Math.floor(uniform01(`${seed}:repair:${machine.unitId}:${hour}`) * (maxDays - minDays + 1));
  machine.fault = { sinceMinute: atMinute, repairDays, repairCostUah: assumptions.machineRepairCostUah, taskId: null };
  return true;
}

export function machineRepairReadyMinute(machine: OwnedMachine): number | null {
  const fault = machine.fault;
  return fault?.repairStartedAtMinute === undefined ? null : fault.repairStartedAtMinute + fault.repairDays * 1440;
}

export function completeMachineRepair(machine: OwnedMachine, atMinute: number): boolean {
  const ready = machineRepairReadyMinute(machine);
  if (ready === null || ready > atMinute) return false;
  machine.conditionPct = Math.min(100, machine.conditionPct + assumptions.machineRepairConditionGainPct);
  machine.fault = null;
  return true;
}
