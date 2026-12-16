import type { WorldStateV40 } from '../../../core/types';
import { selectYardPin } from '../../selectors/yardPin';

export function updateFarmAttention(panel: HTMLElement, state: WorldStateV40): void {
  const button = panel.querySelector<HTMLButtonElement>('[data-map-control="yard"]');
  if (!button) throw new Error('MAP_FARM_BUTTON_MISSING');
  const yard = selectYardPin(state);
  const text = yard.attention ? `Господарство · ${yard.attention}` : 'Господарство';
  const label = [yard.label, ...yard.hints].join('. ');
  if (button.textContent !== text) button.textContent = text;
  button.setAttribute('aria-label', label);
}
