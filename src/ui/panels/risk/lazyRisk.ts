import type { CommandV41, WorldStateV41 } from '../../../core/types';

interface RiskContext {
  root: HTMLElement; getState: () => WorldStateV41; issue: (command: CommandV41) => boolean;
  rerender: () => void; visible: boolean;
}
let modulePromise: Promise<typeof import('./renderRiskCard')> | null = null;
let collapsedId: string | null = null;

export function mountRiskPanel(context: RiskContext): void {
  if (!context.visible) return;
  const wanted = new URLSearchParams(window.location.hash.split('?')[1]).get('risk');
  const pending = context.getState().riskEvents.filter((risk) => risk.resolvedOptionId === null)
    .sort((a, b) => (a.deadlineMinute ?? Infinity) - (b.deadlineMinute ?? Infinity) || a.eventId.localeCompare(b.eventId));
  const risk = pending.find((risk) => risk.eventId === wanted) ?? pending[0];
  if (!risk) return;
  const slot = document.createElement('div');
  slot.className = 'risk-slot';
  slot.setAttribute('aria-busy', 'true');
  slot.textContent = 'Завантаження рішення…';
  context.root.append(slot);
  const step = context.root.querySelector<HTMLElement>('[data-map-next-step]');
  if (step) slot.style.bottom = `${Math.ceil(window.innerHeight - step.getBoundingClientRect().top + 8)}px`;
  modulePromise ??= import('./renderRiskCard');
  void modulePromise.then(({ renderRiskCard }) => {
    if (!slot.isConnected) return;
    slot.setAttribute('aria-busy', 'false');
    slot.innerHTML = collapsedId === risk.eventId && !wanted
      ? '<button type="button" class="ui-button ui-button--secondary" data-risk-open>Розглянути рішення</button>'
      : renderRiskCard(context.getState(), risk);
    const collapse = () => {
      collapsedId = risk.eventId;
      if (wanted) history.replaceState(null, '', '#/mapa');
      context.rerender();
      queueMicrotask(() => context.root.querySelector<HTMLElement>('[data-risk-open]')?.focus());
    };
    slot.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      collapse();
    });
    slot.addEventListener('click', (event) => {
      if (!(event.target instanceof HTMLElement)) return;
      if (event.target.closest('[data-risk-collapse]')) { collapse(); return; }
      if (event.target.closest('[data-risk-open]')) {
        collapsedId = null;
        context.rerender();
        return;
      }
      const seen = event.target.closest<HTMLElement>('[data-risk-tip-seen]')?.dataset.riskTipSeen;
      if (seen) {
        const state = context.getState();
        context.issue({ commandKey: `risk-tip:${seen}:${state.processedCommandKeys.length}`, commandType: 'ADVISER_TIP_SEEN',
          payload: { tipId: seen }, issuedAtGameMinute: state.gameMinute });
        return;
      }
      const button = event.target.closest<HTMLButtonElement>('[data-risk-option]');
      if (!button || button.disabled || !button.dataset.riskOption) return;
      const state = context.getState();
      context.issue({ commandKey: `risk-choice:${risk.eventId}:${button.dataset.riskOption}:${state.processedCommandKeys.length}`,
        commandType: 'RESOLVE_RISK', payload: { eventId: risk.eventId, optionId: button.dataset.riskOption },
        issuedAtGameMinute: state.gameMinute });
    });
    if (wanted) slot.querySelector<HTMLElement>('button:not(:disabled)')?.focus();
  }).catch((error: unknown) => {
    modulePromise = null;
    console.error('Не вдалося завантажити рішення:', error);
    if (slot.isConnected) {
      slot.setAttribute('aria-busy', 'false');
      slot.textContent = 'Не вдалося завантажити рішення. Оновіть сторінку; подія залишається в черзі.';
    }
  });
}
