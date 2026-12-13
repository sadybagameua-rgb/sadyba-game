import { getSpecialty } from '../data/catalog';
import { dateForGameMinute } from './calendar';
import { assumptions } from './config';
import { busyWorkerIds } from './fleet';
import { hash32 } from './random';
import { fatigueState, salaryForGrade } from './staffing';
import type { Temperament, Worker, WorldState } from './types';

const temperaments: readonly Temperament[] = ['calm', 'ambitious', 'sensitive', 'diligent'];

export function workerTemperament(seed: number, worker: Pick<Worker, 'workerId' | 'hiredAtMinute'>): Temperament {
  return temperaments[hash32(`${seed}:${worker.workerId}:${worker.hiredAtMinute}:temperament`) % temperaments.length]!;
}

export type MoodLevel = 'good' | 'ok' | 'low' | 'critical';
export function moodLevel(pct: number): MoodLevel {
  return pct >= 70 ? 'good' : pct >= 50 ? 'ok' : pct >= 30 ? 'low' : 'critical';
}

export function expectedSalaryUah(worker: Worker): number {
  return Number((salaryForGrade(worker.specialtyId, worker.grade)
    * (1 + assumptions.experienceBonusMaxPct / 100 * Math.min(1, worker.workedHours / assumptions.experienceBonusHours))).toFixed(2));
}

export function isUnderpaid(worker: Worker): boolean {
  return worker.monthlySalaryUah < expectedSalaryUah(worker) * (1 - assumptions.underpaidTolerancePct / 100);
}

export function raiseTargetUah(worker: Worker): number {
  return Math.ceil(expectedSalaryUah(worker) / 10) * 10;
}

export function workerLabel(worker: Worker): string {
  return `${getSpecialty(worker.specialtyId).name} (${worker.workerId})`;
}

export function checkGrantRaise(state: WorldState, workerId: string): string | null {
  const worker = state.workers.find((item) => item.workerId === workerId);
  if (!worker) return 'WORKER_NOT_FOUND';
  return worker.raise || worker.notice?.reason === 'PAY' ? null : 'NO_RAISE_REQUEST';
}

export function checkDeclineRaise(state: WorldState, workerId: string): string | null {
  const worker = state.workers.find((item) => item.workerId === workerId);
  if (!worker) return 'WORKER_NOT_FOUND';
  return worker.raise ? null : 'NO_RAISE_REQUEST';
}

export function evaluateMoodDay(state: WorldState): { workers: Worker[]; quitWorkerIds: string[]; events: string[] } {
  const busy = busyWorkerIds(state);
  const events: string[] = [];
  const quitWorkerIds: string[] = [];
  const workers = state.workers.map((original): Worker => {
    const worker = { ...original };
    const mods = assumptions.temperamentModifiers[workerTemperament(state.seed, worker)];
    const overloaded = worker.fatiguePct >= assumptions.fatigueBlockPct;
    const underpaid = isUnderpaid(worker);
    worker.overloadDays = overloaded ? worker.overloadDays + 1 : 0;
    worker.underpaidDays = underpaid ? worker.underpaidDays + 1 : 0;
    let delta = -(overloaded ? assumptions.moodOverloadLossPerDay * mods.overload : 0)
      - (state.payrollArrearsUah > 0 ? assumptions.moodArrearsLossPerDay * mods.pay : 0)
      - (underpaid ? assumptions.moodUnderpaidLossPerDay * mods.pay : 0);
    if (delta === 0) {
      if (worker.moodPct < assumptions.moodNeutralPct) {
        const gain = fatigueState(worker.fatiguePct) === 'rested'
          ? assumptions.moodRestedGainPerDay : assumptions.moodNeutralDriftPerDay;
        delta = Math.min(assumptions.moodNeutralPct - worker.moodPct, gain * mods.gain);
      } else {
        delta = -Math.min(worker.moodPct - assumptions.moodNeutralPct, assumptions.moodDecayAbovePerDay);
      }
    }
    const previousLevel = moodLevel(worker.moodPct);
    worker.moodPct = Math.max(0, Math.min(100, Number((worker.moodPct + delta).toFixed(2))));
    const label = workerLabel(worker);
    if (previousLevel !== 'critical' && moodLevel(worker.moodPct) === 'critical') events.push(`Настрій критичний: ${label}.`);
    if (worker.notice) {
      const reasonGone = worker.notice.reason === 'OVERLOAD' ? worker.overloadDays === 0 : !underpaid;
      if (worker.moodPct >= assumptions.noticeCancelMoodPct && reasonGone) {
        worker.notice = null;
        events.push(`Заяву про звільнення відкликано: ${label}.`);
      } else if (state.gameMinute >= worker.notice.untilMinute && !busy.has(worker.workerId)) {
        quitWorkerIds.push(worker.workerId);
        const reason = worker.notice.reason === 'OVERLOAD' ? 'перевантаження' : 'оплата';
        events.push(`Звільнився за власним бажанням: ${label} (${reason}).`);
      }
    }
    if (!worker.notice && !quitWorkerIds.includes(worker.workerId)) {
      if (worker.raise && state.gameMinute - worker.raise.sinceMinute >= assumptions.raiseResponseDays * 1440) {
        worker.raise = null;
        worker.notice = { untilMinute: state.gameMinute + assumptions.resignNoticeDays * 1440, reason: 'PAY' };
        events.push(`Заява про звільнення (оплата): ${label}, останній день — ${dateForGameMinute(worker.notice.untilMinute)}.`);
      } else if (!worker.raise) {
        if ((worker.overloadDays >= assumptions.quitOverloadDays || worker.underpaidDays >= assumptions.quitUnderpaidDays)
          && worker.moodPct < assumptions.quitMoodBelowPct) {
          const reason = worker.overloadDays >= assumptions.quitOverloadDays ? 'OVERLOAD' : 'PAY';
          worker.notice = { untilMinute: state.gameMinute + assumptions.resignNoticeDays * 1440, reason };
          events.push(`Заява про звільнення (${reason === 'OVERLOAD' ? 'перевантаження' : 'оплата'}): ${label}, останній день — ${dateForGameMinute(worker.notice.untilMinute)}.`);
        } else if (worker.underpaidDays >= assumptions.raiseRequestAfterUnderpaidDays
          && worker.moodPct < assumptions.raiseRequestMoodBelowPct && state.gameMinute >= worker.nextRaiseMinute) {
          worker.raise = { requestedSalaryUah: raiseTargetUah(worker), sinceMinute: state.gameMinute };
          events.push(`Просить підвищення: ${label} — ${worker.raise.requestedSalaryUah.toLocaleString('uk-UA')} ₴/міс.`);
        }
      }
    }
    return worker;
  });
  return { workers, quitWorkerIds, events };
}
