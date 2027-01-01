import { fieldLabel } from '../../../core/fields';
import { canHitch } from '../../../core/fleet';
import { marketPrice } from '../../../core/market';
import { quoteOperation } from '../../../core/operations';
import { projectV41ForExecution } from '../../../core/saveV41Migration';
import type { CropId, OperationId, WorldStateV41 } from '../../../core/types';
import { getMachine, getOperation, operationCatalog } from '../../../data/catalog';
import { renderButton, renderLinkButton, renderModal } from '../../components';
import { formatDuration, formatHudDate, formatLiters, formatMoney } from '../../format';
import { escapeHtml } from '../../html';
import { explainRefusal } from '../../selectors/action';
import { dateForGameMinute } from '../../../core/calendar';
import { workerIdentity } from '../../selectors/workerIdentity';
import { selectReturnOptions, selectWorkPlacement } from '../../selectors/logisticsView';

export interface MachineWorkSelection {
  tractorUnitId: string;
  implementUnitId: string;
  fieldId: string;
}

export function selectedWorkOperation(state: WorldStateV41, selection: MachineWorkSelection): Exclude<OperationId, 'HARVEST'> | null {
  const model = state.machines.find((machine) => machine.unitId === selection.implementUnitId)?.modelId;
  if (!model) return null;
  const operation = operationCatalog.find((item) => item.id !== 'HARVEST'
    && (item.implementModelIds ?? [item.implementModelId]).includes(model))?.id;
  return operation && operation !== 'HARVEST' ? operation : null;
}

export function selectedWorkCrop(state: WorldStateV41, fieldId: string): CropId | null {
  const field = state.fields.find((item) => item.fieldId === fieldId);
  return field?.cropId ?? field?.plannedCropId ?? null;
}

export function selectedWorkQuote(state: WorldStateV41, selection: MachineWorkSelection) {
  const operation = selectedWorkOperation(state, selection);
  if (!operation || !selection.fieldId) return null;
  const cropId = selectedWorkCrop(state, selection.fieldId);
  if ((operation === 'SOW' || operation === 'FERTILIZE') && !cropId) return null;
  const execution = projectV41ForExecution(state);
  // Із логістикою пальне береться з бака трактора, а не зі спільного запасу: перевірку бака робить selectWorkPlacement.
  const probe = state.logistics ? { ...execution, fuelStockLiters: 1_000_000 } : execution;
  return quoteOperation(probe, selection.fieldId, operation, 'OWN', cropId ?? undefined, undefined, undefined, selection);
}

