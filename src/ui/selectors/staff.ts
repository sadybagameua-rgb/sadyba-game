import { getSpecialty, machineryCatalog, specialtyIds } from '../../data/catalog';
import type { SpecialtyId, WorldState } from '../../core/types';
import { busyWorkerIds } from '../../core/fleet';
import { checkFireWorkerFor, checkHireWorker, checkTrainWorkerFor, fatigueState, finalSettlementUah, nextPayrollDate, salaryForGrade, trainingCostUah, type FatigueState } from '../../core/staffing';
import { dateForGameMinute } from '../../core/calendar';
import type { MachineId } from '../../core/types';
import { messageForCode } from '../messageForCode';
import type { ActionView } from './fleet';
import { workerIdentity, type PortraitSpec } from './workerIdentity';
import { expectedSalaryUah, isUnderpaid, moodLevel, workerTemperament } from '../../core/mood';
import { assumptions } from '../../core/config';

export interface StaffMemberView { workerId: string; specialtyId: SpecialtyId; name: string; grade: number; monthlySalaryUah: number; busy: boolean; assignment: string;
  fullName: string; portrait: PortraitSpec; hiredOn: string; workedHours: number; fatiguePct: number; fatigue: FatigueState; fatigueText: string;
  training: { targetGrade: number; untilDate: string; remainingDays: number } | null;
  moodPct: number; moodText: string; temperamentText: string; expectedSalaryUah: number; underpaid: boolean;
  raise: { requestedSalaryUah: number; responseDate: string; daysLeft: number } | null;
  notice: { untilDate: string; reason: string } | null;
  train: ActionView & { targetGrade: number | null };
  machines: { machineId: MachineId; name: string; ownedCount: number }[];
  fire: ActionView & { settlementUah: number } }

export function selectStaff(state: WorldState): { members: StaffMemberView[]; monthlyPayrollUah: number; payrollArrearsUah: number; nextPayrollDate: string } {
  const busy = busyWorkerIds(state);
  const machineCounts = new Map<MachineId, number>();
  for (const machine of state.machines) machineCounts.set(machine.modelId, (machineCounts.get(machine.modelId) ?? 0) + 1);
  const members = state.workers.map((worker): StaffMemberView => {
    const specialty = getSpecialty(worker.specialtyId);
    let assignment = 'Вільний';
    if (worker.training) assignment = `На навчанні до ${dateForGameMinute(worker.training.untilMinute)}`;
    else if (busy.has(worker.workerId)) {
      if (state.activeTask?.kind === 'DELIVERY') assignment = `Рейс · ${state.activeTask.truckUnitId}`;
      else if (state.activeTask?.kind === 'HARVEST' && state.activeTask.machineUnitId) assignment = `Збирання ${state.activeTask.targetFieldId} · ${state.activeTask.machineUnitId}`;
      else assignment = 'Зайнятий';
    }
    const machines = specialty.machineIds.map((machineId) => {
      const def = machineryCatalog.find((item) => item.id === machineId)!;
      return { machineId: def.id, name: def.name, ownedCount: machineCounts.get(def.id) ?? 0 };
    });
    const code = checkFireWorkerFor(state, worker, busy.has(worker.workerId));
    const trainingCode = checkTrainWorkerFor(worker, busy.has(worker.workerId), state.balance.UAH);
    const cost = trainingCostUah(worker);
    const fatigue = fatigueState(worker.fatiguePct);
    const fatigueText = { rested: 'Відпочилий', tired: 'Втомлюється', exhausted: 'Виснажений — відпочинок до завтра' }[fatigue];
    const identity = workerIdentity(state.seed, worker);
    const moodText = { good: 'Добрий', ok: 'Нормальний', low: 'Низький', critical: 'Критичний' }[moodLevel(worker.moodPct)];
    const temperamentText = { calm: 'Спокійний', ambitious: 'Амбітний', sensitive: 'Чутливий', diligent: 'Старанний' }[workerTemperament(state.seed, worker)];
    return { workerId: worker.workerId, specialtyId: worker.specialtyId, name: specialty.name, grade: worker.grade,
      moodPct: worker.moodPct, moodText, temperamentText, expectedSalaryUah: expectedSalaryUah(worker), underpaid: isUnderpaid(worker),
      raise: worker.raise ? { requestedSalaryUah: worker.raise.requestedSalaryUah, responseDate: dateForGameMinute(worker.raise.sinceMinute + assumptions.raiseResponseDays * 1440), daysLeft: Math.max(0, Math.ceil((worker.raise.sinceMinute + assumptions.raiseResponseDays * 1440 - state.gameMinute) / 1440)) } : null,
      notice: worker.notice ? { untilDate: dateForGameMinute(worker.notice.untilMinute), reason: worker.notice.reason === 'PAY' ? 'оплата' : 'перевантаження' } : null,
      ...identity, hiredOn: dateForGameMinute(worker.hiredAtMinute), workedHours: worker.workedHours, fatiguePct: worker.fatiguePct, fatigue, fatigueText,
      training: worker.training ? { targetGrade: worker.training.targetGrade, untilDate: dateForGameMinute(worker.training.untilMinute),
        remainingDays: Math.ceil((worker.training.untilMinute - state.gameMinute) / 1440) } : null,
      train: { costUah: cost ?? 0, targetGrade: cost === null ? null : worker.grade + 1, enabled: trainingCode === null, reason: trainingCode ? messageForCode(trainingCode) : null },
      monthlySalaryUah: worker.monthlySalaryUah, busy: busy.has(worker.workerId), assignment, machines,
      fire: { costUah: finalSettlementUah(state, worker), settlementUah: finalSettlementUah(state, worker),
        enabled: code === null, reason: code ? messageForCode(code) : null } };
  });
  return { members, monthlyPayrollUah: members.reduce((sum, member) => sum + member.monthlySalaryUah, 0),
    payrollArrearsUah: state.payrollArrearsUah, nextPayrollDate: nextPayrollDate(state.calendarDate) };
}

export interface HireOfferView { specialtyId: SpecialtyId; name: string; salaryByGrade: [number, number, number, number, number]; hired: boolean; machinesOwned: number; hire: ActionView }
export function selectHireOffers(state: WorldState, gradeBySpecialty: Partial<Record<SpecialtyId, 1|2|3|4|5>>): HireOfferView[] {
  return specialtyIds.map((specialtyId) => {
    const specialty = getSpecialty(specialtyId);
    const salaryByGrade = [1, 2, 3, 4, 5].map((grade) => salaryForGrade(specialtyId, grade as 1|2|3|4|5)) as [number, number, number, number, number];
    const selectedGrade = gradeBySpecialty[specialtyId] ?? 3;
    const code = checkHireWorker(state, specialtyId, selectedGrade);
    return { specialtyId, name: specialty.name, salaryByGrade,
      hired: state.workers.some((worker) => worker.specialtyId === specialtyId),
      machinesOwned: state.machines.filter((machine) => specialty.machineIds.includes(machine.modelId)).length,
      hire: { costUah: 0, enabled: code === null, reason: code ? messageForCode(code) : null } };
  });
}
