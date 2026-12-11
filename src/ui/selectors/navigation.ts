import type { WorldState } from '../../core/types';
import { getSectionFromHash } from '../router';
import type { IconName } from '../icons';

export type NavItemId = 'dvir' | 'mapa' | 'polya' | 'tekhnika' | 'pratsivnyky' | 'bazar' | 'journal' | 'settings';

export interface NavItemView {
  id: NavItemId;
  label: string;
  shortLabel: string;
  icon: IconName;
  kind: 'route' | 'action';
  active: boolean;
  attention: number;
}

export interface NavigationView {
  primary: NavItemView[];
  more: NavItemView[];
  moreAttention: number;
  moreActive: boolean;
}

export const PRIMARY_NAV = ['mapa', 'dvir', 'polya', 'tekhnika', 'pratsivnyky'] as const;
export const MORE_NAV = ['bazar', 'journal', 'settings'] as const;

const itemDetails: Record<NavItemId, Pick<NavItemView, 'label' | 'shortLabel' | 'icon' | 'kind'>> = {
  dvir: { label: 'Садиба', shortLabel: 'Садиба', icon: 'house', kind: 'route' },
  mapa: { label: 'Мапа', shortLabel: 'Мапа', icon: 'map', kind: 'route' },
  polya: { label: 'Поля', shortLabel: 'Поля', icon: 'sprout', kind: 'route' },
  tekhnika: { label: 'Техніка', shortLabel: 'Техніка', icon: 'tractor', kind: 'route' },
  pratsivnyky: { label: 'Працівники', shortLabel: 'Люди', icon: 'users', kind: 'route' },
  bazar: { label: 'Базар', shortLabel: 'Базар', icon: 'store', kind: 'route' },
  journal: { label: 'Журнал', shortLabel: 'Журнал', icon: 'news', kind: 'action' },
  settings: { label: 'Налаштування', shortLabel: 'Налаштування', icon: 'settings', kind: 'action' },
};

export function selectNavAttention(state: WorldState): number {
  return state.workers.filter((worker) => worker.raise !== null || worker.notice !== null).length;
}

export function selectNavigation(
  state: WorldState,
  hash: string,
  ui: { unreadJournal: number },
): NavigationView {
  const activeSection = getSectionFromHash(hash);
  const attentionById: Record<NavItemId, number> = {
    dvir: 0,
    mapa: 0,
    polya: 0,
    tekhnika: 0,
    pratsivnyky: selectNavAttention(state),
    bazar: 0,
    journal: ui.unreadJournal,
    settings: 0,
  };
  const createItem = (id: NavItemId): NavItemView => ({
    id,
    ...itemDetails[id],
    active: itemDetails[id].kind === 'route' && activeSection === id,
    attention: attentionById[id],
  });
  const primary = PRIMARY_NAV.map(createItem);
  const more = MORE_NAV.map(createItem);
  return {
    primary,
    more,
    moreAttention: more.reduce((sum, item) => sum + item.attention, 0),
    moreActive: more.some((item) => item.kind === 'route' && item.active),
  };
}
