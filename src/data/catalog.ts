import { z } from 'zod';
import cropData from './crops.json';
import machineryData from './machinery.json';
import staffData from './staff.json';
import resourceData from './resources.json';
import animalData from './animals.json';
import infrastructureData from './infrastructure.json';
import processingData from './processing.json';
import processedProductData from './processed-products.json';
import regionData from './regions.json';
import routeData from './routes.json';
import developmentStageData from './development-stages.json';
import marketData from './market.json';
import climateData from './climate.json';
import inputData from './inputs.json';
import operationData from './operations.json';
import agronomyData from './agronomy.json';
import riskData from './risks.json';
import siteData from './sites.json';
import buildingData from './buildings.json';
import type { AnimalId, MachineId, MarketId, ProcessedSku, RegionId, ResourceId, SpecialtyId } from '../core/types';

export const MARKET_IDS = ['C-03', 'C-08', 'SKU-55', 'SKU-60', 'SKU-64', 'SKU-74', 'SKU-75'] as const satisfies readonly MarketId[];
const siteBase = {
  id: z.string().min(1),
  name: z.string().min(1),
  oblastId: z.string().regex(/^UA-\d{2}$/),
  lonLat: z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]),
};
const siteSale = { areaM2: z.number().positive(), capacity: z.number().positive(), priceUah: z.number().positive() };
export const siteSchema = z.discriminatedUnion('kind', [
  z.strictObject({ ...siteBase, kind: z.literal('FUEL_STATION'), priceFactor: z.number().positive() }),
  z.strictObject({ ...siteBase, kind: z.literal('DEALER') }),
  z.strictObject({ ...siteBase, ...siteSale, kind: z.literal('HANGAR_FOR_SALE') }),
  z.strictObject({ ...siteBase, ...siteSale, kind: z.literal('WAREHOUSE_FOR_SALE') }),
]);
export const siteCatalog = z.array(siteSchema).superRefine((sites, context) => {
  if (new Set(sites.map((site) => site.id)).size !== sites.length) {
    context.addIssue({ code: 'custom', message: 'Site ids must be unique' });
  }
}).parse(siteData);
export type SiteDefinition = z.infer<typeof siteSchema>;
export function getSite(id: string): SiteDefinition {
  const site = siteCatalog.find((item) => item.id === id);
  if (!site) throw new Error(`UNKNOWN_SITE:${id}`);
  return site;
}

const buildingTypeSchema = z.strictObject({
  id: z.string().regex(/^BLD-[A-Z]{2}-[SML]$/), kind: z.enum(['HANGAR', 'WAREHOUSE']), name: z.string().min(1),
  areaM2: z.number().positive(), capacity: z.number().int().positive(), priceUah: z.number().positive(),
  buildHours: z.number().int().positive(), source: z.string().min(1),
});
const fuelTankSchema = z.strictObject({
  id: z.string().regex(/^TK-\d+$/), name: z.string().min(1), capacityLiters: z.number().positive(),
  priceUah: z.number().positive(), sellerSiteId: z.string().min(1), source: z.string().min(1),
});
const buildingCatalogSchema = z.strictObject({ buildingTypes: z.array(buildingTypeSchema).min(1), fuelTanks: z.array(fuelTankSchema).min(1) });
const buildingCatalog = buildingCatalogSchema.parse(buildingData);
export const buildingTypes = buildingCatalog.buildingTypes;
export const fuelTanks = buildingCatalog.fuelTanks;
export type BuildingTypeDefinition = z.infer<typeof buildingTypeSchema>;
export type FuelTankDefinition = z.infer<typeof fuelTankSchema>;

const marketEntrySchema = z.strictObject({
  id: z.enum(MARKET_IDS),
  kind: z.enum(['crop', 'fuel', 'feed', 'eggs', 'oil', 'meal']),
  unit: z.string().min(1),
  seedPriceUah: z.number().positive(),
  minMultiplier: z.number().positive().lt(1),
  maxMultiplier: z.number().gt(1),
  dailySigma: z.number().positive(),
  observedBounds: z.strictObject({
    min: z.number().positive(), max: z.number().positive(), source: z.string().min(1),
  }).optional(),
  season: z.strictObject({ amplitude: z.number().min(0).max(0.3), troughMonthDay: z.string().regex(/^\d{2}-\d{2}$/) }).nullable(),
  source: z.string().min(1),
  asOf: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  assumption: z.literal(false),
  depthUnits: z.number().positive(),
});
export const marketEntries = z.array(marketEntrySchema).parse(marketData.entries);
export type MarketEntry = z.infer<typeof marketEntrySchema>;
export function getMarketEntry(id: MarketId): MarketEntry {
  const entry = marketEntries.find((item) => item.id === id);
  if (!entry) throw new Error(`UNKNOWN_MARKET_ENTRY:${id}`);
  return entry;
}

