import { assumptions } from '../../core/config';
import { legacyWaterPrice } from '../../core/legacyPrices';
import { marketPrice } from '../../core/market';
import { effectiveHistory } from './market';
import { migrateToV40 } from '../../core/saveV40Migration';
import type { WorldState, WorldStateV40 } from '../../core/types';
import {
  getCrop, getDevelopmentStage, getInfrastructure, getMachine, getProcessedProduct, getProcessingRecipe,
  getRegion, getResource, getRoute,
} from '../../data/catalog';
import type { FieldCropId } from '../fieldConstants';
import { formatDuration, formatHa, formatMoney, formatNumber, formatPercent, formatTons } from '../format';
import type { ActiveQuest } from './activeQuests';
import { selectActiveQuests } from './activeQuests';
import { selectFarmStatistics } from './farmStatistics';
import type { NewsTickerItem } from './newsTicker';
import { selectNewsTicker } from './newsTicker';
import { selectLoopStep, type LoopStepView } from './loopStep';
import type { ActionAvailability } from './action';
import { batchLabel } from './labels';

type CommandAction = ActionAvailability & { code: string; message: string };
export interface SadybaOverviewView {
  loopStep: LoopStepView;
  work: null | { label: string; progressPct: number };
  canChooseCrop: boolean;
  activeTasks: ActiveQuest[];
  stats: { label: string; value: string }[];
  latestEvents: NewsTickerItem[];
}
export interface StorageView {
  fuel: {
    liters: number;
    capacityLiters: number;
    pricePerLiter: number;
    buy: CommandAction & { liters: number; costText: string; priceText: string };
  };
  grainBatches: Array<{
    batchId: string; cropName: string; availableTons: number; reservedTons: number; qualityPct: number;
    priceTodayUahPerTon: number; average30DayUahPerTon: number; sell: CommandAction;
  }>;
  eggBatches: Array<{ batchId: string; quantityThousands: number; expiresAtMinute: number; sell: CommandAction }>;
  processed: Array<{ batchId: string; name: string; skuCode: string; quantityTons: number; priceText: string; sell: CommandAction }>;
}
export interface AnimalsView {
  owned: boolean;
  capacityHeads: number;
  heads: number;
  feedKg: number;
  waterCubicMeters: number;
  healthPct: number | null;
  build: CommandAction;
  buyLayers: CommandAction & { heads: number };
  buyFeed: CommandAction & { quantityKg: number };
  buyWater: CommandAction & { quantityCubicMeters: number };
  layerPriceEachUah: number;
  feedPricePerTonUah: number;
  waterPricePerCubicMeterUah: number;
}
export interface ProcessingView {
  owned: boolean;
  recipeName: string;
  capacityLeftTons: number;
  operatorHired: boolean;
  install: CommandAction;
  inputs: Array<{ batchId: string; label: string; availableTons: number; quantityTons: number; process: CommandAction }>;
  outputs: StorageView['processed'];
}
export interface DevelopmentView {
  stage: number;
  stageName: string;
  deliveredTons: number;
  unlockedRegions: string[];
  nextStage: null | { stage: number; name: string; requirementTons: number; costUah: number; upgrade: CommandAction };
  route: {
    destination: string;
    distanceKmOneWay: number;
    fuelLiters: number;
    fuelCostUah: number;
    fuelStockLiters: number;
    available: boolean;
    requiredDevelopmentStage: number;
    status: string;
    batches: Array<{ batchId: string; cropName: string; availableTons: number; quantityTons: number; routePriceUahPerTon: number; deliver: CommandAction }>;
  };
}

function action(enabled: boolean, code: string, message: string): CommandAction {
  return { enabled, code, message, reason: enabled ? null : message, nextStep: null };
}

