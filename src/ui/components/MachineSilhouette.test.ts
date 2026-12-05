import { expect, it } from 'vitest';
import type { MachineKind } from '../../core/fleet';
import { renderMachineSilhouette } from './MachineSilhouette';

it('має окремий силует без hex для кожного виду', () => {
  const kinds: MachineKind[] = ['tractor', 'harvester', 'implement', 'truck', 'loader', 'other'];
  const images = kinds.map(renderMachineSilhouette);
  expect(new Set(images).size).toBe(6);
  for (const image of images) expect(image).not.toContain('#');
});
