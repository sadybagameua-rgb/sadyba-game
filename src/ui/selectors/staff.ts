import { getSpecialty, machineryCatalog, specialtyIds } from '../../data/catalog';
import type { SpecialtyId, Temperament, WorldState } from '../../core/types';
import { busyWorkerIds } from '../../core/fleet';
import { checkFireWorkerFor, checkHireWorker, checkTrainWorkerFor, fatigueState, finalSettlementUah, nextPayrollDate, salaryForGrade, trainingCostUah, workerForHire, type FatigueState } from '../../core/staffing';
import { dateForGameMinute } from '../../core/calendar';
import type { MachineId } from '../../core/types';
import { explainRefusal, type ActionAvailability } from './action';
import { humanizeLogLine } from './labels';
import { workerIdentity, type PortraitSpec } from './workerIdentity';
import { checkDeclineRaise, checkGrantRaise, expectedSalaryUah, isUnderpaid, moodLevel, workerTemperament, type MoodLevel } from '../../core/mood';
import { assumptions } from '../../core/config';
import { startingWorkerMood } from '../../core/workerWork';

type StaffAction = ActionAvailability & { costUah: number };
export interface StaffMemberView { workerId: string; specialtyId: SpecialtyId; name: string; grade: number; monthlySalaryUah: number; busy: boolean; assignment: string;
  fullName: string; portrait: PortraitSpec; hiredOn: string; workedHours: number; fatiguePct: number; fatigue: FatigueState; fatigueText: string;
  training: { targetGrade: number; untilDate: string; remainingDays: number } | null;
  sickUntilDate: string | null;
  moodPct: number; moodText: string; temperamentText: string; expectedSalaryUah: number; underpaid: boolean;
  temperament: Temperament; mood: { pct: number; level: MoodLevel; text: string };
  raise: { requestedSalaryUah: number; responseDate: string; sinceDate: string; daysLeft: number; grant: StaffAction; decline: StaffAction } | null;
  notice: { untilDate: string; daysLeft: number; reason: 'PAY' | 'OVERLOAD'; reasonText: string; canRetainWithRaise: boolean; retain: StaffAction | null } | null;
  train: StaffAction & { targetGrade: number | null };
  machines: { machineId: MachineId; name: string; ownedCount: number }[];
  fire: StaffAction & { settlementUah: number } }

