import { getRisk, getSpecialty } from '../data/catalog';
import { assumptions } from './config';
import { busyWorkerIds } from './fleet';
import { dateForGameMinute } from './calendar';
import type { SpecialtyId, Worker, WorldState } from './types';

export function salaryForGrade(specialtyId: SpecialtyId, grade: 1 | 2 | 3 | 4 | 5): number {
  return Math.round(getSpecialty(specialtyId).baseMonthlySalaryUah * assumptions.salaryGradeMultipliers[grade - 1]!);
}

export function workerForHire(state: Pick<WorldState, 'workers' | 'gameMinute'>, specialtyId: SpecialtyId, grade: Worker['grade']): Worker {
  return {
    workerId: `WORKER-${specialtyId}-${state.workers.length + 1}`, specialtyId, grade,
    monthlySalaryUah: salaryForGrade(specialtyId, grade), hiredAtMinute: state.gameMinute,
    workedHours: 0, fatiguePct: 0, training: null, moodPct: assumptions.moodStartPct,
    overloadDays: 0, underpaidDays: 0, raise: null, notice: null, nextRaiseMinute: 0,
  };
}

export function checkHireWorker(state: WorldState, specialtyId: SpecialtyId, grade: number): string | null {
  if (state.workers.some((worker) => worker.specialtyId === specialtyId
    && !(worker.sickUntilMinute && worker.sickUntilMinute > state.gameMinute))) return 'SPECIALTY_ALREADY_STAFFED';
  if (!Number.isInteger(grade) || grade < 1 || grade > 5) return 'INVALID_GRADE';
  return null;
}

export function nextPayrollDate(calendarDate: string): string {
  const [yearText, monthText] = calendarDate.slice(0, 7).split('-');
  const year = Number(yearText);
  const month = Number(monthText);
  if (month === 12) return `${year + 1}-01-01`;
  return `${year}-${String(month + 1).padStart(2, '0')}-01`;
}

export function finalSettlementUah(state: WorldState, worker: Worker): number {
  const day = Number(state.calendarDate.slice(8, 10));
  const hired = dateForGameMinute(worker.hiredAtMinute);
  const start = hired.slice(0, 7) === state.calendarDate.slice(0, 7) ? Math.max(1, Number(hired.slice(8, 10))) : 1;
  const daysInMonth = new Date(Date.UTC(Number(state.calendarDate.slice(0, 4)), Number(state.calendarDate.slice(5, 7)), 0)).getUTCDate();
  return Number(Math.max(0, worker.monthlySalaryUah * Math.max(0, day - start) / daysInMonth
    - (worker.sickSalaryDeductionUah ?? 0) + (worker.sickPayPendingUah ?? 0)).toFixed(2));
}

export type FatigueState = 'rested' | 'tired' | 'exhausted';

export function fatigueState(pct: number): FatigueState {
  return pct < 40 ? 'rested' : pct < assumptions.fatigueBlockPct ? 'tired' : 'exhausted';
}

export function operatorBlockCode(
  state: Pick<WorldState, 'workers'>,
  specialtyId: SpecialtyId,
): 'WORKER_EXHAUSTED' | 'WORKER_TRAINING' | 'WORKER_SICK' | null {
  const worker = state.workers.find((item) => item.specialtyId === specialtyId && !workerBlockCode(item))
    ?? state.workers.find((item) => item.specialtyId === specialtyId);
  return workerBlockCode(worker);
}

export function workerBlockCode(worker: Worker | undefined): 'WORKER_EXHAUSTED' | 'WORKER_TRAINING' | 'WORKER_SICK' | null {
  if (!worker) return null;
  if (worker.sickUntilMinute) return 'WORKER_SICK';
  if (worker.training) return 'WORKER_TRAINING';
  return worker.fatiguePct >= assumptions.fatigueBlockPct ? 'WORKER_EXHAUSTED' : null;
}

