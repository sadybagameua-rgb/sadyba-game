import type { WorldStateV41 } from '../../../core/types';

let modulePromise: Promise<typeof import('./renderFarmCalendar')> | null = null;
export function mountFarmCalendar(root: HTMLElement, state: WorldStateV41, openField: (fieldId: string) => void): void {
  const host = root.querySelector<HTMLElement>('[data-farm-calendar]');
  if (!host) return;
  modulePromise ??= import('./renderFarmCalendar');
  void modulePromise.then(({ renderFarmCalendar }) => {
    if (!host.isConnected) return;
    host.innerHTML = renderFarmCalendar(state);
    host.setAttribute('aria-busy', 'false');
    host.addEventListener('click', (event) => {
      if (!(event.target instanceof HTMLElement)) return;
      const link = event.target.closest<HTMLElement>('[data-calendar-field]');
      if (!link?.dataset.calendarField) return;
      event.preventDefault();
      openField(link.dataset.calendarField);
    });
  }).catch((error: unknown) => {
    modulePromise = null;
    console.error('Не вдалося завантажити календар:', error);
    if (host.isConnected) {
      host.textContent = 'Не вдалося завантажити календар. Оновіть сторінку.';
      host.setAttribute('aria-busy', 'false');
    }
  });
}
