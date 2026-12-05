import type { SectionStatus, SectionStubView } from '../selectors/navigation';
import { renderBadge } from './Badge';

export function renderSectionStub(view: SectionStubView, status: SectionStatus): string {
  return `<main class="section-placeholder" data-section-stub="${view.id}"><p class="eyebrow">${view.eyebrow}</p><h1>${view.title}</h1>${renderBadge(status === 'soon' ? 'Скоро' : 'Перехідний розділ', 'section-status-badge')}<p>${view.hint}</p><p class="section-stub-roadmap">${view.roadmap}</p></main>`;
}