const climateStationSchema = z.strictObject({
  oblastId: z.string().regex(/^UA-\d{2}$/),
  station: z.string().min(1),
  source: z.string().min(1),
  latDeg: z.number().min(-90).max(90),
  period: z.string().min(1),
  periodAssumed: z.literal(true).optional(),
  tMaxC: z.array(z.number()).length(12),
  tMinC: z.array(z.number()).length(12),
  precipMm: z.array(z.number().nonnegative()).length(12),
}).refine((station) => station.tMaxC.every((max, index) => max > station.tMinC[index]!));
const climateSchema = z.strictObject({
  source: z.string().min(1), asOf: z.string().min(1), note: z.string().min(1),
  stations: z.array(climateStationSchema).length(27),
}).refine(({ stations }) => new Set(stations.map((station) => station.oblastId)).size === stations.length);
export const climateStations = climateSchema.parse(climateData).stations;
export function getClimate(oblastId: string) {
  const station = climateStations.find((item) => item.oblastId === oblastId);
  if (!station) throw new Error(`CLIMATE_MISSING:${oblastId}`);
  return station;
}

const cropSchema = z.object({
  id: z.enum(['C-03', 'C-08']),
  name: z.string().min(1),
  sowingWindow: z.object({ start: z.string().regex(/^\d{2}-\d{2}$/), end: z.string().regex(/^\d{2}-\d{2}$/) }),
  harvestWindow: z.object({ start: z.string().regex(/^\d{2}-\d{2}$/), end: z.string().regex(/^\d{2}-\d{2}$/) }),
  seedRateKgPerHa: z.number().positive(),
  npk: z.object({ n: z.number().nonnegative(), p: z.number().nonnegative(), k: z.number().nonnegative() }),
  protectionSkus: z.array(z.string()),
  targetMoisturePct: z.number().min(0).max(100),
  storageMonths: z.number().positive(),
  basePriceUahPerTon: z.number().positive(),
  seedSku: z.string().regex(/^SKU-\d{2}$/),
  seedPriceUahPerTon: z.number().positive(),
  seedPriceSource: z.string().min(1),
  source: z.string().min(1),
});

export const cropCatalog = z.array(cropSchema).parse(cropData);
export const cropsById = Object.fromEntries(cropCatalog.map((crop) => [crop.id, crop]));
export function getCrop(id: 'C-03' | 'C-08') {
  const crop = cropCatalog.find((item) => item.id === id);
  if (!crop) throw new Error(`UNKNOWN_CROP:${id}`);
  return crop;
}
export type CropDefinition = (typeof cropCatalog)[number];

const inputSchema = z.strictObject({
  id: z.string().min(1),
  kind: z.enum(['seed', 'fertilizer', 'herbicide', 'insecticide']),
  cropId: z.enum(['C-03', 'C-08']).optional(),
  name: z.string().min(1),
  unit: z.string().min(1),
  priceUahPerUnit: z.number().positive(),
  packUnits: z.number().positive(),
  nutrient: z.enum(['n', 'p', 'k']).optional(),
  activeShare: z.number().positive().max(1).optional(),
  ratePerHa: z.number().positive().optional(),
  source: z.string().min(1),
  assumption: z.boolean(),
});
const operationSchema = z.strictObject({
  id: z.enum(['TILL', 'DISC', 'FERTILIZE', 'SOW', 'SPRAY', 'HARVEST']),
  name: z.string().min(1),
  implementModelId: z.string().regex(/^M-\d{2}$/),
  implementModelIds: z.array(z.string().regex(/^M-\d{2}$/)).min(1).optional(),
  contractorFeeUahPerHa: z.number().positive(),
  source: z.string().min(1),
  assumption: z.boolean(),
});
const agronomySchema = z.strictObject({
  foliarNkgPerHa: z.number().positive(),
  foliarSource: z.string().min(1),
  cropId: z.enum(['C-03', 'C-08']),
  referenceYieldTPerHa: z.number().positive(),
  yieldSource: z.string().min(1),
  kc: z.strictObject({ ini: z.number().positive(), mid: z.number().positive(), end: z.number().positive() }),
  kcSource: z.string().min(1),
  depletionFraction: z.number().positive().max(1),
  depletionSource: z.string().min(1),
  ky: z.number().positive(),
  kySource: z.string().min(1),
  frostDamageBelowC: z.number(),
  frostSource: z.string().min(1),
  weedWindowPct: z.tuple([z.number().min(0).max(100), z.number().min(0).max(100)]),
  phases: z.array(z.strictObject({ fromPct: z.number().min(0).max(100), name: z.string().min(1) })).min(1),
});
const riskSource = z.string().trim().min(1);
const sourcedNumber = (value: z.ZodNumber) => z.strictObject({ value, source: riskSource });
const orderedRange = (value: z.ZodNumber) => z.tuple([value, value])
  .refine(([min, max]) => min <= max, 'Range must be ordered');
