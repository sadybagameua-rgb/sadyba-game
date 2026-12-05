import { getSpecialty } from '../data/catalog';
import { assumptions } from './config';
import { busyWorkerIds } from './fleet';
import type { SpecialtyId, Worker, WorldState } from './types';

export function salaryForGrade(specialtyId: SpecialtyId, grade: 1 | 2 | 3 | 4 | 5): number {
  return Math.round(getSpecialty(specialtyId).baseMonthlySalaryUah * assumptions.salaryGradeMultipliers[grade - 1]!);
}

export function checkHireWorker(state: WorldState, specialtyId: SpecialtyId, grade: number): string | null {
  if (!state.seasonComplete) return 'FEATURE_LOCKED';
  if (state.workers.some((worker) => worker.specialtyId === specialtyId)) return 'SPECIALTY_ALREADY_STAFFED';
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
  if (day <= 1) return 0;
  const daysInMonth = new Date(Date.UTC(Number(state.calendarDate.slice(0, 4)), Number(state.calendarDate.slice(5, 7)), 0)).getUTCDate();
  return Number((worker.monthlySalaryUah * (day - 1) / daysInMonth).toFixed(2));
}

export function checkFireWorker(state: WorldState, workerId: string): string | null {
  const worker = state.workers.find((item) => item.workerId === workerId);
  if (!worker) return 'WORKER_NOT_FOUND';
  if (busyWorkerIds(state).has(workerId)) return 'WORKER_BUSY';
  if (state.payrollArrearsUah > 0) return 'PAYROLL_ARREARS_OUTSTANDING';
  if (state.balance.UAH < finalSettlementUah(state, worker)) return 'INSUFFICIENT_FUNDS';
  return null;
}
