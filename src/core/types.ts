import type { CatalogState } from './data/fieldCatalog/catalogState';

export type Currency = 'UAH' | 'EUR' | 'USD';
export type MachineId =
  | 'M-01' | 'M-02' | 'M-03' | 'M-04' | 'M-05' | 'M-06' | 'M-07' | 'M-08' | 'M-09' | 'M-10'
  | 'M-11' | 'M-12' | 'M-13' | 'M-14' | 'M-15' | 'M-16' | 'M-17' | 'M-18' | 'M-19' | 'M-20'
  | 'M-21' | 'M-22' | 'M-23' | 'M-24' | 'M-25' | 'M-26' | 'M-27' | 'M-28' | 'M-29' | 'M-30';
export type SpecialtyId =
  | 'S-01' | 'S-02' | 'S-03' | 'S-04' | 'S-05' | 'S-06' | 'S-07' | 'S-08'
  | 'S-09' | 'S-10' | 'S-11' | 'S-12' | 'S-13' | 'S-14' | 'S-15' | 'S-16'
  | 'S-17' | 'S-18' | 'S-19' | 'S-20' | 'S-21' | 'S-22' | 'S-23' | 'S-24'
  | 'S-25' | 'S-26' | 'S-27' | 'S-28' | 'S-29' | 'S-30' | 'S-31' | 'S-32';
export type AnimalId =
  | 'A-01' | 'A-02' | 'A-03' | 'A-04' | 'A-05' | 'A-06'
  | 'A-07' | 'A-08' | 'A-09' | 'A-10' | 'A-11' | 'A-12';
export type ResourceId = 'SKU-55' | 'SKU-59' | 'SKU-60' | 'SKU-64';
export type ProcessedSku = 'SKU-74' | 'SKU-75';
export type MarketId = 'C-03' | 'C-08' | 'SKU-55' | 'SKU-60' | 'SKU-64' | 'SKU-74' | 'SKU-75';
export type CropId = 'C-03' | 'C-08';
export type InputId = 'SKU-02' | 'SKU-05' | 'FERT-AN' | 'FERT-TSP' | 'FERT-MOP' | 'HERB-01' | 'INSECT-01';
export type OperationId = 'TILL' | 'DISC' | 'FERTILIZE' | 'SOW' | 'SPRAY' | 'HARVEST';
export type Executor = 'CONTRACTOR' | 'OWN';
export type CostCategory = 'RENT' | 'SOIL' | 'SEED' | 'FERTILIZER' | 'HERBICIDE' | 'SERVICES' | 'FUEL';

export interface CropGrowth {
  sownAtMinute: number;
  sumEtcMm: number;
  sumEtaMm: number;
  frostLossPct: number;
  lateLossPct: number;
  weedsControlled: boolean;
  weedWindowMissed: boolean;
  lastPhaseIndex: number;
}

export interface FieldCycle {
  no: number;
  openedAtMinute: number;
  costs: Record<CostCategory, number>;
}

export interface InputStock {
  quantity: number;
  valueUah: number;
}

export interface CycleReport {
  fieldId: string;
  cycleNo: number;
  cropId: CropId;
  areaHa: number;
  sownAtMinute: number;
  harvestedAtMinute: number;
  costs: Record<CostCategory, number>;
  harvestedTons: number;
  soldTons: number;
  revenueUah: number;
  factors: { water: number; nutrients: number; weeds: number; frost: number; late: number; risks?: number };
}
export interface MarketState {
  dayIndex: number;
  logDeviation: Record<MarketId, number>;
  pressure: Record<MarketId, number>;
  prices: Record<MarketId, number>;
  history: Record<MarketId, number[]>;
}
export interface WeatherDay {
  tMaxC: number;
  tMinC: number;
  rainMm: number;
  et0Mm: number;
}
export type RegionId = 'R-01' | 'R-02';

export interface DeliveryTask {
  taskId: string;
  kind: 'DELIVERY';
  durationMinutes: number;
  remainingMinutes: number;
  batchId: string;
  quantityTons: number;
  routeId: 'RT-01';
  salePriceUahPerTon: number;
  truckUnitId: string;
  operationHours: number;
}

export interface FieldTask {
  taskId: string;
  kind: 'SOIL_ANALYSIS' | 'SOWING' | 'HARVEST';
  targetFieldId: 'FIELD-01';
  durationMinutes: number;
  remainingMinutes: number;
  machineUnitId?: string;
  operationHours?: number;
}

export interface ScheduledTaskCompletionEvent {
  eventId: string;
  dueGameMinute: number;
  priority: 1;
  sequence: number;
  kind: 'TASK_COMPLETION';
  taskId: string;
}