export function creditOperatorHours(state: WorldState, specialtyId: SpecialtyId, hours: number): void {
  const worker = state.workers.find((item) => item.specialtyId === specialtyId);
  if (!worker) return;
  const credited = Number(hours.toFixed(2));
  worker.workedHours = Number((worker.workedHours + credited).toFixed(2));
  worker.fatiguePct = Number(Math.min(100, worker.fatiguePct + credited / assumptions.shiftNormHours * assumptions.fatiguePctPerNormShift).toFixed(2));
}

export function processWorkersDay(state: WorldState): string[] {
  const events: string[] = [];
  for (const worker of state.workers) {
    if (worker.sickUntilMinute && worker.sickStartedAtMinute !== undefined && worker.sickStartedAtMinute !== null) {
      const dayStart = state.gameMinute - 1440;
      if (worker.sickStartedAtMinute <= dayStart && worker.sickUntilMinute > dayStart) {
        const risk = getRisk('WORKER_ILL');
        const salary = worker.monthlySalaryUah / risk.monthlySalaryDivisor.value;
        worker.sickSalaryDeductionUah = (worker.sickSalaryDeductionUah ?? 0) + salary;
        if ((dayStart - worker.sickStartedAtMinute) / 1440 < risk.employerPaidDays.value) {
          worker.sickPayPendingUah = (worker.sickPayPendingUah ?? 0) + salary * risk.sickPayFraction.value;
        }
      }
      if (worker.sickUntilMinute <= state.gameMinute) {
        worker.sickUntilMinute = null;
        worker.sickStartedAtMinute = null;
        events.push(`Лікарняний завершено: ${getSpecialty(worker.specialtyId).name}.`);
      }
    }
    worker.fatiguePct = Math.max(0, Number((worker.fatiguePct - assumptions.fatigueRecoveryPctPerDay).toFixed(2)));
    if (worker.training && worker.training.untilMinute <= state.gameMinute) {
      worker.grade = worker.training.targetGrade;
      worker.monthlySalaryUah = Math.max(worker.monthlySalaryUah, salaryForGrade(worker.specialtyId, worker.grade));
      worker.training = null;
      events.push(`Навчання завершено: ${getSpecialty(worker.specialtyId).name} → розряд ${worker.grade}.`);
    }
  }
  return events;
}

export function trainingCostUah(worker: Worker): number | null {
  if (worker.grade === 5) return null;
  const nextGrade = (worker.grade + 1) as 2 | 3 | 4 | 5;
  return salaryForGrade(worker.specialtyId, nextGrade) * assumptions.trainingCostSalaryMonths;
}

export function trainingEndMinute(gameMinute: number): number {
  return (Math.floor(gameMinute / 1440) + assumptions.trainingDurationDays) * 1440;
}

export function checkTrainWorker(state: WorldState, workerId: string): string | null {
  const worker = state.workers.find((item) => item.workerId === workerId);
  return checkTrainWorkerFor(worker, busyWorkerIds(state).has(workerId), state.balance.UAH);
}

export function checkTrainWorkerFor(worker: Worker | undefined, busy: boolean, balanceUah: number): string | null {
  if (!worker) return 'WORKER_NOT_FOUND';
  if (worker.training) return 'WORKER_TRAINING';
  if (busy) return 'WORKER_BUSY';
  const cost = trainingCostUah(worker);
  if (cost === null) return 'GRADE_MAX';
  return balanceUah < cost ? 'INSUFFICIENT_FUNDS' : null;
}

export function checkFireWorker(state: WorldState, workerId: string): string | null {
  const worker = state.workers.find((item) => item.workerId === workerId);
  return checkFireWorkerFor(state, worker, busyWorkerIds(state).has(workerId));
}

export function checkFireWorkerFor(state: WorldState, worker: Worker | undefined, busy: boolean): string | null {
  if (!worker) return 'WORKER_NOT_FOUND';
  if (busy) return 'WORKER_BUSY';
  if (state.payrollArrearsUah > 0) return 'PAYROLL_ARREARS_OUTSTANDING';
  if (state.balance.UAH < finalSettlementUah(state, worker)) return 'INSUFFICIENT_FUNDS';
  return null;
}
