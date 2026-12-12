import { assumptions } from '../../core/config';
import { payrollDueUah } from '../../core/engine';
import { processWorkersDay } from '../../core/staffing';
import { dateForGameMinute } from '../../core/calendar';
import { getField } from '../../core/fields';
import { fieldRentUah } from '../../core/lease';
import { marketPrice } from '../../core/market';
import { quoteOperation } from '../../core/operations';
import { dispatchV40 } from '../../core/dispatchV40';
import { projectV41ToV39, projectV41ForExecution } from '../../core/saveV41Migration';
import { getMachine } from '../../data/catalog';
import type { CostCategory, OperationId, WorldStateV40, WorldStateV41 } from '../../core/types';
import { selectCropForecast } from './cropForecast';
import { selectLoopStep } from './loopStep';
import { fieldLabel } from './labels';
import { formatMoney } from '../format';
import { explainRefusal } from './action';

export function selectFieldEconomics(state: WorldStateV40, fieldId: string) {
  const field = getField(state, fieldId);
  const cropId = field.cropId ?? field.plannedCropId;
  const categories = (Object.entries(field.cycle.costs) as [CostCategory, number][])
    .map(([category, amountUah]) => ({ category, amountUah }));
  const costsUah = categories.reduce((sum, line) => sum + line.amountUah, 0);
  const expectedTons = cropId ? selectCropForecast(state, fieldId, cropId).tons : 0;
  return { fieldId, categories, costsUah, costUahPerHa: costsUah / field.areaHa, expectedTons,
    breakEvenUahPerTon: expectedTons > 0 ? costsUah / expectedTons : null,
    priceUahPerTon: cropId ? marketPrice(state, cropId) : null };
}

export function selectOperationCostComparison(state: WorldStateV40, fieldId: string, operation: OperationId) {
  const field = getField(state, fieldId);
  const cropId = field.cropId ?? field.plannedCropId ?? undefined;
  const contractor = quoteOperation(state, fieldId, operation, 'CONTRACTOR', cropId);
  const own = quoteOperation(state, fieldId, operation, 'OWN', cropId);
  const operator = state.workers.find((worker) => worker.workerId === own.operatorWorkerId);
  const units = own.machineUnitIds.map((id) => {
    const unit = state.machines.find((unit) => unit.unitId === id);
    if (!unit) throw new Error(`OPERATION_MACHINE_MISSING:${id}`);
    return unit;
  });
  const available = units.length > 0 && operator !== undefined;
  const fuelUah = Number((own.fuelLiters * marketPrice(state, 'SKU-55')).toFixed(2));
  const wearUah = units.reduce((sum, unit) => sum + assumptions.machineWearPercentPerEngineHour * own.hours
    * getMachine(unit.modelId).priceUah / 100, 0);
  const operatorUah = operator ? operator.monthlySalaryUah / 30 / assumptions.shiftNormHours * own.hours : 0;
  const ownUah = available ? fuelUah + wearUah + operatorUah : null;
  const detail = ownUah === null ? `Підрядник ${formatMoney(contractor.feeUah)}. Своєї техніки або оператора для цієї роботи немає.`
    : `Підрядник ${formatMoney(contractor.feeUah)} · Своя техніка ≈ ${formatMoney(ownUah)} (пальне ${formatMoney(fuelUah)} + знос ${formatMoney(wearUah)} + робота оператора ${formatMoney(operatorUah)}; знос і зарплата орієнтовно).`;
  return { contractorUah: contractor.feeUah, ownUah, fuelLiters: own.fuelLiters, fuelUah, wearUah, operatorUah,
    detail, availability: own.ok ? { enabled: true, reason: null, nextStep: null } : explainRefusal(own.code!, state, fieldId) };
}

export interface CashFlowPayment {
  id: string; minute: number; date: string; label: string; amountUah: number; paidUah: number;
  cashAfterUah: number; shortfallUah: number;
}

