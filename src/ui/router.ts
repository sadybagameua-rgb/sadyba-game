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

export function getSectionFromHash(hash: string): SectionId {
  const sectionId = hash.replace(/^#\/?/, '').split('/')[0];
  return APP_SECTIONS.find((section) => section.id === sectionId)?.id ?? 'dvir';
}

export function normalizeInitialRoute(): void {
  if (!APP_SECTIONS.some((section) => `#/${section.id}` === window.location.hash
    || window.location.hash.startsWith(`#/${section.id}/`))) {
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}#/dvir`);
  }
}

export function navigateToSection(sectionId: SectionId): void {
  const targetHash = `#/${sectionId}`;
  if (window.location.hash !== targetHash) window.location.hash = targetHash;
}
