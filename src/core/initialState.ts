import { assumptions } from './config';
import { isRainBlocked, weatherForDate } from './weather';
import { createInitialMarket } from './market';
import type { WorldState } from './types';
import type { OblastId } from '../data/fields/schema';

export const INITIAL_SEASON_YEAR = 2026;

export function createInitialState(seed = 20260301, startOblastId: OblastId = 'UA-32'): WorldState {
  const weatherDay = weatherForDate(seed, startOblastId, assumptions.newGameStartDate);
  return {
    schemaVersion: 39,
    catalog: {
      generatorVersion: 'fieldgen-2',
      worldSeed: `sadyba-ua-v1:${seed}`,
      startOblastId,
      parcels: {},
    },
    regionId: 'R-01',
    unlockedRegions: ['R-01'],
    developmentStage: 1,
    deliveredTonsTotal: 0,
    gameMinute: 7 * 60,
    legacyPriceTransition: null,
    market: createInitialMarket(),
    calendarDate: assumptions.newGameStartDate,
    isPaused: false,
    timeScale: 1,
    lastRealTimestamp: 0,
    balance: { UAH: assumptions.startBalanceUah, EUR: 0, USD: 0 },
    ledger: [],
    fuelStockLiters: 0,
    fuelMovements: [],
    processedCommandKeys: [],
    field: {
      fieldId: 'FIELD-01',
      areaHa: assumptions.initialFieldAreaHa,
      leased: false,
      soilAnalyzed: false,
      humusPct: assumptions.initialHumusPct,
      moisturePct: assumptions.initialMoisturePct,
      waterMm: Number((assumptions.initialMoisturePct / 100 * assumptions.soilWaterCapacityMm).toFixed(2)),
      npk: { n: 0, p: 0, k: 0 },
      cropId: null,
      stage: 'FALLOW',
      progressPct: 0,
      growthRemainingMinutes: 0,
      previousCropId: null,
    },
    batches: [],
    machines: [],
    workers: [],
    poultryHouseOwned: false,
    animals: [],
    feedStockKg: 0,
    waterStockCubicMeters: 0,
    eggBatches: [],
    processingPlantOwned: false,
    processedBatches: [],
    processedTonsToday: 0,
    processingDay: null,
    payrollArrearsUah: 0,
    activeTask: null,
    scheduledEvents: [{
      eventId: 'EVENT-0-DAILY-1440',
      dueGameMinute: 1440,
      priority: 0,
      sequence: 0,
      kind: 'DAILY_WORLD_UPDATE',
    }],
    nextScheduledEventSequence: 1,
    seasonYear: INITIAL_SEASON_YEAR,
    weather: isRainBlocked(weatherDay) ? 'RAIN' : 'CLEAR',
    weatherDay,
    unlockedUiTabs: ['UI-01', 'UI-02', 'UI-03', 'UI-09', 'UI-12'],
    eventLog: ['Господарство створено: Лісостеп, 1 березня 2026 року.'],
    seed,
  };
}
