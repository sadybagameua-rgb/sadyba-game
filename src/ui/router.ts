import { parseMapRoute } from './mapRoute';

export const APP_SECTIONS = [
  { id: 'zemlia', label: 'Земля' },
  { id: 'polya', label: 'Поля' },
  { id: 'tvaryny', label: 'Тварини' },
  { id: 'roslyny', label: 'Рослини' },
  { id: 'tekhnika', label: 'Техніка' },
  { id: 'pratsivnyky', label: 'Люди' },
  { id: 'komora', label: 'Комора' },
  { id: 'bazar', label: 'Базар' },
  { id: 'budivli', label: 'Будівлі' },
  { id: 'rada', label: 'Рада' },
  { id: 'meriia', label: 'Мерія' },
  { id: 'dovidka', label: 'Довідка' },
  { id: 'mapa', label: 'Мапа' },
] as const;

export type SectionId = (typeof APP_SECTIONS)[number]['id'];
export type HospodarstvoTab = 'oglyad' | 'sklad' | 'tvaryny' | 'pererobka' | 'rozvytok' | 'groshi' | 'spravy' | 'kalendar';

export const HOSPODARSTVO_TABS: readonly { id: HospodarstvoTab; label: string; hash: string }[] = [
  { id: 'oglyad', label: 'Огляд', hash: '#/mapa/hospodarstvo' },
  { id: 'spravy', label: 'Справи', hash: '#/mapa/hospodarstvo/spravy' },
  { id: 'groshi', label: 'Гроші', hash: '#/mapa/hospodarstvo/groshi' },
  { id: 'kalendar', label: 'Календар', hash: '#/mapa/hospodarstvo/kalendar' },
  { id: 'sklad', label: 'Склад', hash: '#/mapa/hospodarstvo/sklad' },
  { id: 'tvaryny', label: 'Тварини', hash: '#/mapa/hospodarstvo/tvaryny' },
  { id: 'pererobka', label: 'Переробка', hash: '#/mapa/hospodarstvo/pererobka' },
  { id: 'rozvytok', label: 'Розвиток', hash: '#/mapa/hospodarstvo/rozvytok' },
];

export function getHospodarstvoTab(hash: string): HospodarstvoTab {
  return HOSPODARSTVO_TABS.find((tab) => tab.hash === hash)?.id ?? 'oglyad';
}

const LEGACY_ROUTES: Record<string, string> = {
  '#/tvaryny': '#/mapa/hospodarstvo/tvaryny',
  '#/komora': '#/mapa/hospodarstvo/sklad',
  '#/budivli': '#/mapa/hospodarstvo/rozvytok',
  '#/roslyny': '#/polya',
  '#/dovidka': '#/mapa',
  '#/rada': '#/mapa',
  '#/meriia': '#/mapa',
};

export function resolveLegacyRoute(hash: string): string | null {
  if (hash === '#/dvir' || hash.startsWith('#/dvir/')) {
    const target = hash.replace(/^#\/dvir/, '#/mapa/hospodarstvo');
    return HOSPODARSTVO_TABS.find((tab) => tab.hash === target)?.hash ?? HOSPODARSTVO_TABS[0]!.hash;
  }
  return LEGACY_ROUTES[hash] ?? null;
}

export function getSectionFromHash(hash: string): SectionId {
  const sectionId = hash.split('?')[0]!.replace(/^#\/?/, '').split('/')[0];
  return APP_SECTIONS.find((section) => section.id === sectionId)?.id ?? 'mapa';
}

export function normalizeInitialRoute(): void {
  const legacyRoute = resolveLegacyRoute(window.location.hash);
  if (legacyRoute) {
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${legacyRoute}`);
    return;
  }
  const path = window.location.hash.split('?')[0]!;
  if (path.startsWith('#/mapa/oblast') && parseMapRoute(path).level === 'COUNTRY') {
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}#/mapa`);
    return;
  }
  if (!APP_SECTIONS.some((section) => `#/${section.id}` === path
    || path.startsWith(`#/${section.id}/`))) {
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}#/mapa`);
  }
}

export function navigateToSection(sectionId: SectionId): void {
  const targetHash = `#/${sectionId}`;
  if (window.location.hash !== targetHash) window.location.hash = targetHash;
}