export function selectSadybaOverview(
  state: WorldState,
  selectedCropId: FieldCropId,
  stateV40: WorldStateV40 = migrateToV40(state),
  cropChoiceConfirmed = false,
  fieldId = stateV40.fields[0]?.fieldId ?? 'FIELD-01',
): SadybaOverviewView {
  const statistics = selectFarmStatistics(state);
  const loopStep = selectLoopStep(stateV40, selectedCropId, fieldId, cropChoiceConfirmed);
  const task = state.activeTask;
  const work = task
    ? {
      label: `${task.kind === 'SOIL_ANALYSIS' ? 'Аналіз ґрунту' : task.kind === 'SOWING' ? 'Посів' : task.kind === 'DELIVERY' ? 'Доставка' : 'Збирання'} · ${formatPercent(Math.max(0, Math.min(100, ((task.durationMinutes - task.remainingMinutes) / Math.max(1, task.durationMinutes)) * 100)))} · ще ${formatDuration(task.remainingMinutes)}`,
      progressPct: Math.max(0, Math.min(100, ((task.durationMinutes - task.remainingMinutes) / Math.max(1, task.durationMinutes)) * 100)),
    }
    : state.field.stage === 'GROWING'
      ? { label: `Ріст · ${formatPercent(state.field.progressPct)}`, progressPct: state.field.progressPct }
      : null;
  return {
    loopStep,
    work,
    canChooseCrop: !state.field.cropId && state.field.soilAnalyzed,
    activeTasks: selectActiveQuests(state),
    stats: [
      { label: 'Земельний банк', value: formatHa(statistics.landBankHa) },
      { label: 'Зерно на складі', value: formatTons(state.batches.reduce((sum, batch) => sum + batch.quantityTons, 0)) },
      { label: 'Тварини', value: `${formatNumber(statistics.animalHeads, 0)} гол.` },
      { label: 'Прибуток за 30 діб', value: formatMoney(statistics.profitLast30DaysUah) },
    ],
    latestEvents: selectNewsTicker(state, 3),
  };
}

export function selectStorage(state: WorldState): StorageView {
  const pricePerLiter = marketPrice(state, 'SKU-55');
  const liters = Number(Math.min(
    assumptions.fuelPurchaseLotLiters,
    assumptions.fuelStoreCapacityLiters - state.fuelStockLiters,
  ).toFixed(3));
  const cost = Math.ceil(liters * pricePerLiter);
  return {
    fuel: {
      liters: state.fuelStockLiters,
      capacityLiters: assumptions.fuelStoreCapacityLiters,
      pricePerLiter,
      buy: {
        ...action(liters > 0 && state.balance.UAH >= cost, 'BUY_FUEL', 'Недостатньо коштів або місця в баку.'),
        liters,
        costText: formatMoney(cost),
        priceText: `${formatNumber(pricePerLiter)} ₴/л`,
      },
    },
    grainBatches: state.batches.filter((batch) => batch.quantityTons > 0).map((batch) => {
      const cropId = batch.skuCode === 'SKU-21' ? 'C-03' : 'C-08';
      const history = effectiveHistory(state, cropId).slice(-30);
      const priceTodayUahPerTon = marketPrice(state, cropId);
      return {
        batchId: batch.batchId,
        cropName: batchLabel(batch, state.batches),
        availableTons: Number((batch.quantityTons - batch.reservedTons).toFixed(3)),
        reservedTons: batch.reservedTons,
        qualityPct: batch.qualityPct,
        priceTodayUahPerTon,
        average30DayUahPerTon: history.length
          ? Number((history.reduce((sum, price) => sum + price, 0) / history.length).toFixed(2))
          : priceTodayUahPerTon,
        sell: action(batch.quantityTons > batch.reservedTons, 'SELL_BATCH', 'Уся партія вже зарезервована.'),
      };
    }),
    eggBatches: state.eggBatches.map((batch) => ({
      batchId: batch.batchId,
      quantityThousands: batch.quantityThousands,
      expiresAtMinute: batch.expiresAtMinute,
      sell: action(batch.quantityThousands > 0, 'SELL_EGGS', 'Партія порожня.'),
    })),
    processed: state.processedBatches.map((batch) => {
      const product = getProcessedProduct(batch.skuCode);
      return {
        batchId: batch.batchId, name: product.name, skuCode: product.skuCode,
        quantityTons: batch.quantityTons,
        priceText: `${formatMoney(marketPrice(state, batch.skuCode))}/т`,
        sell: action(batch.quantityTons > 0, 'SELL_PROCESSED_PRODUCT', 'Партія порожня.'),
      };
    }),
  };
}