export function selectStaff(state: WorldState): { members: StaffMemberView[]; monthlyPayrollUah: number; payrollArrearsUah: number; nextPayrollDate: string } {
  const busy = busyWorkerIds(state);
  const machineCounts = new Map<MachineId, number>();
  for (const machine of state.machines) machineCounts.set(machine.modelId, (machineCounts.get(machine.modelId) ?? 0) + 1);
  const members = state.workers.map((worker): StaffMemberView => {
    const specialty = getSpecialty(worker.specialtyId);
    let assignment = 'Вільний';
    if (worker.sickUntilMinute && worker.sickUntilMinute > state.gameMinute) assignment = `На лікарняному до ${dateForGameMinute(worker.sickUntilMinute)}`;
    else if (worker.training) assignment = `На навчанні до ${dateForGameMinute(worker.training.untilMinute)}`;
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
    const level = moodLevel(worker.moodPct);
    const temperament = workerTemperament(state.seed, worker);
    const moodText = { good: 'Добрий', ok: 'Нормальний', low: 'Знижений', critical: 'Критичний' }[level];
    const temperamentText = { calm: 'Врівноважений', ambitious: 'Амбітний', sensitive: 'Чутливий', diligent: 'Старанний' }[temperament];
    const action = (actionCode: string | null): StaffAction => ({ costUah: 0,
      ...(actionCode ? explainRefusal(actionCode, state) : { enabled: true, reason: null, nextStep: null }) });
    return { workerId: worker.workerId, specialtyId: worker.specialtyId, name: specialty.name, grade: worker.grade,
      temperament, mood: { pct: worker.moodPct, level, text: moodText },
      sickUntilDate: worker.sickUntilMinute && worker.sickUntilMinute > state.gameMinute ? dateForGameMinute(worker.sickUntilMinute) : null,
      moodPct: worker.moodPct, moodText, temperamentText, expectedSalaryUah: expectedSalaryUah(worker), underpaid: isUnderpaid(worker),
      raise: worker.raise ? { requestedSalaryUah: worker.raise.requestedSalaryUah, sinceDate: dateForGameMinute(worker.raise.sinceMinute),
        responseDate: dateForGameMinute(worker.raise.sinceMinute + assumptions.raiseResponseDays * 1440),
        daysLeft: Math.max(0, Math.ceil((worker.raise.sinceMinute + assumptions.raiseResponseDays * 1440 - state.gameMinute) / 1440)),
        grant: action(checkGrantRaise(state, worker.workerId)), decline: action(checkDeclineRaise(state, worker.workerId)) } : null,
      notice: worker.notice ? { untilDate: dateForGameMinute(worker.notice.untilMinute),
        daysLeft: Math.max(0, Math.ceil((worker.notice.untilMinute - state.gameMinute) / 1440)),
        reason: worker.notice.reason, reasonText: worker.notice.reason === 'PAY' ? 'оплата' : 'перевантаження',
        canRetainWithRaise: worker.notice.reason === 'PAY',
        retain: worker.notice.reason === 'PAY' ? action(checkGrantRaise(state, worker.workerId)) : null } : null,
      ...identity, hiredOn: dateForGameMinute(worker.hiredAtMinute), workedHours: worker.workedHours, fatiguePct: worker.fatiguePct, fatigue, fatigueText,
      training: worker.training ? { targetGrade: worker.training.targetGrade, untilDate: dateForGameMinute(worker.training.untilMinute),
        remainingDays: Math.ceil((worker.training.untilMinute - state.gameMinute) / 1440) } : null,
      train: { ...action(trainingCode), costUah: cost ?? 0, targetGrade: cost === null ? null : worker.grade + 1 },
      monthlySalaryUah: worker.monthlySalaryUah, busy: busy.has(worker.workerId), assignment: humanizeLogLine(assignment), machines,
      fire: { ...action(code), costUah: finalSettlementUah(state, worker), settlementUah: finalSettlementUah(state, worker) } };
  });
  return { members, monthlyPayrollUah: members.reduce((sum, member) => sum + member.monthlySalaryUah, 0),
    payrollArrearsUah: state.payrollArrearsUah, nextPayrollDate: nextPayrollDate(state.calendarDate) };
}

export interface HireOfferView { specialtyId: SpecialtyId; name: string; salaryByGrade: [number, number, number, number, number]; hired: boolean; machinesOwned: number; hire: StaffAction;
  startMoodPct: number; startMoodText: string; temperamentText: string }
export function selectHireOffers(state: WorldState, gradeBySpecialty: Partial<Record<SpecialtyId, 1|2|3|4|5>>): HireOfferView[] {
  return specialtyIds.map((specialtyId) => {
    const specialty = getSpecialty(specialtyId);
    const salaryByGrade = [1, 2, 3, 4, 5].map((grade) => salaryForGrade(specialtyId, grade as 1|2|3|4|5)) as [number, number, number, number, number];
    const selectedGrade = gradeBySpecialty[specialtyId] ?? 3;
    const code = checkHireWorker(state, specialtyId, selectedGrade);
    const preview = workerForHire(state, specialtyId, selectedGrade);
    const startMoodPct = startingWorkerMood(state.seed, preview);
    const temperament = workerTemperament(state.seed, preview);
    return { specialtyId, name: specialty.name, salaryByGrade,
      startMoodPct, startMoodText: { good: 'Добрий', ok: 'Нормальний', low: 'Знижений', critical: 'Критичний' }[moodLevel(startMoodPct)],
      temperamentText: { calm: 'Врівноважений', ambitious: 'Амбітний', sensitive: 'Чутливий', diligent: 'Старанний' }[temperament],
      hired: state.workers.some((worker) => worker.specialtyId === specialtyId),
      machinesOwned: state.machines.filter((machine) => specialty.machineIds.includes(machine.modelId)).length,
      hire: { costUah: 0, ...(code ? explainRefusal(code, state) : { enabled: true, reason: null, nextStep: null }) } };
  });
}
