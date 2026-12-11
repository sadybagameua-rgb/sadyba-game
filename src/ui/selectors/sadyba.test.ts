import { describe, expect, it } from 'vitest';
import { assumptions } from '../../core/config';
import { createInitialState } from '../../core/initialState';
import { legacyWaterPrice } from '../../core/legacyPrices';
import { getInfrastructure, getMachine, getProcessingRecipe, getResource, getRoute } from '../../data/catalog';
import { marketPrice } from '../../core/market';
import { makeWorker } from '../../testUtils/workerFixture';
import { selectAnimals, selectDevelopment, selectProcessing, selectSadybaOverview, selectStorage } from './sadyba';

describe('селектори садиби', () => {
  it('обчислює крок першого врожаю й роботу в полі', () => {
    const state = createInitialState();
    expect(selectSadybaOverview(state, 'C-03').loopStep.id).toBe('RENT');

    state.field.leased = true;
    expect(selectSadybaOverview(state, 'C-03').loopStep.id).toBe('SOIL');
    state.field.soilAnalyzed = true;
    expect(selectSadybaOverview(state, 'C-03').loopStep.id).toBe('CROP');
    state.field.cropId = 'C-03';
    state.field.stage = 'GROWING';
    state.field.progressPct = 34;
    expect(selectSadybaOverview(state, 'C-03')).toMatchObject({
      loopStep: { id: 'GROW' },
      work: { progressPct: 34 },
    });
    state.field.stage = 'READY';
    expect(selectSadybaOverview(state, 'C-03').loopStep.id).toBe('HARVEST');
  });

  it('зберігає ціну пального, обсяг лоту й умову вимкнення за касою', () => {
    const state = createInitialState();
    const fuel = selectStorage(state).fuel;
    expect(fuel.buy.liters).toBe(assumptions.fuelPurchaseLotLiters);
    expect(fuel.pricePerLiter).toBe(marketPrice(state, 'SKU-55'));
    expect(fuel.buy.enabled).toBe(true);

    state.balance.UAH = 0;
    expect(selectStorage(state).fuel.buy.enabled).toBe(false);
  });

  it('зберігає формули потужності переробки й маршруту доставки', () => {
    const state = createInitialState();
    const recipe = getProcessingRecipe('PR-01');
    const route = getRoute('RT-01');
    const truck = getMachine('M-22');
    if (truck.fuelLitersPer100Km === undefined) throw new Error('M22_FUEL_RATE_MISSING');

    state.processingPlantOwned = true;
    state.processingDay = state.calendarDate;
    state.processedTonsToday = recipe.capacityTonsPerGameDay / 2;
    expect(selectProcessing(state).capacityLeftTons).toBe(recipe.capacityTonsPerGameDay / 2);

    const development = selectDevelopment(state);
    expect(development.route.fuelLiters).toBe(Number((route.distanceKmOneWay * 2 * truck.fuelLitersPer100Km / 100).toFixed(3)));
    expect(development.route.fuelCostUah).toBe(Math.ceil(development.route.fuelLiters * marketPrice(state, 'SKU-55')));
    expect(development.route.available).toBe(state.developmentStage >= route.requiredDevelopmentStage);
  });

  it('вимикає будівництво пташника та лінії, коли коштів недостатньо', () => {
    const state = createInitialState();
    const poultryHouse = getInfrastructure('INF-11');
    state.balance.UAH = 0;
    expect(selectAnimals(state).build.enabled).toBe(state.balance.UAH >= poultryHouse.priceUah);
    expect(selectProcessing(state).install.enabled).toBe(false);
  });

  it('збігає з колишніми умовами disabled для тварин, переробки й доставки', () => {
    const state = createInitialState();
    state.poultryHouseOwned = true;
    state.animals.push({ batchId: 'HERD-1', animalId: 'A-07', heads: 10, healthPct: 100, ageDays: 140 });
    state.batches.push({
      batchId: 'SOY-1', skuCode: 'SKU-26', quantityTons: 1, reservedTons: 0,
      moisturePct: 14, qualityPct: 90, harvestedAtMinute: 0, expiresAtMinute: 10_000, storageId: 'ST-LOCAL',
    });

    const animals = selectAnimals(state);
    expect(animals.buyFeed.enabled).toBe(state.animals.length > 0
      && state.feedStockKg < assumptions.feedStoreCapacityKg
      && state.balance.UAH >= Math.min(1000, assumptions.feedStoreCapacityKg - state.feedStockKg) / 1000 * marketPrice(state, 'SKU-60'));
    expect(animals.buyWater.enabled).toBe(state.animals.length > 0
      && state.waterStockCubicMeters < assumptions.waterStoreCapacityCubicMeters
      && state.balance.UAH >= Math.min(10, assumptions.waterStoreCapacityCubicMeters - state.waterStockCubicMeters)
        * legacyWaterPrice(state, getResource('SKU-59').priceUah));

    state.processingPlantOwned = true;
    const recipe = getProcessingRecipe('PR-01');
    state.processingDay = state.calendarDate;
    state.processedTonsToday = recipe.capacityTonsPerGameDay;
    expect(selectProcessing(state).inputs[0]?.process.enabled).toBe(false);

    const route = selectDevelopment(state).route;
    expect(route.batches[0]?.deliver.enabled).toBe(false);
    const routeDefinition = getRoute('RT-01');
    const truck = getMachine('M-22');
    state.machines.push({ unitId: 'M-22-01', modelId: 'M-22', conditionPct: 100, engineHours: 0, hoursSinceTo250: 0 });
    state.workers.push(makeWorker({ workerId: 'DRIVER-1', specialtyId: 'S-04', grade: 3, monthlySalaryUah: 24_000 }));
    state.developmentStage = routeDefinition.requiredDevelopmentStage;
    state.fuelStockLiters = Number((routeDefinition.distanceKmOneWay * 2 * (truck.fuelLitersPer100Km ?? 0) / 100).toFixed(3));
    expect(selectDevelopment(state).route.batches[0]?.deliver.enabled).toBe(true);
  });
});
