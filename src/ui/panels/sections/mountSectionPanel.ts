import type { SectionPanelContext } from '../lazySections';

export function mountSectionPanel(host: HTMLElement, context: SectionPanelContext): void {
  const section = host.dataset.section;
  host.setAttribute('aria-busy', 'false');
  host.textContent = section === 'tekhnika' ? 'Техніка' : 'Працівники';
}
