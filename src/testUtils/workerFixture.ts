import type { Worker } from '../core/types';

export function makeWorker(overrides: Partial<Worker> & Pick<Worker, 'workerId' | 'specialtyId'>): Worker {
  return { grade: 3, monthlySalaryUah: 0, hiredAtMinute: 0, workedHours: 0, fatiguePct: 0, training: null,
    moodPct: 70, overloadDays: 0, underpaidDays: 0, raise: null, notice: null, nextRaiseMinute: 0, ...overrides };
}