export function selectAnimals(state: WorldState): AnimalsView {
  const infrastructure = getInfrastructure('INF-11');
  const heads = state.animals.reduce((sum, batch) => sum + batch.heads, 0);
  const layers = Math.min(50, infrastructure.capacityHeads - heads);
  const feedKg = Math.min(1000, assumptions.feedStoreCapacityKg - state.feedStockKg);
  const water = Math.min(10, assumptions.waterStoreCapacityCubicMeters - state.waterStockCubicMeters);
  const weightedHeads = state.animals.reduce((sum, batch) => sum + batch.heads, 0);
  return {
    owned: state.poultryHouseOwned,
    capacityHeads: infrastructure.capacityHeads,
    heads,
    feedKg: state.feedStockKg,
    waterCubicMeters: state.waterStockCubicMeters,
    healthPct: weightedHeads > 0
      ? Math.round(state.animals.reduce((sum, batch) => sum + batch.healthPct * batch.heads, 0) / weightedHeads)
      : null,
    build: action(!state.poultryHouseOwned && state.balance.UAH >= infrastructure.priceUah, 'BUILD_POULTRY_HOUSE', 'Недостатньо коштів.'),
    buyLayers: { ...action(state.poultryHouseOwned && layers > 0 && state.balance.UAH >= assumptions.layerHenPriceUahEach * layers, 'BUY_LAYERS', 'Перевірте місткість пташника й кошти.'), heads: layers },
    buyFeed: { ...action(state.animals.length > 0 && feedKg > 0
      && state.balance.UAH >= feedKg / 1000 * marketPrice(state, 'SKU-60'), 'BUY_ANIMAL_RESOURCE', 'Перевірте запас корму й кошти.'), quantityKg: feedKg },
    buyWater: { ...action(state.animals.length > 0 && water > 0
      && state.balance.UAH >= water * legacyWaterPrice(state, getResource('SKU-59').priceUah), 'BUY_ANIMAL_RESOURCE', 'Перевірте запас води й кошти.'), quantityCubicMeters: water },
    layerPriceEachUah: assumptions.layerHenPriceUahEach,
    feedPricePerTonUah: marketPrice(state, 'SKU-60'),
    waterPricePerCubicMeterUah: legacyWaterPrice(state, getResource('SKU-59').priceUah),
  };
}

export function selectProcessing(state: WorldState): ProcessingView {
  const recipe = getProcessingRecipe('PR-01');
  const capacityLeftTons = Math.max(0,
    recipe.capacityTonsPerGameDay - (state.processingDay === state.calendarDate ? state.processedTonsToday : 0));
  const operatorHired = state.workers.some((worker) => worker.specialtyId === 'S-29');
  const outputs = selectStorage(state).processed;
  return {
    owned: state.processingPlantOwned,
    recipeName: recipe.name,
    capacityLeftTons,
    operatorHired,
    install: action(!state.processingPlantOwned && state.balance.UAH >= recipe.plantPriceUah, 'BUILD_PROCESSING_PLANT', 'Недостатньо коштів.'),
    inputs: state.batches.filter((batch) => batch.skuCode === recipe.inputSku && batch.quantityTons > 0).map((batch) => {
      const quantityTons = Math.floor(Math.min(batch.quantityTons, capacityLeftTons) * 1000) / 1000;
      return {
        batchId: batch.batchId,
        label: batchLabel(batch, state.batches),
        availableTons: batch.quantityTons,
        quantityTons,
        process: action(operatorHired && quantityTons > 0
          && state.balance.UAH >= quantityTons * recipe.processingCostUahPerInputTon, 'PROCESS_SOYBEANS', 'Потрібен оператор, вільна потужність і кошти.'),
      };
    }),
    outputs,
  };
}