const sourcedRange = (value: z.ZodNumber) => z.strictObject({ value: orderedRange(value), source: riskSource });
const probability = () => sourcedNumber(z.number().min(0).max(1));
const percentage = () => sourcedRange(z.number().min(0).max(100));
const days = () => sourcedRange(z.number().int().positive());
export const riskSchema = z.discriminatedUnion('id', [
  z.strictObject({
    id: z.literal('HAIL'), name: z.string().min(1), dailyChance: probability(),
    activeMonths: z.strictObject({ value: z.array(z.number().int().min(1).max(12)).min(1), source: riskSource }),
    outsideSeasonDailyChance: probability(), lossPct: percentage(),
    replantWindowSource: riskSource, foliarLossMultiplier: probability(),
  }),
  z.strictObject({
    id: z.literal('PEST_BARLEY'), name: z.string().min(1), cropId: z.literal('C-03'), phaseStart: z.string().min(1),
    scoutingMinutes: sourcedNumber(z.number().int().positive()), densityThresholdMultiplier: sourcedRange(z.number().nonnegative()),
    phaseEnd: z.string().min(1), phaseSource: riskSource, threshold: sourcedRange(z.number().nonnegative()),
    dailyChance: probability(), untreatedLossPct: percentage(),
  }),
  z.strictObject({
    id: z.literal('PEST_SOY'), name: z.string().min(1), cropId: z.literal('C-08'), phaseStart: z.string().min(1),
    scoutingMinutes: sourcedNumber(z.number().int().positive()), densityThresholdMultiplier: sourcedRange(z.number().nonnegative()),
    phaseEnd: z.string().min(1), phaseSource: riskSource, threshold: sourcedRange(z.number().nonnegative()),
    heatMinC: sourcedNumber(z.number()), heatConsecutiveDays: sourcedNumber(z.number().int().positive()),
    dailyChance: probability(), untreatedLossPct: percentage(),
  }),
  z.strictObject({
    id: z.literal('MACHINE_FAULT'), baseChancePerEngineHour: probability(),
    conditionDivisor: sourcedNumber(z.number().positive()), overdueToMultiplier: sourcedNumber(z.number().positive()),
    repairDays: days(), repairCostSource: riskSource,
  }),
  z.strictObject({
    id: z.literal('WORKER_ILL'), dailyChance: probability(), sickDays: days(),
    employerPaidDays: sourcedNumber(z.number().int().nonnegative()),
    statutorySalaryFraction: sourcedRange(z.number().min(0).max(1)),
    monthlySalaryDivisor: sourcedNumber(z.number().positive()), sickPayFraction: probability(),
  }),
  z.strictObject({
    id: z.literal('MARKET_NEWS'), intervalDays: days(), priceShockPct: percentage(), durationDays: days(),
    topicSigns: z.strictObject({ value: z.array(z.union([z.literal(-1), z.literal(1)])).length(4), source: riskSource }),
    topics: z.array(z.string().min(1)).min(1),
  }),
]);
export const riskCatalog = z.array(riskSchema).length(6).superRefine((risks, context) => {
  if (new Set(risks.map((risk) => risk.id)).size !== risks.length) {
    context.addIssue({ code: 'custom', message: 'Risk ids must be unique' });
  }
}).parse(riskData);
export type RiskDefinition = z.infer<typeof riskSchema>;
export type RiskId = RiskDefinition['id'];
export function getRisk<T extends RiskId>(id: T): Extract<RiskDefinition, { id: T }> {
  const risk = riskCatalog.find((item): item is Extract<RiskDefinition, { id: T }> => item.id === id);
  if (!risk) throw new Error(`UNKNOWN_RISK:${id}`);
  return risk;
}
const asOfSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const inputCatalog = z.strictObject({ asOf: asOfSchema, inputs: z.array(inputSchema) }).parse(inputData).inputs;
const operationCatalogData = z.strictObject({
  asOf: asOfSchema,
  contractorLeadMinutes: z.strictObject({ value: z.number().positive(), source: z.string().min(1), assumption: z.boolean() }),
  operations: z.array(operationSchema),
}).parse(operationData);
export const operationCatalog = operationCatalogData.operations;
export const contractorLeadMinutes = operationCatalogData.contractorLeadMinutes.value;
export const agronomyCatalog = z.strictObject({ asOf: asOfSchema, crops: z.array(agronomySchema) }).parse(agronomyData).crops;