export interface ScheduledDailyWorldUpdateEvent {
  eventId: string;
  dueGameMinute: number;
  priority: 0;
  sequence: number;
  kind: 'DAILY_WORLD_UPDATE';
}

export type ScheduledSimulationEvent = ScheduledDailyWorldUpdateEvent | ScheduledTaskCompletionEvent;

export type ActiveTask = FieldTask | DeliveryTask;

export interface LedgerEntry {
  key: string;
  minute: number;
  kind: 'INCOME' | 'EXPENSE';
  currency: Currency;
  amount: number;
  description: string;
  targetFieldId?: string;
  marketId?: MarketId;
  quantityTons?: number;
}

export interface FuelMovement {
  movementId: string;
  minute: number;
  direction: 'IN' | 'OUT';
  liters: number;
  reason: string;
}

export interface Batch {
  batchId: string;
  skuCode: string;
  quantityTons: number;
  reservedTons: number;
  moisturePct: number;
  qualityPct: number;
  harvestedAtMinute: number;
  expiresAtMinute: number;
  storageId: 'ST-LOCAL';
}

export interface Field {
  fieldId: 'FIELD-01';
  areaHa: number;
  leased: boolean;
  tilled?: boolean;
  soilAnalyzed: boolean;
  humusPct: number;
  moisturePct: number;
  waterMm: number;
  npk: { n: number; p: number; k: number };
  cropId: 'C-03' | 'C-08' | null;
  stage: 'FALLOW' | 'SOIL_ANALYSIS' | 'SOWN' | 'GROWING' | 'READY' | 'HARVESTING';
  progressPct: number;
  growthRemainingMinutes: number;
  previousCropId: string | null;
}

export interface FieldV40 extends Omit<Field, 'fieldId' | 'leased'> {
  riskLossPct?: number;
  pestScoutedAtMinute?: number | null;
  fieldId: string;
  soilAnalysisSkipped?: boolean;
  plannedCropId?: CropId | null;
  oblastId: string;
  tenure: 'NONE' | 'LEASED' | 'OWNED';
  leaseUntilMinute: number | null;
  tilled: boolean;
  appliedNpk: { n: number; p: number; k: number };
  growth: CropGrowth | null;
  cycle: FieldCycle;
}

export interface FieldTaskV40 extends Omit<FieldTask, 'kind' | 'targetFieldId'> {
  inputId?: 'INSECT-01';
  riskTreatment?: 'FOLIAR';
  kind: FieldTask['kind'] | 'TILL' | 'DISC' | 'FERTILIZE' | 'SPRAY' | 'PEST_SCOUT';
  targetFieldId: string;
  executor: Executor;
  cropId?: CropId;
  machineUnitIds?: string[];
  operatorWorkerId?: string;
}

export type ActiveTaskV40 = FieldTaskV40 | DeliveryTask;

export interface WorldStateV40 extends Omit<WorldState, 'schemaVersion' | 'field' | 'activeTask' | 'batches'> {
  schemaVersion: 40;
  fields: FieldV40[];
  activeTasks: ActiveTaskV40[];
  batches: (Batch & { cycleRef: string | null })[];
  inputs: Record<InputId, InputStock>;
  cycleHistory: CycleReport[];
  adviser: { enabled: boolean; seenTipIds: string[] };
}

