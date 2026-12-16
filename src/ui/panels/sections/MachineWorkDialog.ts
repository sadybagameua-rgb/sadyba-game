import { fieldLabel } from '../../../core/fields';
import { canHitch } from '../../../core/fleet';
import { marketPrice } from '../../../core/market';
import { quoteOperation } from '../../../core/operations';
import { projectV41ForExecution } from '../../../core/saveV41Migration';
import type { OperationId, WorldStateV41 } from '../../../core/types';
import { getMachine } from '../../../data/catalog';
import { renderButton, renderLinkButton, renderModal } from '../../components';
import { formatDuration, formatHudDate, formatLiters, formatMoney } from '../../format';
import { escapeHtml } from '../../html';
import { explainRefusal } from '../../selectors/action';
import { dateForGameMinute } from '../../../core/calendar';
import { workerIdentity } from '../../selectors/workerIdentity';

export interface MachineWorkSelection {
  tractorUnitId: string;
  implementUnitId: string;
  fieldId: string;
}

export function selectedWorkOperation(state: WorldStateV41, selection: MachineWorkSelection): 'TILL' | 'DISC' | null {
  const model = state.machines.find((machine) => machine.unitId === selection.implementUnitId)?.modelId;
  return model === 'M-14' ? 'TILL' : model === 'M-19' || model === 'M-13' ? 'DISC' : null;
}

export function selectedWorkQuote(state: WorldStateV41, selection: MachineWorkSelection) {
  const operation = selectedWorkOperation(state, selection);
  if (!operation || !selection.fieldId) return null;
  return quoteOperation(projectV41ForExecution(state), selection.fieldId, operation, 'OWN', undefined, undefined, undefined, selection);
}

export function renderMachineWorkDialog(state: WorldStateV41, selection: MachineWorkSelection): string {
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
  const action = quote ? (quote.ok ? { enabled: true, reason: null, nextStep: null } : explainRefusal(quote.code ?? 'OPERATION_BLOCKED'))
    : { enabled: false, reason: 'Оберіть знаряддя та поле.', nextStep: null };
  const options = implementsOwned.map((unit) => {
    const model = getMachine(unit.modelId);
    const compatible = canHitch(tractorModel, model);
    const supported = unit.modelId === 'M-14' || unit.modelId === 'M-13' || unit.modelId === 'M-19';
    const reason = !compatible ? ` — Потрібен трактор від ${model.tractorPowerHpMin} к.с.`
      : !supported ? ' — Немає доступної роботи' : '';
    return `<option value="${escapeHtml(unit.unitId)}"${unit.unitId === selection.implementUnitId ? ' selected' : ''}${!compatible || !supported ? ' disabled' : ''}>${escapeHtml(model.name + reason)}</option>`;
  }).join('');
  const content = `<div class="machine-work-form">
    <label>Знаряддя<select data-work-implement><option value="">Оберіть знаряддя</option>${options}</select></label>
    ${implementsOwned.length ? '' : renderLinkButton({ className: 'staff-action', href: '#/tekhnika/kupivlia', content: 'Купити диски' })}
    <label>Поле<select data-work-field><option value="">Оберіть поле</option>${fields.map((field) => {
    const fieldQuote = operation ? quoteOperation(execution, field.fieldId, operation, 'OWN', undefined, undefined, undefined, selection) : null;
    const reason = fieldQuote && !fieldQuote.ok ? explainRefusal(fieldQuote.code ?? 'OPERATION_BLOCKED').reason : null;
    return `<option value="${escapeHtml(field.fieldId)}"${field.fieldId === selection.fieldId ? ' selected' : ''}>${escapeHtml(fieldLabel(state, field))} · ${field.areaHa} га${reason ? ` — ${escapeHtml(reason)}` : ''}</option>`;
  }).join('')}</select></label>
    <p>Операція: ${operation === 'DISC' ? 'Дискування' : operation === 'TILL' ? 'Культивація' : 'Оберіть знаряддя'}</p>
    ${quote ? `<p>Тривалість: ${formatDuration(quote.durationMinutes)} · пальне: ${formatLiters(quote.fuelLiters)} (${formatMoney(quote.fuelLiters * marketPrice(state, 'SKU-55'))})</p><p>Оператор: ${worker ? escapeHtml(workerIdentity(state.seed, worker).fullName) : 'не найнятий'} · почне зараз, закінчить ~${escapeHtml(end)}</p>` : ''}
    ${quote?.code === 'NO_OPERATOR' ? renderLinkButton({ className: 'staff-action', href: '#/pratsivnyky/naimannia', content: 'Найняти тракториста' }) : ''}
    ${quote?.code === 'INSUFFICIENT_FUEL_STOCK' ? renderLinkButton({ className: 'staff-action', href: '#/mapa/hospodarstvo/sklad', content: 'Купити пальне' }) : ''}
    ${quote?.code === 'WEATHER_BLOCKED' ? '<p>Сьогодні дощ — спробуй завтра</p>' : ''}
    ${renderButton({ className: 'staff-action', attributes: ' data-work-start', availability: action, reasonId: 'work-start-reason', content: operation === 'TILL' ? 'Почати культивацію' : 'Почати дискування' })}
    ${renderButton({ className: 'staff-action secondary', attributes: ' data-work-close', content: 'Скасувати' })}
  </div>`;
  return renderModal({ overlayClass: 'machine-work-overlay', dialogClass: 'machine-work-dialog', labelledBy: 'machine-work-title',
    header: '<h2 id="machine-work-title">Відправити на роботу</h2>', content });
}