export function getInput(id: string) {
  const input = inputCatalog.find((item) => item.id === id);
  if (!input) throw new Error(`UNKNOWN_INPUT:${id}`);
  return input;
}

export function getOperation(id: string) {
  const operation = operationCatalog.find((item) => item.id === id);
  if (!operation) throw new Error(`UNKNOWN_OPERATION:${id}`);
  return operation;
}

export function getAgronomy(cropId: string) {
  const agronomy = agronomyCatalog.find((item) => item.cropId === cropId);
  if (!agronomy) throw new Error(`UNKNOWN_AGRONOMY:${cropId}`);
  return agronomy;
}

export const machineIds: MachineId[] = Array.from({ length: 30 }, (_, index) => `M-${String(index + 1).padStart(2, '0')}` as MachineId);
export const specialtyIds: SpecialtyId[] = Array.from({ length: 32 }, (_, index) => `S-${String(index + 1).padStart(2, '0')}` as SpecialtyId);
export const animalIds: AnimalId[] = Array.from({ length: 12 }, (_, index) => `A-${String(index + 1).padStart(2, '0')}` as AnimalId);

const machineSchema = z.object({
  id: z.enum(machineIds as [MachineId, ...MachineId[]]),
  name: z.string().min(1),
  priceUah: z.number().positive(),
  powerHp: z.number().positive().optional(),
  workRateHaPerHour: z.number().positive().optional(),
  workingWidthM: z.number().positive().optional(),
  workRateTonsPerHour: z.number().positive().optional(),
  workRateCubicMetersPerHour: z.number().positive().optional(),
  fuelLitersPerHour: z.number().positive().optional(),
  fuelLitersPer100Km: z.number().positive().optional(),
  payloadTons: z.number().positive().optional(),
  tractorPowerHpMin: z.number().positive().optional(),
  fuelTankLiters: z.number().positive().optional(),
  roadSpeedKph: z.number().positive().optional(),
  roadFuelLitersPerKm: z.number().positive().optional(),
  specialtyId: z.string().regex(/^S-\d{2}$/),
  source: z.string().min(1).optional(),
});

const staffSchema = z.object({
  id: z.enum(specialtyIds as [SpecialtyId, ...SpecialtyId[]]),
  name: z.string().min(1),
  baseMonthlySalaryUah: z.number().positive(),
  machineIds: z.array(z.string().regex(/^M-\d{2}$/)),
});

const resourceSchema = z.object({
  id: z.enum(['SKU-55', 'SKU-59', 'SKU-60', 'SKU-64']),
  name: z.string().min(1),
  unit: z.string().min(1),
  priceUah: z.number().positive(),
  source: z.string().min(1),
});

const animalSchema = z.object({
  id: z.enum(animalIds as [AnimalId, ...AnimalId[]]),
  name: z.string().min(1),
  dailyFeedKgPerHead: z.number().nonnegative(),
  dailyWaterLitersPerHead: z.number().nonnegative(),
  productSku: z.string().regex(/^SKU-\d{2}$/),
  housing: z.array(z.string().regex(/^INF-\d{2}$/)).min(1),
  eggsPerDayPerHead: z.number().positive().optional(),
  layingAgeDays: z.number().positive().optional(),
  cycleDays: z.number().positive().optional(),
});

const infrastructureSchema = z.object({
  id: z.literal('INF-11'),
  name: z.string().min(1),
  priceUah: z.number().positive(),
  capacityHeads: z.number().positive(),
});