export type CommandV40 =
  | { commandKey: string; commandType: 'ADVANCE_TIME'; payload: { minutes: number }; issuedAtGameMinute: number }
  | { commandKey: string; commandType: 'RENT_FIELD'; payload: { fieldId: string }; issuedAtGameMinute: number }
  | { commandKey: string; commandType: 'RENT_PARCEL'; payload: { parcelId: string }; issuedAtGameMinute: number }
  | { commandKey: string; commandType: 'BUY_PARCEL'; payload: { parcelId: string }; issuedAtGameMinute: number }
  | { commandKey: string; commandType: 'ANALYZE_SOIL'; payload: { fieldId: string }; issuedAtGameMinute: number }
  | { commandKey: string; commandType: 'SKIP_SOIL_ANALYSIS'; payload: { fieldId: string }; issuedAtGameMinute: number }
  | { commandKey: string; commandType: 'SELECT_CROP'; payload: { fieldId: string; cropId: CropId }; issuedAtGameMinute: number }
  | { commandKey: string; commandType: 'BUY_INPUT'; payload: { inputId: InputId; quantity: number }; issuedAtGameMinute: number }
  | { commandKey: string; commandType: 'TILL_FIELD'; payload: { fieldId: string; executor: Executor; tractorUnitId?: string; implementUnitId?: string }; issuedAtGameMinute: number }
  | { commandKey: string; commandType: 'DISC_FIELD'; payload: { fieldId: string; executor: Executor; tractorUnitId?: string; implementUnitId?: string }; issuedAtGameMinute: number }
  | { commandKey: string; commandType: 'FERTILIZE_FIELD'; payload: { fieldId: string; executor: Executor; cropId: CropId; riskTreatment?: 'FOLIAR'; tractorUnitId?: string; implementUnitId?: string }; issuedAtGameMinute: number }
  | { commandKey: string; commandType: 'SPRAY_FIELD'; payload: { fieldId: string; executor: Executor; inputId?: 'INSECT-01'; tractorUnitId?: string; implementUnitId?: string }; issuedAtGameMinute: number }
  | { commandKey: string; commandType: 'SOW_CROP'; payload: { fieldId: string; cropId: CropId; executor: Executor; tractorUnitId?: string; implementUnitId?: string }; issuedAtGameMinute: number }
  | { commandKey: string; commandType: 'HARVEST_FIELD'; payload: { fieldId: string; executor: Executor }; issuedAtGameMinute: number }
  | { commandKey: string; commandType: 'SELL_BATCH'; payload: { batchId: string; quantityTons: number }; issuedAtGameMinute: number }
  | { commandKey: string; commandType: 'ADVISER_SET'; payload: { enabled: boolean; resetSeen?: boolean }; issuedAtGameMinute: number }
  | { commandKey: string; commandType: 'ADVISER_TIP_SEEN'; payload: { tipId: string }; issuedAtGameMinute: number };

export type RiskKind = 'HAIL' | 'PEST' | 'MACHINE_FAULT' | 'WORKER_ILL' | 'MARKET_NEWS';
export interface RiskOption {
  id: string;
  label: string;
  costUah: number;
  commands?: CommandV40[];
}
export interface RiskEvent {
  eventId: string;
  kind: RiskKind;
  createdAtMinute: number;
  deadlineMinute: number | null;
  targetId: string | null;
  severityPct: number;
  options: RiskOption[];
  defaultOptionId: string;
  resolvedOptionId: string | null;
  resolvedAtMinute: number | null;
}
export interface MachineFault {
  sinceMinute: number;
  repairDays: number;
  repairCostUah: number;
  taskId: string | null;
  repairStartedAtMinute?: number;
}
export interface PriceAlert {
  marketId: string;
  targetUahPerTon: number;
  direction: 'ABOVE' | 'BELOW';
  createdAtMinute: number;
}
export interface WorldStateV41 extends Omit<WorldStateV40, 'schemaVersion' | 'fields' | 'machines' | 'workers'> {
  schemaVersion: 41;
  fields: (FieldV40 & { riskLossPct: number; pestScoutedAtMinute: number | null })[];
  machines: (OwnedMachine & { fault: MachineFault | null })[];
  workers: (Worker & { sickUntilMinute: number | null })[];
  riskEvents: RiskEvent[];
  priceAlerts: PriceAlert[];
  marketShocks: { marketId: string; pct: number; untilMinute: number }[];
  weeklySummary: { lastWeekIndex: number };
  pendingReturnReport: { fromMinute: number; toMinute: number } | null;
  /** DEC-118: де стоїть техніка, бак, зчіпка, власні об'єкти й поїздки. Додається міграцією `migrateLogistics`. */
  logistics?: LogisticsState;
}

export type LogisticsRef = { kind: 'SITE'; siteId: string } | { kind: 'FIELD'; fieldId: string };
export type MachineLocation =
  | { kind: 'DEALER'; siteId: string; sinceMinute: number }
  | { kind: 'HANGAR'; siteId: string; sinceMinute: number }
  | { kind: 'FIELD_EDGE'; fieldId: string; sinceMinute: number }
  | { kind: 'STATION'; siteId: string; sinceMinute: number }
  | { kind: 'ROAD'; journeyId: string };
