import type { MachineId } from '../../core/types';

const names: Partial<Record<MachineId, string>> = {
  'M-01': 'zhnyvar-sadyba-50',
  'M-02': 'zhnyvar-nyva-105',
  'M-03': 'zhnyvar-pole-190',
  'M-04': 'zhnyvar-obrii-340',
  'M-05': 'zhnyvar-tytan-520',
  'M-19': 'zhnyvar-dysky-1-8',
};

export function selectMachineArt(id: MachineId, size: '512' | '1024' | 'showroom-1280'): string | null {
  const name = names[id];
  return name ? `${import.meta.env.BASE_URL}art/machinery/${name}-${size}.webp` : null;
}
