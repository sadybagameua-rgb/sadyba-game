import { getSpecialty, machineryCatalog, specialtyIds } from '../../data/catalog';
import type { SpecialtyId, WorldState } from '../../core/types';
import { busyWorkerIds } from '../../core/fleet';
import { checkFireWorker, checkHireWorker, finalSettlementUah, nextPayrollDate, salaryForGrade } from '../../core/staffing';
import type { MachineId } from '../../core/types';
import { messageForCode } from '../messageForCode';
import type { ActionView } from './fleet';

export interface StaffMemberView { workerId: string; specialtyId: SpecialtyId; name: string; grade: number; monthlySalaryUah: number; busy: boolean; assignment: string;
  machines: { machineId: MachineId; name: string; ownedCount: number }[];
  fire: ActionView & { settlementUah: number } }

export function selectStaff(state: WorldState): { members: StaffMemberView[]; monthlyPayrollUah: number; payrollArrearsUah: number; nextPayrollDate: string } {
  const busy = busyWorkerIds(state);
  const members = state.workers.map((worker): StaffMemberView => {
    const specialty = getSpecialty(worker.specialtyId);
    let assignment = 'Вільний';
    if (busy.has(worker.workerId)) {
      if (state.activeTask?.kind === 'DELIVERY') assignment = `Рейс · ${state.activeTask.truckUnitId}`;
      else if (state.activeTask?.kind === 'HARVEST' && state.activeTask.machineUnitId) assignment = `Збирання ${state.activeTask.targetFieldId} · ${state.activeTask.machineUnitId}`;
      else assignment = 'Зайнятий';
    }
    const machines = specialty.machineIds.map((machineId) => {
      const def = machineryCatalog.find((item) => item.id === machineId)!;
      return { machineId: def.id, name: def.name, ownedCount: state.machines.filter((item) => item.modelId === def.id).length };
    });
    const code = checkFireWorker(state, worker.workerId);
    return { workerId: worker.workerId, specialtyId: worker.specialtyId, name: specialty.name, grade: worker.grade,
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
