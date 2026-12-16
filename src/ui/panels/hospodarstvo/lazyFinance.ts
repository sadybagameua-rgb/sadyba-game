import type { WorldStateV41 } from '../../../core/types';

let modulePromise: Promise<typeof import('./renderFinance')> | null = null;
export function mountFinancePanel(root: HTMLElement, state: WorldStateV41): void {
  const host = root.querySelector<HTMLElement>('[data-finance-panel]');
  if (!host) return;
  modulePromise ??= import('./renderFinance');
  void modulePromise.then(({ renderFinance }) => {
    if (!host.isConnected) return;
    host.innerHTML = renderFinance(state);
    host.setAttribute('aria-busy', 'false');
  }).catch((error: unknown) => {
    modulePromise = null;
    console.error('Не вдалося завантажити гроші:', error);
    if (host.isConnected) {
      host.textContent = 'Не вдалося завантажити гроші. Оновіть сторінку.';
      host.setAttribute('aria-busy', 'false');
    }
  });
}
