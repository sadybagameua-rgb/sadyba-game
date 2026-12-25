import type { CommandV40, WorldState, WorldStateV40 } from '../../core/types';
import { isRefusalCode, messageForCode, type RefusalCode } from '../messageForCode';
import { getCrop } from '../../data/catalog';
import { formatGameDate } from '../format';

export interface ActionAvailability {
  enabled: boolean;
  reason: string | null;
  nextStep: { label: string; route?: string; commands?: CommandV40[] } | null;
}

const fields = { label: 'До полів', route: '#/polya' };
const market = { label: 'До Базару', route: '#/bazar' };
const storage = { label: 'До складу', route: '#/mapa/hospodarstvo/sklad' };
const hiring = { label: 'До найму', route: '#/pratsivnyky/naimannia' };
const machines = { label: 'До магазину', route: '#/tekhnika/kupivlia' };
const fleet = { label: 'До техніки', route: '#/tekhnika' };

export const refusalNextSteps = {
  SAVE_FILE_INVALID: null, SAVE_FILE_TOO_NEW: null, SAVE_FILE_CORRUPT: null, SAVE_FILE_TOO_LARGE: null,
  SAVE_QUOTA_EXCEEDED: { label: 'До збережень', route: '#/mapa' },
  SAVE_MISSING: null, SAVE_PRIMARY_CORRUPT: null, SAVE_BOTH_CORRUPT: null,
  REPLANT_WINDOW_CLOSED: { label: 'Розглянути рішення', route: '#/mapa' }, NO_INSECTICIDE: storage,
  FIELD_ALREADY_RENTED: null, FIELD_NOT_RENTED: fields, SOIL_NOT_ANALYZED: fields,
  SOIL_ALREADY_ANALYZED: null, FIELD_NOT_AVAILABLE: null, FIELD_BUSY: null, FIELD_NOT_FOUND: fields,
  WAITING_FOR_CROP_GROWTH: null, INVALID_TIME_STEP: null, NO_CROP: fields,
  INSUFFICIENT_FUEL_STOCK: storage, ACTIVE_TASK_EXISTS: null, OUTSIDE_SOWING_WINDOW: null,
  OUTSIDE_HARVEST_WINDOW: null, WEATHER_BLOCKED: null, CROP_NOT_READY: null, BATCH_RESERVED: null,
  BATCH_NOT_FOUND: storage, INVALID_QUANTITY: null, INSUFFICIENT_FUNDS: market,
  INSUFFICIENT_INPUT: storage, LEASE_NOT_RENEWABLE_YET: null,
  RENT_REFERENCE_MISSING: null, SOIL_NOT_TILLED: fields, ALREADY_TILLED: null, NOTHING_TO_APPLY: null,
  FERTILIZE_TOO_LATE: null, WEED_WINDOW_NOT_OPEN: null, WEED_WINDOW_MISSED: null,
  NO_IMPLEMENT: machines, NO_TRACTOR: machines, NO_TRACTOR_POWER: machines,
  NO_OPERATOR: hiring, OPERATOR_BUSY: fields, INVALID_TIP_ID: null,
  WORKER_SICK: hiring,
  INVALID_PRICE_ALERT: market, PRICE_ALERT_LIMIT: market, PRICE_ALERT_NOT_FOUND: market,
  INVALID_WEEKLY_SUMMARY: null, RETURN_REPORT_NOT_FOUND: null, RISK_NOT_FOUND: null,
  RISK_ALREADY_RESOLVED: null, RISK_OPTION_NOT_FOUND: null, RISK_OPTION_UNAVAILABLE: null,
  RISK_SCOUT_REQUIRED: { label: 'Розглянути рішення', route: '#/mapa' }, RISK_ALREADY_SCOUTED: null, PEST_BELOW_THRESHOLD: null,
  OPERATION_BLOCKED: null, STORAGE_CAPACITY_EXCEEDED: null, POULTRY_HOUSE_ALREADY_OWNED: null,
  POULTRY_HOUSE_REQUIRED: { label: 'До тварин', route: '#/mapa/hospodarstvo/tvaryny' },
  INVALID_ANIMAL_COUNT: null, ANIMALS_REQUIRED: { label: 'До тварин', route: '#/mapa/hospodarstvo/tvaryny' },
  EGG_BATCH_NOT_FOUND: storage, PROCESSING_PLANT_ALREADY_OWNED: null,
  PROCESSING_PLANT_REQUIRED: { label: 'До переробки', route: '#/mapa/hospodarstvo/pererobka' },
  PROCESSING_OPERATOR_REQUIRED: hiring, WRONG_INPUT_PRODUCT: storage,
  DAILY_PROCESSING_CAPACITY_EXCEEDED: null, PROCESSED_BATCH_NOT_FOUND: storage,
  WORKER_EXHAUSTED: null, WORKER_TRAINING: null, GRADE_MAX: null, NO_RAISE_REQUEST: null,
  ROUTE_LOCKED: null, FREIGHT_TRUCK_REQUIRED: machines, DRIVER_REQUIRED: hiring,
  TRUCK_PAYLOAD_EXCEEDED: null, DELIVERY_MILESTONE_REQUIRED: null, INVALID_DEVELOPMENT_STAGE: null,
  MACHINE_NOT_FOUND: fleet, MACHINE_BUSY: fields, MACHINE_BROKEN: fleet, TO250_NOT_DUE: null, MACHINE_REPAIR_NOT_NEEDED: null,
  SPECIALTY_ALREADY_STAFFED: null, INVALID_GRADE: null, WORKER_NOT_FOUND: hiring, WORKER_BUSY: null,
  PAYROLL_ARREARS_OUTSTANDING: { label: 'До людей', route: '#/pratsivnyky' },
  FIELD_CATALOG_NOT_READY: null, PARCEL_NOT_FOUND: { label: 'До мапи', route: '#/mapa' },
  PARCEL_BUSY: null, PARCEL_ALREADY_RENTED: fields, PARCEL_ALREADY_OWNED: fields,
  TIER_LOCKED: null, TIER_BUY_LATER: null, PARCEL_PRICE_MISSING: null,
  FUEL_ONLY_AT_STATION: fleet, NEEDS_OWN_TRANSPORT: null, UNKNOWN_FUEL_TANK: null,
  NOT_ENOUGH_FUEL_FOR_TRIP: fleet, NOT_ENOUGH_FUEL_IN_TANK: fleet, MACHINE_NOT_AT_FIELD: fleet, IMPLEMENT_NOT_HITCHED: fleet,
  IMPLEMENT_NEEDS_TRACTOR: fleet, IMPLEMENT_MOVES_WITH_TRACTOR: null, NOT_SAME_PLACE: fleet, ALREADY_HITCHED: null,
  IMPLEMENT_HITCHED_ELSEWHERE: fleet, TRACTOR_ALREADY_HITCHED: fleet, NOT_HITCHED: null, MACHINE_ON_ROAD: null,
  NO_DRIVER: hiring, DRIVER_BUSY: null, ROUTE_STOPS_INVALID: null, ROUTE_SAME_PLACE: null, ROUTE_ENDS_AT_STATION: null,
  STOP_NOT_MY_FIELD: null, STOP_NOT_ALLOWED: null, STOP_POINT_MISSING: null, SITE_UNDER_CONSTRUCTION: null,
  HANGAR_FULL: { label: 'До складів', route: '#/sklady' }, REFUEL_ONLY_AT_STATION: null, REFUEL_OVER_CAPACITY: null, NOT_AT_STATION: null,
  SITE_NOT_FOR_SALE: null, BUILD_NEEDS_OWNED_PARCEL: { label: 'До землі', route: '#/zemlia' }, PARCEL_SITE_LIMIT: null,
  UNKNOWN_BUILDING_TYPE: null, LOGISTICS_UNAVAILABLE: null,
} satisfies Record<RefusalCode, ActionAvailability['nextStep']>;

