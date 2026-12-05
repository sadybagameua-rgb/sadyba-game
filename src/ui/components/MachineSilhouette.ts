import type { MachineKind } from '../../core/fleet';

export function renderMachineSilhouette(kind: MachineKind): string {
  const paths: Record<MachineKind, string> = {
    tractor: 'M8 36h48V22H40V12H26v10H8z M18 36a7 7 0 1 0 14 0 M46 36a5 5 0 1 0 10 0',
    harvester: 'M10 34h38V14H25v8H10z M48 28h12v8H48 M15 36a6 6 0 1 0 12 0 M38 36a6 6 0 1 0 12 0',
    implement: 'M8 20h48v5H8z M14 25l-4 12 M26 25l-4 12 M38 25l-4 12 M50 25l-4 12',
    truck: 'M5 19h35v17H5z M40 24h11l8 7v5H40z M12 36a5 5 0 1 0 10 0 M45 36a5 5 0 1 0 10 0',
    loader: 'M9 35h42V24H30V14H19v10H9z M28 20l22-8 5 4-23 10 M15 36a5 5 0 1 0 10 0 M42 36a5 5 0 1 0 10 0',
    other: 'M7 39h50 M14 38V19h30v19 M20 19v-7h18v7 M44 27h10v11',
  };
  return `<svg viewBox="0 0 64 48" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2"><path d="${paths[kind]}"/></svg>`;
}
