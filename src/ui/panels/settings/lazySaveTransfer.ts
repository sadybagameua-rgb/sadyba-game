import type { WorldStateV41 } from '../../../core/types';

export interface SaveTransferContext {
  root: HTMLElement; getState: () => WorldStateV41; getBackup: () => string | null;
  replace: (state: WorldStateV41) => Promise<boolean>; rerender: () => void;
  reportError: (text: string) => void;
}
let promise: Promise<typeof import('./renderSaveTransfer')> | null = null;

export function mountSaveTransfer(context: SaveTransferContext): void {
  const target = context.root.querySelector('[data-save-transfer], [data-save-export]');
  if (!target) return;
  promise ??= import('./renderSaveTransfer');
  void promise.then((module) => { if (target.isConnected) module.mountSaveTransfer(context); }).catch((error: unknown) => {
    promise = null;
    console.error('Не вдалося завантажити перенесення збереження:', error);
    const slot = context.root.querySelector<HTMLElement>('[data-save-transfer]');
    if (slot) { slot.setAttribute('role', 'alert'); slot.textContent = 'Не вдалося завантажити збереження у файл. Оновіть сторінку й спробуйте знову.'; }
    else if (target.isConnected) context.reportError('Не вдалося завантажити збереження у файл. Оновіть сторінку й спробуйте знову.');
  });
}