export function selectDevelopment(state: WorldState): DevelopmentView {
  const route = getRoute('RT-01');
  const destination = getRegion(route.destinationRegionId);
  const truck = getMachine('M-22');
  if (truck.fuelLitersPer100Km === undefined || truck.payloadTons === undefined) {
    throw new Error('M22_ROUTE_PARAMETERS_MISSING');
  }
  const fuelLiters = Number((route.distanceKmOneWay * 2 * truck.fuelLitersPer100Km / 100).toFixed(3));
  const truckPayloadTons = truck.payloadTons;
  const nextStageNumber: 2 | 3 | null = state.developmentStage === 1 ? 2 : state.developmentStage === 2 ? 3 : null;
  const nextStage = nextStageNumber === null ? null : getDevelopmentStage(nextStageNumber);
  const driverHired = state.workers.some((worker) => worker.specialtyId === 'S-04');
  const freightTruck = state.machines.some((machine) => machine.modelId === 'M-22' && machine.conditionPct > 10);
  const activeDelivery = state.activeTask?.kind === 'DELIVERY' ? `У дорозі · ${formatTons(state.activeTask.quantityTons)}` : null;
  const routeStatus = activeDelivery ?? (!freightTruck
    ? 'Потрібна справна вантажівка.'
    : !driverHired ? 'Потрібен водій вантажного транспорту.' : 'Готовий до відправлення.');
  return {
    stage: state.developmentStage,
    stageName: state.developmentStage === 1 ? 'Початкове господарство' : getDevelopmentStage(state.developmentStage).name,
    deliveredTons: state.deliveredTonsTotal,
    unlockedRegions: state.unlockedRegions.map((regionId) => getRegion(regionId).name),
    nextStage: nextStage ? {
      stage: nextStage.stage,
      name: nextStage.name,
      requirementTons: nextStage.requiredDeliveredTons,
      costUah: nextStage.upgradeCostUah,
      upgrade: action(state.deliveredTonsTotal >= nextStage.requiredDeliveredTons && state.balance.UAH >= nextStage.upgradeCostUah, 'UPGRADE_DEVELOPMENT_STAGE', 'Не виконано вимоги або недостатньо коштів.'),
    } : null,
    route: {
      destination: destination.name,
      distanceKmOneWay: route.distanceKmOneWay,
      fuelLiters,
      fuelCostUah: Math.ceil(fuelLiters * marketPrice(state, 'SKU-55')),
      fuelStockLiters: state.fuelStockLiters,
      available: state.developmentStage >= route.requiredDevelopmentStage,
      requiredDevelopmentStage: route.requiredDevelopmentStage,
      status: routeStatus,
      batches: state.batches.filter((batch) => batch.quantityTons > batch.reservedTons).map((batch) => {
        const availableTons = Number((batch.quantityTons - batch.reservedTons).toFixed(3));
        const quantityTons = Math.min(availableTons, truckPayloadTons);
        const crop = getCrop(batch.skuCode === 'SKU-21' ? 'C-03' : 'C-08');
        return {
          batchId: batch.batchId,
          cropName: crop.name,
          availableTons,
          quantityTons,
          routePriceUahPerTon: marketPrice(state, crop.id) * route.marketPriceMultiplier,
          deliver: action(Boolean(freightTruck && driverHired && !state.activeTask && state.fuelStockLiters >= fuelLiters), 'DELIVER_BATCH', 'Потрібні справна вантажівка, водій і достатньо пального.'),
        };
      }),
    },
  };
}