export interface MachinePlacement {
  location: MachineLocation;
  fuelLiters: number;
  hitchedToUnitId: string | null;
}
export interface JourneyLeg {
  from: LogisticsRef;
  to: LogisticsRef;
  departMinute: number;
  arriveMinute: number;
  distanceKm: number;
  fuelLiters: number;
  refuel: number | 'FULL' | null;
  started: boolean;
  done: boolean;
}
export interface Journey {
  journeyId: string;
  unitId: string;
  driverWorkerId: string;
  legs: JourneyLeg[];
}
export interface OwnedSite {
  siteId: string;
  kind: 'HANGAR' | 'WAREHOUSE';
  name: string;
  lonLat: [number, number];
  capacity: number;
  areaM2: number;
  origin: 'BOUGHT' | 'BUILT';
  sinceMinute: number;
  readyAtMinute: number;
  fieldId: string | null;
  buildingTypeId: string | null;
  completionAnnounced: boolean;
}
export interface PendingReturn {
  taskId: string;
  unitId: string;
  driverWorkerId: string;
  to: LogisticsRef;
}
export interface TankLogEntry { minute: number; unitId: string; liters: number; reason: 'MIGRATION' | 'DEALER' | 'STATION' | 'ROAD' | 'WORK' }
export interface LogisticsState {
  version: 1;
  sites: OwnedSite[];
  machines: Record<string, MachinePlacement>;
  journeys: Journey[];
  pendingReturns: PendingReturn[];
  /** Координати полів (anchor ділянки каталогу) на момент, коли поле стало моїм. */
  fieldPoints: Record<string, [number, number]>;
  lastDailyStepDay: number;
  sequence: number;
  tankLog: TankLogEntry[];
}
export type CommandV41 = CommandV40
  | import('./logistics').LogisticsCommand
  | { commandKey: string; commandType: 'RESOLVE_RISK'; payload: { eventId: string; optionId: string }; issuedAtGameMinute: number }
  | { commandKey: string; commandType: 'SET_PRICE_ALERT'; payload: { marketId: MarketId; targetUahPerTon: number; direction: 'ABOVE' | 'BELOW' }; issuedAtGameMinute: number }
  | { commandKey: string; commandType: 'CLEAR_PRICE_ALERT'; payload: { marketId: MarketId }; issuedAtGameMinute: number }
  | { commandKey: string; commandType: 'WEEKLY_SUMMARY_SEEN'; payload: { weekIndex: number }; issuedAtGameMinute: number }
  | { commandKey: string; commandType: 'RETURN_REPORT_SEEN'; payload: Record<string, never>; issuedAtGameMinute: number };

export interface OwnedMachine {
  unitId: string;
  modelId: MachineId;
  conditionPct: number;
  engineHours: number;
  hoursSinceTo250: number;
  fault?: MachineFault | null;
}

export interface WorkerTraining {
  targetGrade: 2 | 3 | 4 | 5;
  untilMinute: number;
}

export type Temperament = 'calm' | 'ambitious' | 'sensitive' | 'diligent';
export interface WorkerRaiseRequest { requestedSalaryUah: number; sinceMinute: number }
export interface WorkerNotice { untilMinute: number; reason: 'OVERLOAD' | 'PAY' }

export interface Worker {
  workerId: string;
  specialtyId: SpecialtyId;
  grade: 1 | 2 | 3 | 4 | 5;
  monthlySalaryUah: number;
  hiredAtMinute: number;
  workedHours: number;
  fatiguePct: number;
  training: WorkerTraining | null;
  moodPct: number;
  overloadDays: number;
  underpaidDays: number;
  raise: WorkerRaiseRequest | null;
  notice: WorkerNotice | null;
  nextRaiseMinute: number;
  sickUntilMinute?: number | null;
  sickStartedAtMinute?: number | null;
  sickSalaryDeductionUah?: number;
  sickPayPendingUah?: number;
}

export interface HerdBatch {
  batchId: string;
  animalId: AnimalId;
  heads: number;
  healthPct: number;
  ageDays: number;
}

export interface EggBatch {
  batchId: string;
  quantityThousands: number;
  harvestedAtMinute: number;
  expiresAtMinute: number;
}

export interface ProcessedBatch {
  batchId: string;
  skuCode: ProcessedSku;
  quantityTons: number;
  createdAtMinute: number;
}

export interface WorldState {
  schemaVersion: 39;
  catalog: CatalogState;
  regionId: 'R-01';
  unlockedRegions: RegionId[];
  developmentStage: 1 | 2 | 3;
  deliveredTonsTotal: number;
  gameMinute: number;
  legacyPriceTransition?: { startGameMinute: number } | null;
  market: MarketState;
  marketShocks?: { marketId: string; pct: number; untilMinute: number }[];
  riskEvents?: RiskEvent[];
  calendarDate: string;
  lastRealTimestamp: number;
  balance: Record<Currency, number>;
  ledger: LedgerEntry[];
  fuelStockLiters: number;
  fuelMovements: FuelMovement[];
  processedCommandKeys: string[];
  field: Field;
  batches: Batch[];
  machines: OwnedMachine[];
  workers: Worker[];
  poultryHouseOwned: boolean;
  animals: HerdBatch[];
  feedStockKg: number;
  waterStockCubicMeters: number;
  eggBatches: EggBatch[];
  processingPlantOwned: boolean;
  processedBatches: ProcessedBatch[];
  processedTonsToday: number;
  processingDay: string | null;
  payrollArrearsUah: number;
  activeTask: ActiveTask | null;
  scheduledEvents: ScheduledSimulationEvent[];
  nextScheduledEventSequence: number;
  seasonYear: number;
  weather: 'CLEAR' | 'RAIN';
  weatherDay: WeatherDay;
  unlockedUiTabs: string[];
  eventLog: string[];
  seed: number;
}

