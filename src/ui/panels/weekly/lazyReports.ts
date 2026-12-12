import type { WorldStateV41 } from '../../../core/types';

interface ReportContext {
  root: HTMLElement; getState: () => WorldStateV41; kind: 'weekly' | 'return' | null;
  onClose: () => void; onShown: () => void;
  focusKey: string | null;
  onRetry: () => void;
}
let modulePromise: Promise<[typeof import('./renderWeeklySummary'), typeof import('./renderReturnReport')]> | null = null;
let focusedKind: string | null = null;
let explanationOpen = false;

export function mountReports(context: ReportContext): void {
  if (!context.kind) { focusedKind = null; explanationOpen = false; return; }
  const slot = document.createElement('div');
  slot.className = 'weekly-report-overlay';
  slot.setAttribute('aria-busy', 'true');
  slot.textContent = 'Завантаження підсумку…';
  context.root.append(slot);
  modulePromise ??= Promise.all([import('./renderWeeklySummary'), import('./renderReturnReport')]);
  void modulePromise.then(([weekly, returned]) => {
    if (!slot.isConnected) return;
    slot.innerHTML = `<button type="button" class="ui-button ui-button--secondary sheet-scrim" data-close-report aria-label="Закрити підсумок"></button>`
      + (context.kind === 'return' ? returned.renderReturnReport(context.getState()) : weekly.renderWeeklySummary(context.getState()));
    slot.setAttribute('aria-busy', 'false');
    slot.querySelector('[data-sheet-toggle]')?.remove();
    const details = slot.querySelector<HTMLDetailsElement>('details');
    if (details) {
      details.open = explanationOpen;
      details.addEventListener('toggle', () => { explanationOpen = details.open; });
    }
    slot.addEventListener('click', (event) => {
      if (!(event.target instanceof HTMLElement)) return;
      if (event.target.closest('[data-close-report], [data-action="close-period-report"]')) context.onClose();
      const link = event.target.closest<HTMLAnchorElement>('a[href]');
      if (link) {
        event.preventDefault();
        const hash = link.getAttribute('href')!;
        context.onClose();
        window.location.hash = hash;
      }
    });
    slot.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        event.preventDefault(); event.stopPropagation(); context.onClose(); return;
      }
      if (event.key !== 'Tab') return;
      const controls = [...slot.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],summary,input,select,[tabindex="0"]')];
      const first = controls[0];
      const last = controls.at(-1);
      if (!first || !last) return;
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    });
    const controls = [...slot.querySelectorAll<HTMLElement>('button,a[href],summary')];
    controls.forEach((element, index) => { element.dataset.focusKey = `report-${context.kind}-${index}`; });
    const restore = controls.find((element) => element.dataset.focusKey === context.focusKey);
    if (restore) restore.focus();
    else if (focusedKind !== context.kind) {
      focusedKind = context.kind;
      slot.querySelector<HTMLElement>('[data-action="close-period-report"]')?.focus();
    }
    context.onShown();
  }).catch((error: unknown) => {
    modulePromise = null;
    console.error('Не вдалося завантажити підсумок:', error);
    if (slot.isConnected) {
      slot.setAttribute('aria-busy', 'false');
      slot.textContent = 'Не вдалося завантажити підсумок. Оновіть сторінку; звіт повернення збережено.';
      slot.setAttribute('role', 'alert');
      const retry = document.createElement('button');
      retry.type = 'button'; retry.className = 'ui-button ui-button--secondary'; retry.textContent = 'Спробувати знову';
      retry.addEventListener('click', context.onRetry);
      slot.append(retry); retry.focus();
    }
  });
}