export function renderMachineWorkDialog(state: WorldStateV41, selection: MachineWorkSelection, workReturn?: string | null): string {
  const tractor = state.machines.find((machine) => machine.unitId === selection.tractorUnitId);
  if (!tractor) throw new Error('OPERATION_TRACTOR_MISSING');
  const tractorModel = getMachine(tractor.modelId);
  const busyIds = new Set(state.activeTasks.flatMap((task) => task.kind === 'DELIVERY'
    ? [task.truckUnitId] : [...(task.machineUnitIds ?? []), ...(task.machineUnitId ? [task.machineUnitId] : [])]));
  const implementsOwned = state.machines.filter((machine) => getMachine(machine.modelId).tractorPowerHpMin !== undefined
    && !machine.fault && machine.conditionPct > 10 && !busyIds.has(machine.unitId));
  const fields = state.fields.filter((field) => field.tenure !== 'NONE');
  const operation: OperationId | null = selectedWorkOperation(state, selection);
  const quote = selectedWorkQuote(state, selection);
  const execution = projectV41ForExecution(state);
  const worker = state.workers.find((item) => item.workerId === quote?.operatorWorkerId);
  const endMinute = state.gameMinute + (quote?.durationMinutes ?? 0);
  const end = formatHudDate(dateForGameMinute(endMinute), endMinute % 1440);
  const needsCrop = (operation === 'SOW' || operation === 'FERTILIZE')
    && selection.fieldId !== '' && !selectedWorkCrop(state, selection.fieldId);
  const placement = quote?.ok ? selectWorkPlacement(state, selection.fieldId, selection.tractorUnitId, selection.implementUnitId, quote.fuelLiters) : null;
  const returns = state.logistics && quote?.ok ? selectReturnOptions(state, selection.fieldId, selection.tractorUnitId, workReturn) : null;
  const tank = state.logistics?.machines[selection.tractorUnitId]?.fuelLiters;
  const action = placement ? { enabled: false, reason: placement.reason, nextStep: null } : quote ? (quote.ok ? { enabled: true, reason: null, nextStep: null } : explainRefusal(quote.code ?? 'OPERATION_BLOCKED'))
    : { enabled: false, reason: needsCrop ? 'Спершу оберіть культуру на полі.' : 'Оберіть знаряддя та поле.', nextStep: null };
  const options = implementsOwned.map((unit) => {
    const model = getMachine(unit.modelId);
    const compatible = canHitch(tractorModel, model);
    const supported = selectedWorkOperation(state, { ...selection, implementUnitId: unit.unitId }) !== null;
    const reason = !compatible ? ` — Потрібен трактор від ${model.tractorPowerHpMin} к.с.`
      : !supported ? ' — Немає доступної роботи' : '';
    return `<option value="${escapeHtml(unit.unitId)}"${unit.unitId === selection.implementUnitId ? ' selected' : ''}${!compatible || !supported ? ' disabled' : ''}>${escapeHtml(model.name + reason)}</option>`;
  }).join('');
  const content = `<div class="machine-work-form">
    <label>Знаряддя<select data-work-implement><option value="">Оберіть знаряддя</option>${options}</select></label>
    ${implementsOwned.length ? '' : renderLinkButton({ className: 'staff-action', href: '#/tekhnika/kupivlia', content: 'Купити диски' })}
    <label>Поле<select data-work-field><option value="">Оберіть поле</option>${fields.map((field) => {
    const cropId = selectedWorkCrop(state, field.fieldId);
    const needsFieldCrop = (operation === 'SOW' || operation === 'FERTILIZE') && !cropId;
    // DEC-118: із логістикою пальне береться з бака трактора, тож спільний запас тут не перевіряємо (як у selectedWorkQuote).
    const fieldProbe = state.logistics ? { ...execution, fuelStockLiters: 1_000_000 } : execution;
    const fieldQuote = operation && !needsFieldCrop ? quoteOperation(fieldProbe, field.fieldId, operation, 'OWN', cropId ?? undefined, undefined, undefined, selection) : null;
    const reason = needsFieldCrop ? 'Спершу оберіть культуру на полі.'
      : fieldQuote && !fieldQuote.ok ? explainRefusal(fieldQuote.code ?? 'OPERATION_BLOCKED').reason : null;
    return `<option value="${escapeHtml(field.fieldId)}"${field.fieldId === selection.fieldId ? ' selected' : ''}>${escapeHtml(fieldLabel(state, field))} · ${field.areaHa} га${reason ? ` — ${escapeHtml(reason)}` : ''}</option>`;
  }).join('')}</select></label>
    <p>Операція: ${operation ? escapeHtml(getOperation(operation).name) : 'Оберіть знаряддя'}</p>
    ${quote && tank !== undefined ? `<p data-work-fuel>Тривалість: ${formatDuration(quote.durationMinutes)} · пальне з бака: ${formatLiters(quote.fuelLiters)} · у баку зараз ${formatLiters(Math.round(tank * 10) / 10)}</p>` : ''}
    ${placement ? `<p class="work-placement" data-work-placement="${placement.code}">${escapeHtml(placement.reason)}</p>` : ''}
    ${placement?.code === 'IMPLEMENT_NOT_HITCHED' ? renderButton({ className: 'staff-action secondary', attributes: ' data-work-hitch', content: 'Причепити…' }) : ''}
    ${placement?.code === 'MACHINE_NOT_AT_FIELD' ? renderButton({ className: 'staff-action secondary', attributes: ` data-work-route="${escapeHtml(selection.fieldId)}"`, content: 'Поїхати на це поле…' }) : ''}
    ${placement?.code === 'NOT_ENOUGH_FUEL_IN_TANK' ? renderButton({ className: 'staff-action secondary', attributes: ` data-work-route="${escapeHtml(selection.fieldId)}" data-work-route-station`, content: 'Маршрут через АЗС' }) : ''}
    ${returns ? `<label>Після роботи<select data-work-return>${returns.options.map((item) => `<option value="${escapeHtml(item.value)}"${item.selected ? ' selected' : ''}>${escapeHtml(item.label)}</option>`).join('')}</select></label>${returns.summary ? `<p data-work-return-summary>${escapeHtml(returns.summary)}</p>` : ''}` : ''}
    ${quote && tank === undefined ? `<p>Тривалість: ${formatDuration(quote.durationMinutes)} · пальне: ${formatLiters(quote.fuelLiters)} (${formatMoney(quote.fuelLiters * marketPrice(state, 'SKU-55'))})</p>` : ''}
    ${quote ? `<p>Оператор: ${worker ? escapeHtml(workerIdentity(state.seed, worker).fullName) : 'не найнятий'} · почне зараз, закінчить ~${escapeHtml(end)}</p>` : ''}
    ${quote?.code === 'NO_OPERATOR' ? renderLinkButton({ className: 'staff-action', href: '#/pratsivnyky/naimannia', content: 'Найняти тракториста' }) : ''}
    ${quote?.code === 'INSUFFICIENT_FUEL_STOCK' && !state.logistics ? renderLinkButton({ className: 'staff-action', href: '#/mapa/hospodarstvo/sklad', content: 'Купити пальне' }) : ''}
    ${quote?.code === 'WEATHER_BLOCKED' ? '<p>Сьогодні дощ — спробуй завтра</p>' : ''}
    <div class="machine-work-actions">
      ${renderButton({ className: 'staff-action', attributes: ' data-work-start', availability: action, reasonId: 'work-start-reason', content: operation === 'DISC' ? 'Почати дискування' : operation === 'TILL' ? 'Почати культивацію' : 'Почати роботу' })}
      ${renderButton({ className: 'staff-action secondary', attributes: ' data-work-close', content: 'Скасувати' })}
    </div>
  </div>`;
  return renderModal({ overlayClass: 'machine-work-overlay', dialogClass: 'machine-work-dialog', labelledBy: 'machine-work-title',
    header: '<h2 id="machine-work-title">Відправити на роботу</h2>', content });
}
