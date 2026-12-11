import { getCrop, getInput } from '../data/catalog';
import { advanceV40Time, executeV40Sale, executeV40SetupCommand } from '../core/engineV40';
import { createInitialStateV40 } from '../core/initialStateV40';
import { advanceDays } from './testClock';
import type { CropId, InputId, WorldStateV40 } from '../core/types';
import type { LoopStepId } from '../ui/selectors/loopStep';

const CROP_ID: CropId = 'C-08';

function commandKey(state: WorldStateV40, key: string): string {
  return `loop-fixture-${key}-${state.gameMinute}-${state.processedCommandKeys.length}`;
}

function rentField(state: WorldStateV40): WorldStateV40 {
  const result = executeV40SetupCommand(state, {
    commandKey: commandKey(state, 'rent'),
    commandType: 'RENT_FIELD',
    payload: { fieldId: 'FIELD-01' },
    issuedAtGameMinute: state.gameMinute,
  });
  if (!result.ok) throw new Error(`LOOP_FIXTURE_RENT_FAILED:${result.code}`);
  return result.state;
}

function analyzedField(state: WorldStateV40): WorldStateV40 {
  const rented = rentField(state);
  const result = executeV40SetupCommand(rented, {
    commandKey: commandKey(rented, 'soil'),
    commandType: 'ANALYZE_SOIL',
    payload: { fieldId: 'FIELD-01' },
    issuedAtGameMinute: rented.gameMinute,
  });
  if (!result.ok) throw new Error(`LOOP_FIXTURE_SOIL_FAILED:${result.code}`);
  const advanced = advanceV40Time(result.state, 1440);
  if (!advanced.ok) throw new Error(`LOOP_FIXTURE_CLOCK_FAILED:${advanced.code}`);
  return advanced.state;
}

function stockInputs(state: WorldStateV40): void {
  for (const [inputId, stock] of Object.entries(state.inputs) as [InputId, WorldStateV40['inputs'][InputId]][]) {
    stock.quantity = 1_000_000;
    stock.valueUah = stock.quantity * getInput(inputId).priceUahPerUnit;
  }
}

function soldCycleState(state: WorldStateV40, sold: boolean): WorldStateV40 {
  const field = state.fields[0]!;
  const quantityTons = 10;
  field.cropId = null;
  field.stage = 'FALLOW';
  field.progressPct = 0;
  field.growthRemainingMinutes = 0;
  field.growth = null;
  field.previousCropId = CROP_ID;
  field.cycle = {
    no: 2,
    openedAtMinute: state.gameMinute,
    costs: { RENT: 0, SOIL: 0, SEED: 0, FERTILIZER: 0, HERBICIDE: 0, SERVICES: 0, FUEL: 0 },
  };
  state.cycleHistory.push({
    fieldId: field.fieldId,
    cycleNo: 1,
    cropId: CROP_ID,
    areaHa: field.areaHa,
    sownAtMinute: 0,
    harvestedAtMinute: state.gameMinute,
    costs: { ...field.cycle.costs },
    harvestedTons: quantityTons,
    soldTons: 0,
    revenueUah: 0,
    factors: { water: 1, nutrients: 1, weeds: 1, frost: 1, late: 1 },
  });
  state.batches.push({
    batchId: 'BATCH-LOOP-FIXTURE',
    skuCode: 'SKU-26',
    quantityTons,
    reservedTons: 0,
    moisturePct: 14,
    qualityPct: 95,
    harvestedAtMinute: state.gameMinute,
    expiresAtMinute: state.gameMinute + 30 * 1440,
    storageId: 'ST-LOCAL',
    cycleRef: `${field.fieldId}#1`,
  });
  if (!sold) return state;
  const result = executeV40Sale(state, {
    commandKey: commandKey(state, 'sale'),
    commandType: 'SELL_BATCH',
    payload: { batchId: 'BATCH-LOOP-FIXTURE', quantityTons },
    issuedAtGameMinute: state.gameMinute,
  });
  if (!result.ok) throw new Error(`LOOP_FIXTURE_SALE_FAILED:${result.code}`);
  return result.state;
}

export interface LoopStepFixture {
  state: WorldStateV40;
  cropId: CropId;
  cropChoiceConfirmed: boolean;
}

export function stateAtStep(id: LoopStepId): LoopStepFixture {
  let state = createInitialStateV40();
  if (id === 'RENT') return { state, cropId: CROP_ID, cropChoiceConfirmed: false };

  if (id === 'SOIL') {
    state = rentField(state);
    return { state, cropId: CROP_ID, cropChoiceConfirmed: false };
  }
  if (id === 'CROP') {
    state = rentField(state);
    state.fields[0]!.soilAnalyzed = true;
    return { state, cropId: CROP_ID, cropChoiceConfirmed: false };
  }

  state = analyzedField(state);
  const activeField = state.fields[0]!;
  activeField.npk = { n: 0, p: 0, k: 0 };
  stockInputs(state);

  if (id === 'INPUTS') {
    for (const stock of Object.values(state.inputs)) {
      stock.quantity = 0;
      stock.valueUah = 0;
    }
    return { state, cropId: CROP_ID, cropChoiceConfirmed: true };
  }
  if (id === 'TILL') return { state, cropId: CROP_ID, cropChoiceConfirmed: true };

  activeField.tilled = true;
  if (id === 'FERTILIZE') return { state, cropId: CROP_ID, cropChoiceConfirmed: true };

  activeField.appliedNpk = { ...getCrop(CROP_ID).npk };
  if (id === 'SOW') {
    const daysUntilSowing = Math.max(0, Math.ceil(
      (Date.parse(`2026-${getCrop(CROP_ID).sowingWindow.start}T00:00:00Z`)
        - Date.parse(`${state.calendarDate}T00:00:00Z`)) / 86_400_000,
    ));
    state = advanceDays(state, daysUntilSowing);
    return { state, cropId: CROP_ID, cropChoiceConfirmed: true };
  }

  if (id === 'SPRAY' || id === 'GROW') {
    activeField.cropId = CROP_ID;
    activeField.stage = 'GROWING';
    activeField.growthRemainingMinutes = 145 * 1440;
    activeField.progressPct = id === 'SPRAY' ? 5 : 0;
    activeField.growth = {
      sownAtMinute: state.gameMinute,
      sumEtcMm: 0,
      sumEtaMm: 0,
      frostLossPct: 0,
      lateLossPct: 0,
      weedsControlled: id === 'GROW',
      weedWindowMissed: false,
      lastPhaseIndex: 0,
    };
    return { state, cropId: CROP_ID, cropChoiceConfirmed: true };
  }

  if (id === 'HARVEST') {
    activeField.cropId = CROP_ID;
    activeField.stage = 'READY';
    activeField.progressPct = 100;
    activeField.growthRemainingMinutes = 0;
    activeField.growth = {
      sownAtMinute: 0,
      sumEtcMm: 0,
      sumEtaMm: 0,
      frostLossPct: 0,
      lateLossPct: 0,
      weedsControlled: true,
      weedWindowMissed: false,
      lastPhaseIndex: 5,
    };
    return { state, cropId: CROP_ID, cropChoiceConfirmed: true };
  }

  state = soldCycleState(state, id === 'REVIEW');
  return { state, cropId: CROP_ID, cropChoiceConfirmed: true };
}
