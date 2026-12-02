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

export interface LedgerEntry {
  key: string;
  minute: number;
  kind: 'INCOME' | 'EXPENSE';
  currency: Currency;
  amount: number;
  description: string;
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
  soilAnalyzed: boolean;
  humusPct: number;
  moisturePct: number;
  npk: { n: number; p: number; k: number };
  cropId: 'C-03' | 'C-08' | null;
  stage: 'FALLOW' | 'SOIL_ANALYSIS' | 'SOWN' | 'GROWING' | 'READY' | 'HARVESTING';
  progressPct: number;
  growthRemainingMinutes: number;
  previousCropId: string | null;
}

export interface OwnedMachine {
  unitId: string;
  modelId: MachineId;
  conditionPct: number;
  engineHours: number;
  hoursSinceTo250: number;
}

export interface Worker {
  workerId: string;
  specialtyId: SpecialtyId;
  grade: 1 | 2 | 3 | 4 | 5;
  monthlySalaryUah: number;
}

export interface WorldState {
  schemaVersion: 28;
  regionId: 'R-01';
  gameMinute: number;
  calendarDate: string;
  isPaused: boolean;
  lastRealTimestamp: number;
  balance: Record<Currency, number>;
  ledger: LedgerEntry[];
  processedCommandKeys: string[];
  field: Field;
  batches: Batch[];
  machines: OwnedMachine[];
  workers: Worker[];
  payrollArrearsUah: number;
  seasonComplete: boolean;
  activeTask: null | {
    taskId: string;
    kind: 'SOIL_ANALYSIS' | 'SOWING' | 'HARVEST';
    targetFieldId: 'FIELD-01';
    remainingMinutes: number;
    machineUnitId?: string;
    operationHours?: number;
  };
  seasonYear: number;
  weather: 'CLEAR' | 'RAIN';
  unlockedUiTabs: string[];
  eventLog: string[];
  seed: number;
}

export type Command =
  | { commandKey: string; commandType: 'ADVANCE_TIME'; payload: { minutes: number }; issuedAtGameMinute: number }
  | { commandKey: string; commandType: 'TOGGLE_PAUSE'; payload: { isPaused: boolean }; issuedAtGameMinute: number }
  | { commandKey: string; commandType: 'RENT_FIELD'; payload: { fieldId: 'FIELD-01' }; issuedAtGameMinute: number }
  | { commandKey: string; commandType: 'ANALYZE_SOIL'; payload: { fieldId: 'FIELD-01' }; issuedAtGameMinute: number }
  | { commandKey: string; commandType: 'SOW_CROP'; payload: { fieldId: 'FIELD-01'; cropId: 'C-03' | 'C-08' }; issuedAtGameMinute: number }
  | { commandKey: string; commandType: 'HARVEST_FIELD'; payload: { fieldId: 'FIELD-01' }; issuedAtGameMinute: number }
  | { commandKey: string; commandType: 'SELL_BATCH'; payload: { batchId: string; quantityTons: number }; issuedAtGameMinute: number }
  | { commandKey: string; commandType: 'START_NEXT_SEASON'; payload: { year: number }; issuedAtGameMinute: number }
  | { commandKey: string; commandType: 'SERVICE_MACHINE'; payload: { unitId: string; serviceType: 'TO250' | 'REPAIR' }; issuedAtGameMinute: number }
  | { commandKey: string; commandType: 'BUY_MACHINE'; payload: { machineId: MachineId }; issuedAtGameMinute: number }
  | { commandKey: string; commandType: 'HIRE_WORKER'; payload: { specialtyId: SpecialtyId; grade: 1 | 2 | 3 | 4 | 5 }; issuedAtGameMinute: number }
  | { commandKey: string; commandType: 'SAVE_STATE'; payload: { slotId: 'main' }; issuedAtGameMinute: number };

export interface CommandResult {
  ok: boolean;
  code: string;
  state: WorldState;
  stateDiff: Partial<WorldState>;
  events: string[];
}
