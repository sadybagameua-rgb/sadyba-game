import type { WorldState } from '../../core/types';
import { getSectionFromHash } from '../router';
import type { IconName } from '../icons';
import type { IconSlotId } from '../iconManifest';

export type NavItemId = 'mapa' | 'zemlia' | 'polya' | 'tekhnika' | 'pratsivnyky' | 'tvaryny' | 'vyrobnytstvo'
  | 'sklady' | 'lohistyka' | 'bazar' | 'finansy' | 'upravlinnia' | 'journal' | 'settings';

export interface NavItemView {
  id: NavItemId;
  label: string;
  shortLabel: string;
  icon: IconName;
  kind: 'route' | 'action';
  active: boolean;
  attention: number;
  href?: string;
  iconSlot?: IconSlotId;
}

export interface NavigationView {
  primary: NavItemView[];
  more: NavItemView[];
  moreAttention: number;
  moreActive: boolean;
  dock: NavItemView[];
  sections: NavItemView[];
}

export const PRIMARY_NAV = ['mapa', 'polya', 'tekhnika', 'pratsivnyky'] as const;
export const MORE_NAV = ['bazar', 'journal', 'settings'] as const;

type LegacyNavId = typeof PRIMARY_NAV[number] | typeof MORE_NAV[number];
const itemDetails: Record<LegacyNavId, Pick<NavItemView, 'label' | 'shortLabel' | 'icon' | 'kind'>> = {
  mapa: { label: 'Мапа', shortLabel: 'Мапа', icon: 'map', kind: 'route' },
  polya: { label: 'Поля', shortLabel: 'Поля', icon: 'sprout', kind: 'route' },
  tekhnika: { label: 'Техніка', shortLabel: 'Техніка', icon: 'tractor', kind: 'route' },
  pratsivnyky: { label: 'Працівники', shortLabel: 'Люди', icon: 'users', kind: 'route' },
  bazar: { label: 'Базар', shortLabel: 'Базар', icon: 'store', kind: 'route' },
  journal: { label: 'Журнал', shortLabel: 'Журнал', icon: 'news', kind: 'action' },
  settings: { label: 'Налаштування', shortLabel: 'Опції', icon: 'settings', kind: 'action' },
};

export function selectNavAttention(state: WorldState): number {
  return state.workers.filter((worker) => worker.raise !== null || worker.notice !== null).length;
}

export function selectNavigation(
  state: WorldState,
  hash: string,
  ui: { unreadJournal: number; layout?: 'phone' | 'desktop' },
): NavigationView {
  const activeSection = getSectionFromHash(hash);
  const attentionById: Record<LegacyNavId, number> = {
    mapa: 0,
    polya: 0,
    tekhnika: 0,
    pratsivnyky: selectNavAttention(state),
    bazar: 0,
    journal: ui.unreadJournal,
    settings: 0,
  };
  const createItem = (id: LegacyNavId): NavItemView => ({
    id,
    ...itemDetails[id],
    active: itemDetails[id].kind === 'route' && activeSection === id,
    attention: attentionById[id],
  });
  const primary = PRIMARY_NAV.map(createItem);
  const more = MORE_NAV.map(createItem);
  const pathname = hash.split('?')[0]!;
  const definitions: { id: Exclude<NavItemId, 'journal' | 'settings'>; label: string; iconSlot: IconSlotId; href?: string }[] = [
    { id: 'mapa', label: 'Огляд', iconSlot: 'ohliad' },
    { id: 'zemlia', label: 'Земля', iconSlot: 'zemlia' },
    { id: 'polya', label: 'Поля', iconSlot: 'polya' },
    { id: 'tekhnika', label: 'Техніка', iconSlot: 'tekhnika' },
    { id: 'pratsivnyky', label: 'Працівники', iconSlot: 'pratsivnyky' },
    { id: 'tvaryny', label: 'Тварини', iconSlot: 'tvaryny', href: '#/mapa/hospodarstvo/tvaryny' },
    { id: 'vyrobnytstvo', label: 'Виробництво', iconSlot: 'vyrobnytstvo', href: '#/mapa/hospodarstvo/pererobka' },
    { id: 'sklady', label: 'Склади', iconSlot: 'sklady', href: '#/mapa/hospodarstvo/sklad' },
    { id: 'lohistyka', label: 'Логістика', iconSlot: 'lohistyka', href: '#/mapa/hospodarstvo/rozvytok' },
    { id: 'bazar', label: 'Торгівля', iconSlot: 'torhivlia' },
    { id: 'finansy', label: 'Фінанси', iconSlot: 'finansy', href: '#/mapa/hospodarstvo/groshi' },
    { id: 'upravlinnia', label: 'Управління', iconSlot: 'upravlinnia', href: '#/mapa/hospodarstvo/spravy' },
  ];
  const sections: NavItemView[] = definitions.map((item) => ({
    ...item, shortLabel: item.label, icon: 'map', kind: 'route',
    active: item.href ? pathname === item.href
      : item.id === 'mapa' ? pathname === '#/mapa' || pathname.startsWith('#/mapa/oblast/')
        : activeSection === item.id,
    attention: item.id === 'pratsivnyky' ? selectNavAttention(state) : 0,
  }));
  const dockIds: NavItemId[] = ui.layout === 'desktop'
    ? ['mapa', 'zemlia', 'polya', 'tekhnika', 'pratsivnyky', 'tvaryny', 'sklady', 'bazar', 'finansy']
    : ['mapa', 'polya', 'tekhnika', 'pratsivnyky', 'sklady', 'bazar'];
  const dock = dockIds.map((id) => sections.find((item) => item.id === id)!);
  return {
    primary,
    more,
    moreAttention: more.reduce((sum, item) => sum + item.attention, 0),
    moreActive: more.some((item) => item.kind === 'route' && item.active),
    dock,
    sections,
  };
}
