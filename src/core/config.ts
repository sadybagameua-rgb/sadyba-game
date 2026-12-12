export const assumptions = {
  // ASSUMPTION: imported save files are limited to 5 MiB before parsing.
  maxSaveFileBytes: 5 * 1024 * 1024,
  startBalanceUah: 1_450_000,
  gameMinutesPerRealSecond: 1.2,
  // ASSUMPTION: the scenario starts with a single leaseable teaching field.
  initialFieldAreaHa: 20,
  // ASSUMPTION: catalog parcel lease term is one game year (rent references are per year).
  parcelRentTermGameMinutes: 365 * 24 * 60,
  // ASSUMPTION: starting soil data is illustrative until a soil analysis completes.
  initialHumusPct: 3.2,
  initialMoisturePct: 32,
  soilAnalysisCostUah: 4_000,
  // ASSUMPTION: crop growth durations and simple weather evolution are not specified.
  barleyGrowthDurationGameMinutes: 125 * 24 * 60,
  soybeanGrowthDurationGameMinutes: 145 * 24 * 60,
  // ASSUMPTION: bounded offline catch-up prevents unbounded background simulation.
  offlineSafeWindowRealSeconds: 24 * 60 * 60,
  // ASSUMPTION: wear is illustrative because F10 lacks model-specific base wear rates.
  machineWearPercentPerEngineHour: 0.12,
  // Source: SKU-53, регламент ТО-250.
  to250IntervalEngineHours: 250,
  // ASSUMPTION: прострочене ТО подвоює знос.
  overdueTo250WearMultiplier: 2,
  // ASSUMPTION: вплив настрою на продуктивність і поломки.
  moodWorkRate: { good: 1.05, ok: 1, low: 0.9, critical: 0.75 },
  // ASSUMPTION: лінійне зниження продуктивності до порогу блокування втомою.
  fatigueWorkRateAtBlock: 0.85,
  // ASSUMPTION: вплив настрою на ймовірність поломки.
  moodFaultMultiplier: { good: 0.9, ok: 1, low: 1.2, critical: 1.5 },
  // ASSUMPTION: обмеження кількості подій, щоб не перевантажувати гравця.
  maxNewRiskEventsPerDay: 1,
  // ASSUMPTION: одночасно очікують рішення не більше трьох подій.
  maxPendingRiskEvents: 3,
  // ASSUMPTION: стандартний строк для ризикового рішення.
  riskDecisionDeadlineDays: 3,
  // ASSUMPTION: огляд без оплати займає дві години на поле.
  pestScoutingHoursPerField: 2,
  // ASSUMPTION: restorative repair adds condition, capped at 100%.
  machineRepairConditionGainPct: 30,
  // Source SKU prices: SKU-53 and SKU-54.
  to250ServiceCostUah: 9500,
  machineRepairCostUah: 14000,
  // ASSUMPTION: poultry acquisition price is absent from the source catalog.
  layerHenPriceUahEach: 850,
  starterLayerCount: 50,
  // ASSUMPTION: compact beginner-store capacities, separate from the poultry house.
  feedStoreCapacityKg: 2000,
  waterStoreCapacityCubicMeters: 100,
  // ASSUMPTION: compact farm diesel tank capacity and standard purchase lot.
  fuelStoreCapacityLiters: 2000,
  fuelPurchaseLotLiters: 100,
  // Source A-07: feed/eggs rates; health loss during shortages is unspecified.
  animalHealthLossPctPerStressDay: 2,
  // ASSUMPTION: adequate daily rations support gradual recovery from stress.
  animalHealthRecoveryPctPerGoodDay: 0.5,
  // ASSUMPTION: egg quality window where the source provides no storage duration.
  eggShelfLifeDays: 22,
  // Source F12 grade multipliers: salary scale for grades 1–5.
  salaryGradeMultipliers: [0.82, 0.9, 1, 1.09, 1.18],
  // ASSUMPTION: monthly payroll posts on the first calendar day.
  payrollDayOfMonth: '01',
  soilSamplingDurationGameMinutes: 720,
  // Source: КЗпП України ст. 50 — нормальна тривалість робочого часу до 40 год на тиждень (8 год × 5 діб).
  shiftNormHours: 8,
  // ASSUMPTION: повна зміна додає 60 % втоми; джерела немає.
  fatiguePctPerNormShift: 60,
  // ASSUMPTION: щодобовий відпочинок знімає 40 % втоми.
  fatigueRecoveryPctPerDay: 40,
  // ASSUMPTION: нова операція недоступна при втомі від 80 %.
  fatigueBlockPct: 80,
  // ASSUMPTION: навчання триває 14 діб і коштує місячний оклад нового розряду.
  trainingDurationDays: 14,
  trainingCostSalaryMonths: 1,
  // Source: DEC-002 і VISION §24 — нова гра починається 1 березня 2026 року.
  newGameStartDate: '2026-03-01',
  // ASSUMPTION: щодобове повернення ціни до опорного рівня.
  marketMeanReversionPerDay: 0.02,
  // ASSUMPTION: тиск угод щодоби зменшується на 10 %.
  marketPressureDecayPerDay: 0.1,
  // ASSUMPTION: тиск в один обсяг ринку змінює ціну на 10 %.
  marketImpactPerDepth: 0.1,
  // ASSUMPTION: обмеження накопиченого тиску угод.
  marketPressureLimit: 5,
  // ASSUMPTION: історія цін зберігається за останні 365 діб.
  marketHistoryDays: 365,
  // Source: Київ, норма 1991–2020: 618 мм / 138 днів; ASSUMPTION для інших областей.
  meanWetDayPrecipMm: 4.5,
  // ASSUMPTION: верхня межа добових опадів.
  precipMaxPerDayMm: 80,
  // ASSUMPTION: стандартне відхилення добової аномалії температури, °C.
  tempAnomalySigmaC: 3,
  // ASSUMPTION: вузли температурного шуму розміщені кожні 4 доби.
  tempAnomalyCorrelationDays: 4,
  // ASSUMPTION: опади від 1 мм за добу блокують польові роботи.
  rainBlockMm: 1,
  // ASSUMPTION: ємність шару ґрунту 0–0,6 м.
  soilWaterCapacityMm: 150,
  // ASSUMPTION: гравітаційне дренування відводить надлишок понад 75 % польової ємності.
  soilFieldCapacityFraction: 0.75,
  soilDrainageFractionPerDay: 0.1,
  // ASSUMPTION: фактичне випаровування дорівнює половині ET0.
  soilEvaporationFractionOfEt0: 0.5,
  // ASSUMPTION: параметри настрою, очікувань і строків відповідей — баланс ігрової моделі.
  moodStartPct: 70, moodNeutralPct: 70,
  moodOverloadLossPerDay: 6, moodArrearsLossPerDay: 5, moodUnderpaidLossPerDay: 2,
  moodRestedGainPerDay: 1.5, moodNeutralDriftPerDay: 1, moodDecayAbovePerDay: 0.5,
  experienceBonusMaxPct: 15, experienceBonusHours: 500, underpaidTolerancePct: 5,
  raiseRequestAfterUnderpaidDays: 7, raiseRequestMoodBelowPct: 55, raiseResponseDays: 7,
  raiseCooldownDays: 30, raiseGrantedMoodGain: 15, raiseDeclinedMoodLoss: 10,
  quitOverloadDays: 5, quitUnderpaidDays: 30, quitMoodBelowPct: 40, noticeCancelMoodPct: 60,
  // Source: КЗпП України, стаття 38: двотижневе попередження.
  resignNoticeDays: 14,
  // ASSUMPTION: коефіцієнти характеру для втрат і відновлення настрою.
  temperamentModifiers: {
    calm: { overload: 0.7, pay: 0.7, gain: 1 },
    ambitious: { overload: 1, pay: 1.5, gain: 1 },
    sensitive: { overload: 1.5, pay: 1.2, gain: 1 },
    diligent: { overload: 0.8, pay: 1, gain: 1.3 },
  },
  // Source: S7 (oblasts.json rent.value); ASSUMPTION: renewal opens 30 days before the one-year lease ends.
  fieldLeaseRenewWindowDays: 30,
  // ASSUMPTION: available N/P/K in the 0–30 cm soil layer, kg/ha.
  soilSupplyKgPerHa: { n: [20, 50], p: [10, 30], k: [20, 60] },
  // ASSUMPTION: unfertilized nutrient yield floor.
  nutrientYieldFloor: 0.7,
  // ASSUMPTION: yield lost to untreated weeds.
  weedYieldLossPct: 25,
  // ASSUMPTION: deep soil moisture prevents total drought loss.
  waterYieldFloor: 0.2,
  // ASSUMPTION: frost damage per day and its cap.
  frostLossPctPerDay: 10,
  frostLossCapPct: 60,
  // ASSUMPTION: late harvest loss per day and its cap.
  lateHarvestLossPctPerDay: 0.5,
  lateHarvestLossCapPct: 30,
  // ASSUMPTION: generalized FAO-56 Kc stage boundaries.
  kcStagePct: { iniEnd: 15, devEnd: 40, midEnd: 75 },
} as const;

export const visualAssumptions = {
  // ASSUMPTION: visual thresholds for map detail, lease warnings and night shading.
  leaseWarnDays: 30,
  mapNightTintMax: 0.35,
  mapLodOblastZoom: 2,
  mapLodFarmZoom: 5,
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
