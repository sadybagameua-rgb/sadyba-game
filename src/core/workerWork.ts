import { assumptions } from './config';
import { expectedSalaryUah, moodLevel, workerTemperament } from './mood';
import type { Worker } from './types';

export function workerWorkRate(worker: Worker): number {
  const fatigue = Math.min(1, Math.max(0, worker.fatiguePct / assumptions.fatigueBlockPct));
  return assumptions.moodWorkRate[moodLevel(worker.moodPct)]
    * (1 - fatigue * (1 - assumptions.fatigueWorkRateAtBlock));
}

export function startingWorkerMood(seed: number, worker: Worker): number {
  const modifiers = assumptions.temperamentModifiers[workerTemperament(seed, worker)];
  return Math.max(0, Math.min(100, assumptions.moodStartPct
    + assumptions.moodRestedGainPerDay * (modifiers.gain - 1)
    - (worker.monthlySalaryUah < expectedSalaryUah(worker)
      ? assumptions.moodUnderpaidLossPerDay * modifiers.pay : 0)));
}
