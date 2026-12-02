export const assumptions = {
  startBalanceUah: 1_450_000,
  gameMinutesPerRealSecond: 1.2,
  // ASSUMPTION: the scenario starts with a single leaseable teaching field.
  initialFieldAreaHa: 20,
  // ASSUMPTION: starting soil data is illustrative until a soil analysis completes.
  initialHumusPct: 3.2,
  initialMoisturePct: 32,
  // ASSUMPTION: illustrative season costs; replace with owner-approved values.
  leaseCostPerHaPerSeasonUah: 18_000,
  soilAnalysisCostUah: 4_000,
  contractorCostPerHaUah: 3_500,
  barleySeedCostPerHaUah: 3_150,
  soybeanSeedCostPerHaUah: 6_080,
  // ASSUMPTION: base yields fill a missing agronomic parameter in the source docs.
  barleyYieldPerHaTons: 4.2,
  soybeanYieldPerHaTons: 2.8,
  // ASSUMPTION: crop growth durations and simple weather evolution are not specified.
  barleyGrowthDurationGameMinutes: 125 * 24 * 60,
  soybeanGrowthDurationGameMinutes: 145 * 24 * 60,
  rainProbabilityPercent: 20,
  rainMoistureIncreasePct: 8,
  dailyMoistureDryingPct: 1,
  // ASSUMPTION: bounded offline catch-up prevents unbounded background simulation.
  offlineSafeWindowRealSeconds: 24 * 60 * 60,
  harvestDurationGameMinutes: 2_880,
  soilSamplingDurationGameMinutes: 720,
  sowingDurationGameMinutes: 1_440,
} as const;

export const visualAssumptions = {
  // ASSUMPTION: normalized art-direction units only; they are not world meters.
  fieldWidth: 13,
  fieldDepth: 8,
  groundWidth: 70,
  groundDepth: 55,
  houseWidth: 4,
  houseHeight: 2,
  houseDepth: 3.4,
  cropRows: 14,
  plantsPerRow: 24,
} as const;