export type Command =
  | { commandKey: string; commandType: 'ADVANCE_TIME'; payload: { minutes: number }; issuedAtGameMinute: number }
  | { commandKey: string; commandType: 'RENT_FIELD'; payload: { fieldId: 'FIELD-01' }; issuedAtGameMinute: number }
  | { commandKey: string; commandType: 'RENT_PARCEL'; payload: { parcelId: string }; issuedAtGameMinute: number }
  | { commandKey: string; commandType: 'BUY_PARCEL'; payload: { parcelId: string }; issuedAtGameMinute: number }
  | { commandKey: string; commandType: 'ANALYZE_SOIL'; payload: { fieldId: 'FIELD-01' }; issuedAtGameMinute: number }
  | { commandKey: string; commandType: 'SOW_CROP'; payload: { fieldId: 'FIELD-01'; cropId: 'C-03' | 'C-08' }; issuedAtGameMinute: number }
  | { commandKey: string; commandType: 'HARVEST_FIELD'; payload: { fieldId: 'FIELD-01' }; issuedAtGameMinute: number }
  | { commandKey: string; commandType: 'SELL_BATCH'; payload: { batchId: string; quantityTons: number }; issuedAtGameMinute: number }
  | { commandKey: string; commandType: 'SERVICE_MACHINE'; payload: { unitId: string; serviceType: 'TO250' | 'REPAIR' }; issuedAtGameMinute: number }
  | { commandKey: string; commandType: 'BUY_FUEL'; payload: { liters: number }; issuedAtGameMinute: number }
  | { commandKey: string; commandType: 'BUILD_POULTRY_HOUSE'; payload: { infrastructureId: 'INF-11' }; issuedAtGameMinute: number }
  | { commandKey: string; commandType: 'BUY_LAYERS'; payload: { heads: number }; issuedAtGameMinute: number }
  | { commandKey: string; commandType: 'BUY_ANIMAL_RESOURCE'; payload: { skuCode: 'SKU-59' | 'SKU-60'; quantity: number }; issuedAtGameMinute: number }
  | { commandKey: string; commandType: 'SELL_EGGS'; payload: { batchId: string; quantityThousands: number }; issuedAtGameMinute: number }
  | { commandKey: string; commandType: 'BUILD_PROCESSING_PLANT'; payload: { recipeId: 'PR-01' }; issuedAtGameMinute: number }
  | { commandKey: string; commandType: 'PROCESS_SOYBEANS'; payload: { batchId: string; quantityTons: number }; issuedAtGameMinute: number }
  | { commandKey: string; commandType: 'SELL_PROCESSED_PRODUCT'; payload: { batchId: string; quantityTons: number }; issuedAtGameMinute: number }
  | { commandKey: string; commandType: 'DELIVER_BATCH'; payload: { batchId: string; quantityTons: number; routeId: 'RT-01' }; issuedAtGameMinute: number }
  | { commandKey: string; commandType: 'UPGRADE_DEVELOPMENT_STAGE'; payload: { stage: 2 | 3 }; issuedAtGameMinute: number }
  | { commandKey: string; commandType: 'BUY_MACHINE'; payload: { machineId: MachineId }; issuedAtGameMinute: number }
  | { commandKey: string; commandType: 'HIRE_WORKER'; payload: { specialtyId: SpecialtyId; grade: 1 | 2 | 3 | 4 | 5 }; issuedAtGameMinute: number }
  | { commandKey: string; commandType: 'FIRE_WORKER'; payload: { workerId: string }; issuedAtGameMinute: number }
  | { commandKey: string; commandType: 'TRAIN_WORKER'; payload: { workerId: string }; issuedAtGameMinute: number }
  | { commandKey: string; commandType: 'GRANT_RAISE' | 'DECLINE_RAISE'; payload: { workerId: string }; issuedAtGameMinute: number }
  | { commandKey: string; commandType: 'SAVE_STATE'; payload: { slotId: 'main' }; issuedAtGameMinute: number };

export interface CommandResult {
  ok: boolean;
  code: string;
  state: WorldState;
  stateDiff: Partial<WorldState>;
  events: string[];
}

