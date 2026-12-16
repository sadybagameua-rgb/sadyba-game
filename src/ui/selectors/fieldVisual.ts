import { getCrop } from '../../data/catalog';
import { visualAssumptions } from '../../core/config';
import { getField, taskForField } from '../../core/fields';
import type { ActiveTaskV40, FieldV40, WorldStateV40 } from '../../core/types';
import { selectFieldAgronomy } from './fieldAgronomy';
import { selectLoopStep } from './loopStep';
import { taskDone } from './taskProgress';
import { formatHa } from '../format';

export type FieldPhaseClass = 'UNRENTED' | 'FALLOW' | 'TILLED' | 'SOWN' | 'GROWING' | 'READY' | 'HARVESTING' | 'STUBBLE';
export type MapBadge = 'ACTION' | 'WORKING' | 'PROBLEM' | 'READY' | null;
export interface FieldVisualState {
  fieldId: string; oblastId: string; areaHa: number; phase: FieldPhaseClass;
  cropId: string | null; cropName: string | null; phaseIndex: number;
  workKind: 'TILL' | 'DISC' | 'FERTILIZE' | 'SOW' | 'SPRAY' | 'HARVEST' | 'SOIL_ANALYSIS' | 'PEST_SCOUT' | null;
  workedRatio: number;
  alerts: { drought: boolean; weeds: boolean; frost: boolean; harvestReady: boolean; leaseExpiring: boolean; machineFault: boolean; hail: boolean; pests: boolean; pestsAboveThreshold?: boolean };
  badge: MapBadge;
  title: string; status: string;
}

export interface FieldVisualIndex {
  field: FieldV40;
  fieldNumber: number;
  task: ActiveTaskV40 | null;
  unsoldBatch: WorldStateV40['batches'][number] | null;
  unreviewedCycle: boolean;
  reviewedCycle: boolean;
}

export function selectFieldVisualState(state: WorldStateV40, fieldId: string, index?: FieldVisualIndex): FieldVisualState {
  const field = index?.field ?? getField(state, fieldId);
  const foundTask = index ? index.task : taskForField(state, fieldId);
  const task = foundTask?.kind === 'DELIVERY' ? null : foundTask;
  const agronomy = selectFieldAgronomy(state, fieldId, field);
  const cropName = field.cropId ? getCrop(field.cropId).name : null;
  let phase: FieldPhaseClass;
  if (field.tenure === 'NONE') phase = 'UNRENTED';
  else if (field.stage === 'HARVESTING') phase = 'HARVESTING';
  else if (field.stage === 'READY') phase = 'READY';
  else if (field.cropId && field.progressPct < 5) phase = 'SOWN';
  else if (field.cropId) phase = 'GROWING';
  else if (field.tilled) phase = 'TILLED';
  else if (field.previousCropId) phase = 'STUBBLE';
  else phase = 'FALLOW';
  const alerts = {
    hail: Boolean(state.riskEvents?.some((risk) => risk.targetId === fieldId && risk.kind === 'HAIL' && risk.resolvedOptionId === null)),
    pests: Boolean(state.riskEvents?.some((risk) => risk.targetId === fieldId && risk.kind === 'PEST' && risk.resolvedOptionId === null)),
    pestsAboveThreshold: Boolean(state.riskEvents?.some((risk) => risk.targetId === fieldId && risk.kind === 'PEST'
      && risk.resolvedOptionId === null && risk.severityPct > 0 && field.pestScoutedAtMinute !== null
      && field.pestScoutedAtMinute !== undefined && field.pestScoutedAtMinute >= risk.createdAtMinute)),
    machineFault: Boolean(task?.executor === 'OWN' && state.machines.some((machine) => machine.fault
      && (task.machineUnitIds?.includes(machine.unitId) || task.machineUnitId === machine.unitId))),
    drought: agronomy?.water.status === 'посуха',
    weeds: agronomy?.weeds === 'вікно відкрите' || agronomy?.weeds === 'вікно пропущено',
    frost: (field.growth?.frostLossPct ?? 0) > 0,
    harvestReady: phase === 'READY',
    leaseExpiring: field.tenure === 'LEASED' && field.leaseUntilMinute !== null
      && field.leaseUntilMinute - state.gameMinute < visualAssumptions.leaseWarnDays * 1440,
  };
  const taskKind = task?.kind === 'SOWING' ? 'SOW' : task?.kind ?? null;
  const names: Record<NonNullable<FieldVisualState['workKind']>, string> = {
    TILL: 'Культивація', DISC: 'Дискування', FERTILIZE: 'Внесення добрив', SOW: 'Сівба',
    SPRAY: 'Обприскування', HARVEST: 'Збирання', SOIL_ANALYSIS: 'Аналіз ґрунту',
    PEST_SCOUT: 'Огляд шкідників',
  };
  const workedRatio = task ? taskDone(task) : 0;
  const crop = field.plannedCropId ?? field.cropId ?? 'C-03';
  const problem = alerts.hail || alerts.pests || alerts.machineFault || alerts.drought || alerts.weeds || alerts.frost || alerts.leaseExpiring;
  const badge: MapBadge = problem ? 'PROBLEM' : alerts.harvestReady ? 'READY'
    : selectLoopStep(state, crop, fieldId, Boolean(field.plannedCropId), index).primary.enabled ? 'ACTION'
      : task ? 'WORKING' : null;
  const namesByPhase: Record<FieldPhaseClass, string> = {
    UNRENTED: 'Не орендовано', FALLOW: field.tenure === 'LEASED' ? 'Орендовано · вільне' : 'Власне · вільне', TILLED: 'Ґрунт оброблено',
    SOWN: 'Посіяно', GROWING: 'Посіви ростуть', READY: 'Готове до збирання',
    HARVESTING: 'Збирання врожаю', STUBBLE: 'Поле після збирання',
  };
  const status = alerts.machineFault ? 'Поломка техніки · роботу призупинено' : task && taskKind
    ? `${names[taskKind]} · ${Math.round(workedRatio * 100)} % · ще ${Math.ceil(task.remainingMinutes / 60)} год`
    : cropName && agronomy
      ? `${cropName} · ${agronomy.phase.name} · ${Math.round(field.progressPct)} %${agronomy.water.status === 'стрес' ? ' · нестача вологи' : ''}`
      : namesByPhase[phase];
  return {
    fieldId, oblastId: field.oblastId, areaHa: field.areaHa, phase, cropId: field.cropId,
    cropName, phaseIndex: agronomy?.phase.index ?? -1, workKind: taskKind,
    workedRatio, alerts, badge,
    title: `Поле ${(index?.fieldNumber ?? state.fields.indexOf(field)) + 1} · ${formatHa(field.areaHa)}`, status,
  };
}
