export const APP_SECTIONS = [
  { id: 'dvir', label: 'Двір' },
  { id: 'polya', label: 'Поля' },
  { id: 'tvaryny', label: 'Тварини' },
  { id: 'roslyny', label: 'Рослини' },
  { id: 'tekhnika', label: 'Техніка' },
  { id: 'pratsivnyky', label: 'Працівники' },
  { id: 'komora', label: 'Комора' },
  { id: 'bazar', label: 'Базар' },
  { id: 'budivli', label: 'Будівлі' },
  { id: 'rada', label: 'Рада' },
  { id: 'meriia', label: 'Мерія' },
  { id: 'dovidka', label: 'Довідка' },
  { id: 'mapa', label: 'Мапа' },
] as const;

export type SectionId = (typeof APP_SECTIONS)[number]['id'];
export type SadybaTab = 'oglyad' | 'sklad' | 'tvaryny' | 'pererobka' | 'rozvytok';

export const SADYBA_TABS: readonly { id: SadybaTab; label: string; hash: string }[] = [
  { id: 'oglyad', label: 'Огляд', hash: '#/dvir' },
  { id: 'sklad', label: 'Склад', hash: '#/dvir/sklad' },
  { id: 'tvaryny', label: 'Тварини', hash: '#/dvir/tvaryny' },
  { id: 'pererobka', label: 'Переробка', hash: '#/dvir/pererobka' },
  { id: 'rozvytok', label: 'Розвиток', hash: '#/dvir/rozvytok' },
];

export function getSadybaTab(hash: string): SadybaTab {
  return SADYBA_TABS.find((tab) => tab.hash === hash)?.id ?? 'oglyad';
}

const LEGACY_ROUTES: Record<string, string> = {
  '#/tvaryny': '#/dvir/tvaryny',
  '#/komora': '#/dvir/sklad',
  '#/budivli': '#/dvir/rozvytok',
  '#/roslyny': '#/polya',
  '#/dovidka': '#/dvir',
  '#/rada': '#/dvir',
  '#/meriia': '#/dvir',
};

export function resolveLegacyRoute(hash: string): string | null {
  return LEGACY_ROUTES[hash] ?? null;
}

export function getSectionFromHash(hash: string): SectionId {
  const sectionId = hash.replace(/^#\/?/, '').split('/')[0];
  return APP_SECTIONS.find((section) => section.id === sectionId)?.id ?? 'mapa';
}

export function normalizeInitialRoute(): void {
  const legacyRoute = resolveLegacyRoute(window.location.hash);
  if (legacyRoute) {
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${legacyRoute}`);
    return;
  }
  if (!APP_SECTIONS.some((section) => `#/${section.id}` === window.location.hash
    || window.location.hash.startsWith(`#/${section.id}/`))) {
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}#/mapa`);
  }
}

export function navigateToSection(sectionId: SectionId): void {
  const targetHash = `#/${sectionId}`;
  if (window.location.hash !== targetHash) window.location.hash = targetHash;
}
