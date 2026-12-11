import type { WorldState } from './types';

const LEGACY_PRICES = { 'SKU-55': 56, 'C-03': 7100, 'SKU-60': 11800 } as const;
// ASSUMPTION: перехід триває 30 ігрових днів, оскільки історичної кривої цін сейву немає.
const TRANSITION_MINUTES = 30 * 24 * 60;

export function legacyTransitionPrice(
  state: Pick<WorldState, 'gameMinute' | 'legacyPriceTransition'>,
  id: keyof typeof LEGACY_PRICES,
  currentPrice: number,
): number {
  if (!state.legacyPriceTransition) return currentPrice;
  const elapsed = Math.max(0, state.gameMinute - state.legacyPriceTransition.startGameMinute);
  const progress = Math.min(1, elapsed / TRANSITION_MINUTES);
  return Number((LEGACY_PRICES[id] * (1 - progress) + currentPrice * progress).toFixed(2));
}