const processedProductSchema = z.object({
  skuCode: z.enum(['SKU-74', 'SKU-75']),
  name: z.string().min(1),
  unit: z.string().min(1),
  priceUahPerTon: z.number().positive(),
  assumption: z.enum(['SOURCE', 'ASSUMPTION']),
});

const processingRecipeSchema = z.object({
  id: z.literal('PR-01'),
  name: z.string().min(1),
  inputSku: z.literal('SKU-26'),
  inputCropId: z.literal('C-08'),
  outputs: z.array(z.object({
    skuCode: z.enum(['SKU-74', 'SKU-75']),
    tonsPerInputTon: z.number().positive().max(1),
  })).min(1),
  plantPriceUah: z.number().positive(),
  processingCostUahPerInputTon: z.number().nonnegative(),
  capacityTonsPerGameDay: z.number().positive(),
  assumption: z.literal('ASSUMPTION'),
});

const regionSchema = z.object({
  id: z.enum(['R-01', 'R-02']),
  name: z.string().min(1),
  assumption: z.enum(['SOURCE', 'ASSUMPTION']),
});

const routeSchema = z.object({
  id: z.literal('RT-01'),
  originRegionId: z.literal('R-01'),
  destinationRegionId: z.literal('R-02'),
  distanceKmOneWay: z.number().positive(),
  averageSpeedKph: z.number().positive(),
  marketPriceMultiplier: z.number().positive(),
  requiredDevelopmentStage: z.union([z.literal(2), z.literal(3)]),
  assumption: z.literal('ASSUMPTION'),
});

const developmentStageSchema = z.object({
  stage: z.union([z.literal(2), z.literal(3)]),
  name: z.string().min(1),
  upgradeCostUah: z.number().positive(),
  requiredDeliveredTons: z.number().nonnegative(),
  unlocksRegions: z.array(z.enum(['R-01', 'R-02'])),
  assumption: z.literal('ASSUMPTION'),
});

export const machineryCatalog = z.array(machineSchema).parse(machineryData);
export const staffCatalog = z.array(staffSchema).parse(staffData);
export const resourceCatalog = z.array(resourceSchema).parse(resourceData);
export const animalCatalog = z.array(animalSchema).parse(animalData);
export const infrastructureCatalog = z.array(infrastructureSchema).parse(infrastructureData);
export const processedProductCatalog = z.array(processedProductSchema).parse(processedProductData);
export const processingRecipeCatalog = z.array(processingRecipeSchema).parse(processingData);
export const regionCatalog = z.array(regionSchema).parse(regionData);
export const routeCatalog = z.array(routeSchema).parse(routeData);
export const developmentStageCatalog = z.array(developmentStageSchema).parse(developmentStageData);
export type MachineDefinition = (typeof machineryCatalog)[number];

