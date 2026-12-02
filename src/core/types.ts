export type Currency = 'UAH' | 'EUR' | 'USD';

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

export interface WorldState {
  schemaVersion: 27;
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
  activeTask: null | {
    taskId: string;
    kind: 'SOIL_ANALYSIS' | 'SOWING' | 'HARVEST';
    targetFieldId: 'FIELD-01';
    remainingMinutes: number;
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
  | { commandKey: string; commandType: 'SAVE_STATE'; payload: { slotId: 'main' }; issuedAtGameMinute: number };

export interface CommandResult {
  ok: boolean;
  code: string;
  state: WorldState;
  stateDiff: Partial<WorldState>;
  events: string[];
}
