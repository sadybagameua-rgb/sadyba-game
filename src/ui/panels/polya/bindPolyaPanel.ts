import type { Command, CommandV40, WorldState, WorldStateV40 } from '../../../core/types';
import { migrateToV40 } from '../../../core/saveV40Migration';
import { activeFieldMachineTask, isFieldCropId, type FieldCropId } from '../../fieldConstants';
import { selectFieldWorks, selectFieldWorksV40 } from '../../selectors/fieldWorks';

interface PolyaPanelBindings {
  root: HTMLElement;
  state: WorldState;
  stateV40?: WorldStateV40;
  selectedCropId: FieldCropId;
  selectedFieldId: string | null;
  onCropChange: (cropId: FieldCropId) => void;
  onFieldSelect: (fieldId: string, focusKey: string | null) => void;
  onMachineDialog: (fieldId: string | null) => void;
  onTabFocus: (focusKey: string | null) => void;
  onOpenCropForecast?: (fieldId: string) => void;
  onOpenCycleSummary?: (fieldId: string, cycleNo: number) => void;
  issue: (command: Command | CommandV40) => void;
}

let machineDialogDocument: Document | null = null;
let machineDialogKeydown: ((event: KeyboardEvent) => void) | null = null;

export function bindPolyaPanel({
  root,
  state,
  stateV40,
  selectedCropId,
  selectedFieldId,
  onCropChange,
  onFieldSelect,
  onMachineDialog,
  onTabFocus,
  onOpenCropForecast,
  onOpenCycleSummary,
  issue,
}: PolyaPanelBindings): void {
  if (machineDialogDocument && machineDialogKeydown) {
    machineDialogDocument.removeEventListener('keydown', machineDialogKeydown);
  }
  machineDialogDocument = null;
  machineDialogKeydown = null;

  const fieldId = selectedFieldId ?? state.field.fieldId;
  const currentV40 = stateV40 ?? migrateToV40(state);
  const dialog = root.querySelector<HTMLElement>('#field-machines-sheet');
  if (dialog) {
    machineDialogDocument = document;
    machineDialogKeydown = (event) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      onMachineDialog(null);
    };
    machineDialogDocument.addEventListener('keydown', machineDialogKeydown);
    dialog.addEventListener('keydown', (event) => {
    if (event.key !== 'Tab') return;
    const controls = [...dialog.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],select,input,[tabindex="0"]')];
    const first = controls[0];
    const last = controls.at(-1);
    if (!first || !last) return;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
    });
  }
  root.querySelectorAll<HTMLButtonElement>('[data-field-work]').forEach((button) => {
    button.addEventListener('click', () => {
      if (button.disabled) return;
      const work = selectFieldWorks(state, fieldId, selectedCropId)
        .find((item) => item.type === button.dataset.fieldWork);
      if (work?.command) issue(work.command);
    });
  });
  root.querySelectorAll<HTMLButtonElement>('[data-field-op][data-executor][data-field-id]').forEach((button) => {
    button.addEventListener('click', () => {
      if (button.disabled) return;
      const selectedId = button.dataset.fieldId;
      const operation = button.dataset.fieldOp;
      const executor = button.dataset.executor;
      if (!selectedId || !operation || (executor !== 'OWN' && executor !== 'CONTRACTOR')) return;
      const work = selectFieldWorksV40(currentV40, selectedId, selectedCropId)
        .find((item) => item.operation === operation);
      const command = work?.executors.find((item) => item.executor === executor)?.command;
      if (command) issue(command);
    });
  });
  root.querySelector<HTMLButtonElement>('[data-open-crop-forecast]')?.addEventListener('click', () => {
    onOpenCropForecast?.(fieldId);
  });
  root.querySelectorAll<HTMLButtonElement>('[data-cycle-summary-field][data-cycle-summary-no]').forEach((button) => {
    button.addEventListener('click', () => {
      const reportFieldId = button.dataset.cycleSummaryField;
      const cycleNo = Number(button.dataset.cycleSummaryNo);
      if (reportFieldId && Number.isInteger(cycleNo) && cycleNo > 0) onOpenCycleSummary?.(reportFieldId, cycleNo);
    });
  });

  root.querySelector<HTMLButtonElement>('[data-action="open-field-machines"]')?.addEventListener('click', () => {
    if (!activeFieldMachineTask(state, fieldId)) return;
    onMachineDialog(fieldId);
  });
  root.querySelectorAll<HTMLButtonElement>('[data-action="close-field-machines"]').forEach((button) => {
    button.addEventListener('click', () => {
      onMachineDialog(null);
    });
  });

  root.querySelectorAll<HTMLButtonElement>('.polya-field-area[data-field-id]').forEach((area) => {
    area.addEventListener('click', () => {
      const selectedId = area.dataset.fieldId;
      if (selectedId && selectedId !== selectedFieldId) {
        onFieldSelect(selectedId, area.dataset.focusKey ?? null);
      }
    });
  });

  const tabList = root.querySelector<HTMLElement>('.polya-tabs');
  tabList?.querySelectorAll<HTMLButtonElement>('[role="tab"]').forEach((button) => {
    button.addEventListener('click', () => {
      const targetHash = button.dataset.hash;
      if (targetHash && window.location.hash !== targetHash) {
        onTabFocus(button.dataset.focusKey ?? null);
        window.location.hash = targetHash;
      }
    });
  });
  tabList?.addEventListener('keydown', (event) => {
    if (!(event.target instanceof HTMLButtonElement)) return;
    const buttons = [...tabList.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
    const currentIndex = buttons.indexOf(event.target);
    const targetIndex = event.key === 'ArrowRight'
      ? (currentIndex + 1) % buttons.length
      : event.key === 'ArrowLeft'
        ? (currentIndex - 1 + buttons.length) % buttons.length
        : event.key === 'Home'
          ? 0
          : event.key === 'End'
            ? buttons.length - 1
            : -1;
    const target = buttons[targetIndex];
    if (!target) return;
    event.preventDefault();
    onTabFocus(target.dataset.focusKey ?? null);
    const targetHash = target.dataset.hash;
    if (targetHash && window.location.hash !== targetHash) window.location.hash = targetHash;
    else target.focus();
  });

  root.querySelectorAll<HTMLSelectElement>('[data-crop-choice]').forEach((select) => {
    select.addEventListener('change', (event) => {
      const value = (event.currentTarget as HTMLSelectElement).value;
      if (isFieldCropId(value)) onCropChange(value);
    });
  });
  root.querySelector<HTMLSelectElement>('[data-field-choice]')?.addEventListener('change', (event) => {
    const selectedId = (event.currentTarget as HTMLSelectElement).value;
    if (selectedId !== selectedFieldId && currentV40.fields.some((field) => field.fieldId === selectedId)) {
      onFieldSelect(selectedId, null);
    }
  });
}
