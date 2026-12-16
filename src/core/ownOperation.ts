import { getMachine } from '../data/catalog';
import { dispatchV40 } from './dispatchV40';
import { machineKind } from './fleet';
import { applyOwnOperationFuel, checkOwnOperationPlacement, hangarFreeSlots, refLonLat, roadKm } from './logistics';
import { mergeV40IntoV41, projectV41ForExecution } from './saveV41Migration';
import type { LogisticsRef, WorldStateV40, WorldStateV41 } from './types';

type DispatchCommand = Parameters<typeof dispatchV40>[1];
type DispatchCatalog = Parameters<typeof dispatchV40>[2];
const OWN_FIELD_OPERATIONS = ['TILL_FIELD', 'DISC_FIELD', 'FERTILIZE_FIELD', 'SPRAY_FIELD', 'SOW_CROP'];

export function isOwnFieldOperation(command: { commandType: string; payload: unknown }): boolean {
  const payload = command.payload as { executor?: string; fieldId?: string } | null;
  return OWN_FIELD_OPERATIONS.includes(command.commandType) && payload?.executor === 'OWN' && typeof payload.fieldId === 'string';
}

/** Найближчий мій готовий ангар з вільними місцями для трактора й причепленого; інакше — лишитися на краю поля. */
export function defaultReturnTarget(state: WorldStateV41, fieldId: string, tractorUnitId: string): LogisticsRef | null {
  const from = refLonLat(state, { kind: 'FIELD', fieldId });
  const attached = 1 + Object.values(state.logistics?.machines ?? {}).filter((item) => item.hitchedToUnitId === tractorUnitId).length;
  const hangars = (state.logistics?.sites ?? []).filter((site) => site.kind === 'HANGAR' && site.readyAtMinute <= state.gameMinute
    && hangarFreeSlots(state, site.siteId) >= attached);
  if (!from || hangars.length === 0) return null;
  const nearest = hangars.map((site) => ({ site, km: roadKm(from, site.lonLat) })).sort((a, b) => a.km - b.km)[0]!;
  return { kind: 'SITE', siteId: nearest.site.siteId };
}

/**
 * Робота власною технікою (DEC-118): трактор і знаряддя мають стояти на краю цього поля, знаряддя — причеплене,
 * пальне береться з бака трактора (спільний запас fuelStockLiters не змінюється). Після роботи трактор їде в returnTo.
 */
export function executeOwnFieldOperationV41(
  before: WorldStateV41, command: DispatchCommand, catalog: DispatchCatalog, returnTo?: LogisticsRef | null,
): { ok: boolean; code: string; state: WorldStateV41 | WorldStateV40; events: string[] } {
  const fieldId = (command.payload as { fieldId: string }).fieldId;
  const probe: WorldStateV40 = { ...projectV41ForExecution(before), fuelStockLiters: 1_000_000 };
  const result = dispatchV40(probe, command, catalog);
  if (!result.ok || result.state.schemaVersion !== 40) return { ...result, state: before };
  const liters = result.state.fuelMovements.find((movement) => movement.movementId === command.commandKey)?.liters ?? 0;
  const task = result.state.activeTasks.find((item) => item.kind !== 'DELIVERY'
    && !probe.activeTasks.some((old) => old.kind !== 'DELIVERY' && old.taskId === item.taskId));
  const units = task && task.kind !== 'DELIVERY' ? task.machineUnitIds ?? [] : [];
  const tractorId = units.find((id) => {
    const machine = before.machines.find((item) => item.unitId === id);
    return machine !== undefined && machineKind(getMachine(machine.modelId)) === 'tractor';
  }) ?? units[0];
  if (!tractorId) return { ok: false, code: 'NO_TRACTOR', state: before, events: [] };
  const check = checkOwnOperationPlacement(before, fieldId, tractorId, units.filter((id) => id !== tractorId), liters);
  if (check.code) return { ok: false, code: check.code, state: before, events: [] };
  const merged = mergeV40IntoV41(before, result.state);
  merged.logistics = structuredClone(before.logistics);
  applyOwnOperationFuel(merged, before, command.commandKey, tractorId, liters,
    returnTo === undefined ? defaultReturnTarget(before, fieldId, tractorId) : returnTo);
  return { ...result, state: merged };
}