export function selectCashFlow(state: WorldStateV41, horizonDays = 56) {
  if (!Number.isInteger(horizonDays) || horizonDays <= 0) throw new Error('INVALID_CASH_FLOW_HORIZON');
  const horizon = state.gameMinute + horizonDays * 1440;
  const execution = projectV41ForExecution(state);
  const known = projectV41ToV39(state);
  known.workers = structuredClone(state.workers);
  const payments: CashFlowPayment[] = [];
  let cash = state.balance.UAH;
  let budget = cash;
  let minimumCashUah = cash;
  const firstDay = Math.floor(state.gameMinute / 1440);
  const deliveries = state.activeTasks.filter((task) => task.kind === 'DELIVERY')
    .map((task) => ({ minute: state.gameMinute + task.remainingMinutes,
      amountUah: Number((task.quantityTons * task.salePriceUahPerTon).toFixed(2)), id: task.taskId }));
  const receipts: { id: string; minute: number; amountUah: number; label: string }[] = [];
  for (let day = firstDay + 1; day * 1440 <= horizon; day++) {
    const minute = day * 1440;
    for (const delivery of deliveries.filter((delivery) => delivery.minute <= minute
      && delivery.minute > state.gameMinute && !receipts.some((entry) => entry.id === delivery.id))) {
      cash += delivery.amountUah;
      budget += delivery.amountUah;
      receipts.push({ ...delivery, label: 'Доставка за погодженою ціною' });
    }
    known.gameMinute = minute;
    known.calendarDate = dateForGameMinute(minute);
    processWorkersDay(known);
    const previousDate = dateForGameMinute(minute - 1440);
    if (known.calendarDate.slice(8, 10) !== assumptions.payrollDayOfMonth
      || known.calendarDate.slice(0, 7) === previousDate.slice(0, 7)
      || state.ledger.some((entry) => entry.key === `PAYROLL-${known.calendarDate.slice(0, 7)}`)) continue;
    const due = payrollDueUah(known);
    if (due <= 0) continue;
    const paidUah = Number(Math.min(cash, due).toFixed(2));
    budget = Number((budget - (due - known.payrollArrearsUah) - (payments.length === 0 ? known.payrollArrearsUah : 0)).toFixed(2));
    cash = Number((cash - paidUah).toFixed(2));
    known.payrollArrearsUah = Number((due - paidUah).toFixed(2));
    minimumCashUah = Math.min(minimumCashUah, budget);
    payments.push({ id: `payroll:${known.calendarDate}`, minute, date: known.calendarDate, label: 'Зарплата й відомі лікарняні',
      amountUah: due, paidUah, cashAfterUah: budget, shortfallUah: known.payrollArrearsUah });
    for (const worker of known.workers) {
      worker.sickPayPendingUah = 0;
      worker.sickSalaryDeductionUah = 0;
    }
  }
  const optional: { id: string; label: string; minute: number | null; amountUah: number }[] = [];
  for (const delivery of deliveries.filter((delivery) => delivery.minute <= horizon && delivery.minute > state.gameMinute
    && !receipts.some((entry) => entry.id === delivery.id))) {
    cash += delivery.amountUah;
    budget += delivery.amountUah;
    receipts.push({ ...delivery, label: 'Доставка за погодженою ціною' });
  }
  for (const field of state.fields) {
    if (field.tenure === 'LEASED' && field.leaseUntilMinute !== null && field.leaseUntilMinute <= horizon) {
      optional.push({ id: `renew:${field.fieldId}`, label: `Продовження оренди · ${fieldLabel(field, state)} (за вашим рішенням)`,
        minute: field.leaseUntilMinute, amountUah: fieldRentUah(field) });
    }
    const step = selectLoopStep(execution, field.cropId ?? field.plannedCropId ?? 'C-03', field.fieldId, Boolean(field.plannedCropId));
    const commands = step.primary.commands ?? (step.primary.command ? [step.primary.command] : []);
    let preview: WorldStateV40 = execution;
    let amountUah = 0;
    let valid = step.primary.enabled;
    for (const command of commands) {
      const result = dispatchV40(preview, command);
      if (!result.ok) { valid = false; break; }
      amountUah += result.state.ledger.slice(preview.ledger.length)
        .filter((entry) => entry.kind === 'EXPENSE').reduce((sum, entry) => sum + entry.amount, 0);
      preview = result.state;
    }
    if (valid && amountUah > 0) optional.push({ id: `work:${field.fieldId}`, label: `${fieldLabel(field, state)} · ${step.primary.label} (за вашим рішенням)`,
      minute: null, amountUah });
  }
  for (const unit of state.machines.filter((unit) => unit.hoursSinceTo250 >= assumptions.to250IntervalEngineHours * 0.9)) {
    optional.push({ id: `to:${unit.unitId}`, label: `ТО-250 · ${getMachine(unit.modelId).name} (за вашим рішенням)`,
      minute: null, amountUah: assumptions.to250ServiceCostUah });
  }
  const inventoryUah = state.batches.reduce((sum, batch) => sum + Math.max(0, batch.quantityTons - batch.reservedTons)
    * marketPrice(state, batch.skuCode === 'SKU-21' ? 'C-03' : 'C-08'), 0)
    + state.eggBatches.reduce((sum, batch) => sum + batch.quantityThousands * marketPrice(state, 'SKU-64'), 0)
    + state.processedBatches.reduce((sum, batch) => sum + batch.quantityTons * marketPrice(state, batch.skuCode), 0);
  const weeks = Array.from({ length: Math.ceil(horizonDays / 7) }, (_, index) => ({
    weekIndex: index, payments: payments.filter((payment) => payment.minute > state.gameMinute + index * 7 * 1440
      && payment.minute <= state.gameMinute + (index + 1) * 7 * 1440),
  }));
  return { cashNowUah: state.balance.UAH, payments, receipts, optional, weeks, inventoryUah,
    minimumCashUah, shortage: payments.find((payment) => payment.shortfallUah > 0) ?? null,
    note: 'За чинними окладами й відомими лікарняними та навчанням; без майбутніх кадрових рішень і непередбачених подій. Оренда, роботи та ТО не списуються автоматично.' };
}
