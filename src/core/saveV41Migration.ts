import type { WorldStateV40, WorldStateV41 } from './types';
import { mergeV39IntoV40, projectV40ToV39 } from './saveV40Migration';
import type { WorldState } from './types';

export function migrateToV41(state: WorldStateV40): WorldStateV41 {
  return {
    ...structuredClone(state),
    schemaVersion: 41,
    fields: state.fields.map((field) => ({ ...structuredClone(field), riskLossPct: 0, pestScoutedAtMinute: null })),
    machines: state.machines.map((machine) => ({ ...machine, fault: null })),
    workers: state.workers.map((worker) => ({ ...structuredClone(worker), sickUntilMinute: null })),
    riskEvents: [],
    priceAlerts: [],
    marketShocks: [],
    weeklySummary: { lastWeekIndex: Math.floor(state.gameMinute / (7 * 1440)) },
    pendingReturnReport: null,
  };
}

export function projectV41ToV40(state: WorldStateV41): WorldStateV40 {
  const { riskEvents, priceAlerts, marketShocks, weeklySummary, pendingReturnReport, logistics, ...common } = state;
  void [riskEvents, priceAlerts, marketShocks, weeklySummary, pendingReturnReport, logistics];
  return {
    ...common,
    schemaVersion: 40,
    fields: state.fields.map(({ riskLossPct, pestScoutedAtMinute, ...field }) => {
      void [riskLossPct, pestScoutedAtMinute];
      return field;
    }),
    machines: state.machines.map(({ fault, ...machine }) => {
      void fault;
      return machine;
    }),
    workers: state.workers.map(({ sickUntilMinute, sickStartedAtMinute, sickSalaryDeductionUah, sickPayPendingUah, ...worker }) => {
      void [sickUntilMinute, sickStartedAtMinute, sickSalaryDeductionUah, sickPayPendingUah];
      return worker;
    }),
  };
}

export function mergeV40IntoV41(previous: WorldStateV41, updated: WorldStateV40): WorldStateV41 {
  const fields = new Map(previous.fields.map((field) => [field.fieldId, field]));
  const machines = new Map(previous.machines.map((machine) => [machine.unitId, machine]));
  const workers = new Map(previous.workers.map((worker) => [worker.workerId, worker]));
  return {
    ...updated,
    schemaVersion: 41,
    fields: updated.fields.map((field) => ({
      ...field,
      riskLossPct: field.riskLossPct ?? (field.cycle.no === fields.get(field.fieldId)?.cycle.no ? fields.get(field.fieldId)?.riskLossPct ?? 0 : 0),
      pestScoutedAtMinute: field.pestScoutedAtMinute === undefined ? fields.get(field.fieldId)?.pestScoutedAtMinute ?? null : field.pestScoutedAtMinute,
    })),
    machines: updated.machines.map((machine) => ({
      ...machine, fault: machine.fault === undefined ? machines.get(machine.unitId)?.fault ?? null : machine.fault,
    })),
    workers: updated.workers.map((worker) => ({
      ...workers.get(worker.workerId),
      ...worker, sickUntilMinute: worker.sickUntilMinute === undefined ? workers.get(worker.workerId)?.sickUntilMinute ?? null : worker.sickUntilMinute,
    })),
    riskEvents: previous.riskEvents,
    priceAlerts: previous.priceAlerts,
    marketShocks: previous.marketShocks,
    weeklySummary: previous.weeklySummary,
    pendingReturnReport: previous.pendingReturnReport,
    ...(previous.logistics ? { logistics: previous.logistics } : {}),
  };
}

export function projectV41ForExecution(state: WorldStateV41): WorldStateV40 {
  return { ...projectV41ToV40(state), fields: structuredClone(state.fields),
    machines: structuredClone(state.machines), workers: structuredClone(state.workers),
    marketShocks: structuredClone(state.marketShocks), riskEvents: structuredClone(state.riskEvents) };
}

export function projectV41ToV39(state: WorldStateV41): WorldState {
  return {
    ...projectV40ToV39(projectV41ToV40(state)),
    machines: structuredClone(state.machines),
    workers: structuredClone(state.workers),
    marketShocks: structuredClone(state.marketShocks),
    riskEvents: structuredClone(state.riskEvents),
  };
}

export function mergeV39IntoV41(previous: WorldStateV41, updated: WorldState): WorldStateV41 {
  const machines = new Map(updated.machines.map((machine) => [machine.unitId, machine]));
  const workers = new Map(updated.workers.map((worker) => [worker.workerId, worker]));
  const preserved: WorldStateV41 = {
    ...previous,
    machines: previous.machines.map((machine) => {
      const updatedMachine = machines.get(machine.unitId);
      return { ...machine, fault: updatedMachine?.fault === undefined ? machine.fault : updatedMachine.fault };
    }),
    workers: previous.workers.map((worker) => {
      const updatedWorker = workers.get(worker.workerId);
      return { ...worker, ...updatedWorker, sickUntilMinute: updatedWorker?.sickUntilMinute === undefined ? worker.sickUntilMinute : updatedWorker.sickUntilMinute };
    }),
  };
  return mergeV40IntoV41(preserved, mergeV39IntoV40(projectV41ToV40(previous), updated));
}
