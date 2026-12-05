import type { Command, WorldState } from '../../core/types';

export interface SectionPanelContext {
  root: HTMLElement;
  getState: () => WorldState;
  issue: (command: Command) => boolean;
  notice: string;
  rerender: () => void;
}

type SectionModule = typeof import('./sections/mountSectionPanel');
let loadedModule: SectionModule | null = null;
let loading: Promise<void> | null = null;

export function mountSectionPanels(context: SectionPanelContext): void {
  const host = context.root.querySelector<HTMLElement>('#section-panel');
  if (!host) {
    loadedModule?.releaseSectionPanels();
    return;
  }
  if (loadedModule) {
    loadedModule.mountSectionPanel(host, context);
    return;
  }
  if (loading) return;
  loading = import('./sections/mountSectionPanel').then((module) => {
    loadedModule = module;
    context.rerender();
  }).catch((error: unknown) => {
    console.error('Не вдалося завантажити розділ:', error);
    host.textContent = 'Не вдалося завантажити розділ. Оновіть сторінку.';
  }).finally(() => { loading = null; });
}
