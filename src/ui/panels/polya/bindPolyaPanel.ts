import type { Command, WorldState } from '../../../core/types';
import { isFieldCropId, type FieldCropId } from '../../fieldConstants';
import { selectFieldMachines } from '../../selectors/fieldMachines';
import { selectFieldWorks } from '../../selectors/fieldWorks';

interface PolyaPanelBindings {
  root: HTMLElement;
  state: WorldState;
  selectedCropId: FieldCropId;
  selectedFieldId: string | null;
  onCropChange: (cropId: FieldCropId) => void;
  onFieldSelect: (fieldId: string, focusKey: string | null) => void;
  onMachineDialog: (fieldId: string | null) => void;
  onTabFocus: (focusKey: string | null) => void;
  issue: (command: Command) => void;
}

let machineDialogDocument: Document | null = null;
let machineDialogKeydown: ((event: KeyboardEvent) => void) | null = null;

export function bindPolyaPanel({
  root,
  state,
  selectedCropId,
  selectedFieldId,
  onCropChange,
  onFieldSelect,
  onMachineDialog,
  onTabFocus,
  issue,
}: PolyaPanelBindings): void {
  if (machineDialogDocument && machineDialogKeydown) {
    machineDialogDocument.removeEventListener('keydown', machineDialogKeydown);
  }
  machineDialogDocument = null;
  machineDialogKeydown = null;

  const fieldId = selectedFieldId ?? state.field.fieldId;
  const dialog = root.querySelector<HTMLElement>('.field-machines-dialog');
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

  root.querySelector<HTMLButtonElement>('[data-action="open-field-machines"]')?.addEventListener('click', () => {
    if (selectFieldMachines(state, fieldId).length === 0) return;
    onMachineDialog(fieldId);
  });
  root.querySelector<HTMLButtonElement>('[data-action="close-field-machines"]')?.addEventListener('click', () => {
    onMachineDialog(null);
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
  tabList?.querySelectorAll<HTMLButtonElement>('[data-polya-tab]').forEach((button) => {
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
    const buttons = [...tabList.querySelectorAll<HTMLButtonElement>('[data-polya-tab]')];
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
}