function assertCatalogIntegrity(): void {
  const machineCatalogIds = machineryCatalog.map((item) => item.id);
  const staffCatalogIds = staffCatalog.map((item) => item.id);
  if (new Set(machineCatalogIds).size !== 30 || machineIds.some((id) => !machineCatalogIds.includes(id))) {
    throw new Error('MACHINERY_CATALOG_INCOMPLETE_OR_DUPLICATED');
  }
  if (new Set(staffCatalogIds).size !== 32 || specialtyIds.some((id) => !staffCatalogIds.includes(id))) {
    throw new Error('STAFF_CATALOG_INCOMPLETE_OR_DUPLICATED');
  }
  const knownMachines = new Set(machineIds);
  for (const worker of staffCatalog) {
    if (worker.machineIds.some((id) => !knownMachines.has(id as MachineId))) {
      throw new Error(`UNKNOWN_MACHINE_REFERENCE:${worker.id}`);
    }
  }
  for (const machine of machineryCatalog) {
    if (!specialtyIds.includes(machine.specialtyId as SpecialtyId)) {
      throw new Error(`UNKNOWN_SPECIALTY_REFERENCE:${machine.id}`);
    }
  }
  const animals = animalCatalog.map((item) => item.id);
  if (new Set(animals).size !== animalIds.length || animalIds.some((id) => !animals.includes(id))) {
    throw new Error('ANIMAL_CATALOG_INCOMPLETE_OR_DUPLICATED');
  }
  const resourceIds = resourceCatalog.map((item) => item.id);
  if (new Set(resourceIds).size !== resourceIds.length
    || (['SKU-55', 'SKU-59', 'SKU-60', 'SKU-64'] as const).some((id) => !resourceIds.includes(id))) {
    throw new Error('RESOURCE_CATALOG_INCOMPLETE_OR_DUPLICATED');
  }
  if (infrastructureCatalog.length !== 1 || animalCatalog.find((animal) => animal.id === 'A-07')?.housing.includes('INF-11') !== true) {
    throw new Error('POULTRY_INFRASTRUCTURE_REFERENCE_INVALID');
  }
  const layerDefinition = animalCatalog.find((animal) => animal.id === 'A-07');
  if (!layerDefinition?.eggsPerDayPerHead || !layerDefinition.layingAgeDays) {
    throw new Error('LAYER_PRODUCTION_PARAMETERS_MISSING');
  }
  const productSkus = processedProductCatalog.map((product) => product.skuCode);
  if (new Set(productSkus).size !== productSkus.length
    || !processingRecipeCatalog.length
    || processingRecipeCatalog.some((recipe) =>
      recipe.outputs.some((output) => !productSkus.includes(output.skuCode)))) {
    throw new Error('PROCESSING_PRODUCT_REFERENCE_INVALID');
  }
  if (processingRecipeCatalog.some((recipe) =>
    recipe.outputs.reduce((sum, output) => sum + output.tonsPerInputTon, 0) > 1)) {
    throw new Error('PROCESSING_OUTPUTS_EXCEED_INPUT_MASS');
  }
  const regionIds = regionCatalog.map((region) => region.id);
  if (new Set(regionIds).size !== regionIds.length || !regionIds.includes('R-01') || !regionIds.includes('R-02')
    || routeCatalog.some((route) => !regionIds.includes(route.destinationRegionId))) {
    throw new Error('REGION_CATALOG_REFERENCE_INVALID');
  }
  const stageNumbers = developmentStageCatalog.map((stage) => stage.stage);
  if (new Set(stageNumbers).size !== stageNumbers.length || !stageNumbers.includes(2) || !stageNumbers.includes(3)) {
    throw new Error('DEVELOPMENT_STAGE_CATALOG_INCOMPLETE');
  }
}

assertCatalogIntegrity();

export function getMachine(id: MachineId) {
  const machine = machineryCatalog.find((item) => item.id === id);
  if (!machine) throw new Error(`UNKNOWN_MACHINE:${id}`);
  return machine;
}

export function getSpecialty(id: SpecialtyId) {
  const specialty = staffCatalog.find((item) => item.id === id);
  if (!specialty) throw new Error(`UNKNOWN_SPECIALTY:${id}`);
  return specialty;
}

export function getResource(id: ResourceId) {
  const resource = resourceCatalog.find((item) => item.id === id);
  if (!resource) throw new Error(`UNKNOWN_RESOURCE:${id}`);
  return resource;
}

export function getAnimal(id: AnimalId) {
  const animal = animalCatalog.find((item) => item.id === id);
  if (!animal) throw new Error(`UNKNOWN_ANIMAL:${id}`);
  return animal;
}

export function getInfrastructure(id: 'INF-11') {
  const infrastructure = infrastructureCatalog.find((item) => item.id === id);
  if (!infrastructure) throw new Error(`UNKNOWN_INFRASTRUCTURE:${id}`);
  return infrastructure;
}

export function getProcessedProduct(id: ProcessedSku) {
  const product = processedProductCatalog.find((item) => item.skuCode === id);
  if (!product) throw new Error(`UNKNOWN_PROCESSED_PRODUCT:${id}`);
  return product;
}

export function getProcessingRecipe(id: 'PR-01') {
  const recipe = processingRecipeCatalog.find((item) => item.id === id);
  if (!recipe) throw new Error(`UNKNOWN_PROCESSING_RECIPE:${id}`);
  return recipe;
}

export function getRegion(id: RegionId) {
  const region = regionCatalog.find((item) => item.id === id);
  if (!region) throw new Error(`UNKNOWN_REGION:${id}`);
  return region;
}

export function getRoute(id: 'RT-01') {
  const route = routeCatalog.find((item) => item.id === id);
  if (!route) throw new Error(`UNKNOWN_ROUTE:${id}`);
  return route;
}

export function getDevelopmentStage(stage: 2 | 3) {
  const definition = developmentStageCatalog.find((item) => item.stage === stage);
  if (!definition) throw new Error(`UNKNOWN_DEVELOPMENT_STAGE:${stage}`);
  return definition;
}
