import type { WorldState } from './types';

const LEGACY_PRICES = {
  'SKU-55': 56,
  'C-03': 7100,
  'SKU-60': 11800,
  'SKU-59': 45,
  'SKU-64': 4200,
  'SEED-C-03': 13800,
} as const;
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

export function legacySeedPrice(
  state: Pick<WorldState, 'gameMinute' | 'legacyPriceTransition'>,
  cropId: 'C-03' | 'C-08',
  currentPrice: number,
): number {
  return cropId === 'C-03' ? legacyTransitionPrice(state, 'SEED-C-03', currentPrice) : currentPrice;
}

export function legacyWaterPrice(
  state: Pick<WorldState, 'gameMinute' | 'legacyPriceTransition'>,
  currentPrice: number,
): number {
  return legacyTransitionPrice(state, 'SKU-59', currentPrice);
}
