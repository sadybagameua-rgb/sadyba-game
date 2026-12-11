import { APP_SECTIONS, getSectionFromHash, type SectionId } from '../router';
import type { WorldState } from '../../core/types';

export type SectionStatus = 'ready' | 'soon' | 'transitional';
export const NAV_ORDER = ['mapa', 'polya', 'tekhnika', 'pratsivnyky', 'tvaryny', 'roslyny', 'komora', 'bazar', 'budivli', 'dovidka'] as const satisfies readonly SectionId[];
export const SECTION_STATUS: Record<SectionId, SectionStatus> = {
  mapa: 'ready', polya: 'ready', tekhnika: 'ready', pratsivnyky: 'ready',
  tvaryny: 'soon', roslyny: 'soon', komora: 'soon', bazar: 'ready', budivli: 'soon', dovidka: 'soon',
  dvir: 'transitional', rada: 'transitional', meriia: 'transitional',
};

export interface NavItemView { id: SectionId; label: string; status: SectionStatus; active: boolean; hint: string | null }
export interface SectionStubView { id: SectionId; eyebrow: string; title: string; hint: string; roadmap: string }

const labels = Object.fromEntries(APP_SECTIONS.map(({ id, label }) => [id, label])) as Record<SectionId, string>;
export function selectNavAttention(state: WorldState): Partial<Record<SectionId, number>> {
  const count = state.workers.filter((worker) => worker.raise !== null || worker.notice !== null).length;
  return count ? { pratsivnyky: count } : {};
}

export function selectNavigation(hash: string): NavItemView[] {
  const active = getSectionFromHash(hash);
  return NAV_ORDER.map((id) => ({
    id, label: labels[id], status: SECTION_STATUS[id], active: id === active,
    hint: SECTION_STATUS[id] === 'soon' ? "Розділ з'явиться пізніше" : null,
  }));
}

export function selectSectionStub(id: SectionId): SectionStubView | null {
  const status = SECTION_STATUS[id];
  if (status === 'ready') return null;
  const roadmap: Partial<Record<SectionId, string>> = { tvaryny: 'Епік (e)', roslyny: 'Епік (f)', budivli: 'Епік (g)' };
  return {
    id, eyebrow: 'РОЗДІЛ', title: labels[id],
    hint: status === 'soon' ? "Розділ з'явиться пізніше." : 'Цей маршрут залишається доступним для переходу.',
    roadmap: status === 'transitional' ? 'Перехідний розділ' : roadmap[id] ?? 'Пізніше',
  };
}