export function explainRefusal(code: string, state?: WorldState | WorldStateV40, fieldId?: string): ActionAvailability {
  let reason = messageForCode(code);
  if (code === 'INSUFFICIENT_FUNDS') reason += ' Продайте частину урожаю на Базарі.';
  if (code === 'NO_OPERATOR') reason += ' Найміть оператора у розділі Люди.';
  if (code === 'MACHINE_BUSY' || code === 'OPERATOR_BUSY') reason += ' Дочекайтеся завершення роботи або оберіть підрядника.';
  if (code === 'OUTSIDE_SOWING_WINDOW' && state) {
    const field = 'fields' in state ? fieldId ? state.fields.find((item) => item.fieldId === fieldId) : state.fields[0] : null;
    const cropId = 'fields' in state ? field?.plannedCropId ?? field?.cropId : state.field.cropId;
    if (cropId) {
      const crop = getCrop(cropId);
      const year = Number(state.calendarDate.slice(0, 4)) + (state.calendarDate.slice(5) > crop.sowingWindow.end ? 1 : 0);
      reason = `Вікно сівби відкриється ${formatGameDate(`${year}-${crop.sowingWindow.start}`)}.`;
    }
  }
  return { enabled: false, reason, nextStep: isRefusalCode(code) ? refusalNextSteps[code] : null };
}
