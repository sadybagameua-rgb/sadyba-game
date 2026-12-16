import type { Command, CommandV41, LogisticsRef, WorldState, WorldStateV41 } from '../../core/types';
import type { FieldInstance } from '../../data/fields/schema';

export interface SectionPanelContext {
  root: HTMLElement;
  getState: () => WorldState;
  getStateV41?: () => WorldStateV41;
  getFieldCatalog?: () => readonly FieldInstance[] | undefined;
  getFieldCatalogError?: () => string | null;
  openField?: (fieldId: string) => void;
  selectField?: (fieldId: string) => void;
  issue: (command: Command | CommandV41) => boolean;
  /** Куди трактор поїде після наступної власної роботи (DEC-118): null — лишитися на краю поля. */
  setWorkReturn?: (value: LogisticsRef | null) => void;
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
