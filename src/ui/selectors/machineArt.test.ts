import { expect, it } from 'vitest';
import { selectMachineArt } from './machineArt';
import { selectStaffPortrait } from './staffPortrait';

it('повертає лише погоджений арт техніки та вбудований портрет тракториста', () => {
  const expected = [
    ['M-01', 'zhnyvar-sadyba-50'], ['M-02', 'zhnyvar-nyva-105'], ['M-03', 'zhnyvar-pole-190'],
    ['M-04', 'zhnyvar-obrii-340'], ['M-05', 'zhnyvar-tytan-520'], ['M-19', 'zhnyvar-dysky-1-8'],
  ] as const;
  for (const [model, name] of expected) {
    expect(selectMachineArt(model, '512')).toBe(`${import.meta.env.BASE_URL}art/machinery/${name}-512.webp`);
    expect(selectMachineArt(model, '1024')).toBe(`${import.meta.env.BASE_URL}art/machinery/${name}-1024.webp`);
    expect(selectMachineArt(model, 'showroom-1280')).toBe(`${import.meta.env.BASE_URL}art/machinery/${name}-showroom-1280.webp`);
  }
  expect(selectMachineArt('M-13', '512')).toBeNull();
  expect(selectStaffPortrait('S-01')).toMatch(/^data:image\/webp;base64,/);
  expect(selectStaffPortrait('S-02')).toBeNull();
});
