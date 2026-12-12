import type { CommandV41, WorldStateV41 } from '../../../core/types';

interface RiskContext {
  root: HTMLElement; getState: () => WorldStateV41; issue: (command: CommandV41) => boolean;
  rerender: () => void; visible: boolean;
  focusKey: string | null;
}
let modulePromise: Promise<typeof import('./renderRiskCard')> | null = null;
let collapsedId: string | null = null;
let focusedId: string | null = null;
let focusRequested = false;
const explanations = new Map<string, boolean>();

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
  if (step) {
    const top = step.getBoundingClientRect().top;
    slot.style.bottom = `${Math.ceil(window.innerHeight - top + 8)}px`;
    const hud = context.root.querySelector<HTMLElement>('.app-hud')?.getBoundingClientRect().bottom ?? 0;
    slot.style.setProperty('--risk-available-height', `${Math.max(44, Math.floor(top - hud - 16))}px`);
  }
  modulePromise ??= import('./renderRiskCard');
  void modulePromise.then(({ renderRiskCard }) => {
    if (!slot.isConnected) return;
    slot.setAttribute('aria-busy', 'false');
    slot.innerHTML = collapsedId === risk.eventId && !wanted
      ? '<button type="button" class="ui-button ui-button--secondary" data-risk-open>Розглянути рішення</button>'
      : renderRiskCard(context.getState(), risk);
    const collapse = () => {
      collapsedId = risk.eventId;
      focusRequested = true;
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
        focusRequested = true;
        context.rerender();
        return;
      }
      const seen = event.target.closest<HTMLElement>('[data-risk-tip-seen]')?.dataset.riskTipSeen;
      if (seen) {
        const state = context.getState();
        focusRequested = true;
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
    const details = slot.querySelector<HTMLDetailsElement>('details');
    if (details) {
      details.open = explanations.get(risk.eventId) ?? false;
      details.addEventListener('toggle', () => { explanations.set(risk.eventId, details.open); });
    }
    const controls = [...slot.querySelectorAll<HTMLElement>('button,summary')];
    controls.forEach((element, index) => { element.dataset.focusKey = `risk:${risk.eventId}:${index}`; });
    const restore = controls.find((element) => element.dataset.focusKey === context.focusKey);
    if (restore) restore.focus();
    else if (focusRequested || focusedId !== risk.eventId) {
      slot.querySelector<HTMLElement>('button:not(:disabled)')?.focus();
      focusedId = risk.eventId; focusRequested = false;
    }
  }).catch((error: unknown) => {
    modulePromise = null;
    console.error('Не вдалося завантажити рішення:', error);
    if (slot.isConnected) {
      slot.setAttribute('aria-busy', 'false');
      slot.textContent = 'Не вдалося завантажити рішення. Оновіть сторінку; подія залишається в черзі.';
    }
  });
}
