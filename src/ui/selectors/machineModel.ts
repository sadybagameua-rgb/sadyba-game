import { machineKind, type MachineKind } from '../../core/fleet';
import type { MachineId } from '../../core/types';
import { getMachine } from '../../data/catalog';

export type MachinePartRole = 'body' | 'cab' | 'glass' | 'wheel' | 'accent' | 'implement';
type Vector = [number, number, number];
export type MachinePart =
  | { shape: 'box'; role: MachinePartRole; size: Vector; position: Vector }
  | { shape: 'cylinder'; role: MachinePartRole; radius: number; length: number; axis: 'x' | 'z'; position: Vector };
export interface MachineModelSpec { modelId: MachineId; kind: MachineKind; parts: MachinePart[]; boundingRadius: number; scale: number }

const box = (role: MachinePartRole, size: Vector, position: Vector): MachinePart => ({ shape: 'box', role, size, position });
const cylinder = (role: MachinePartRole, radius: number, length: number, axis: 'x' | 'z', position: Vector): MachinePart => ({ shape: 'cylinder', role, radius, length, axis, position });
const wheels = (axles: [number, number][], z = 0.8): MachinePart[] =>
  axles.flatMap(([x, radius]) => [-z, z].map((side) => cylinder('wheel', radius, 0.3, 'z', [x, radius, side])));

function partRadius(part: MachinePart): number {
  const [x, y, z] = part.position;
  if (part.shape === 'box') return Math.hypot(Math.abs(x) + part.size[0] / 2, Math.abs(y) + part.size[1] / 2, Math.abs(z) + part.size[2] / 2);
  return part.axis === 'x'
    ? Math.hypot(Math.abs(x) + part.length / 2, Math.hypot(y, z) + part.radius)
    : Math.hypot(Math.abs(z) + part.length / 2, Math.hypot(x, y) + part.radius);
}

export function machineModelSpec(modelId: MachineId): MachineModelSpec {
  const def = getMachine(modelId);
  const kind = machineKind(def);
  let parts: MachinePart[];
  switch (kind) {
    case 'tractor':
      parts = [box('body', [2.4, 0.7, 1.2], [0, 0.9, 0]), box('cab', [0.9, 1, 1.1], [-0.5, 1.65, 0]),
        box('glass', [0.75, 0.55, 1.12], [-0.5, 1.85, 0]), box('accent', [1.1, 0.45, 1.1], [0.8, 1.25, 0]),
        box('accent', [0.12, 0.8, 0.12], [0.65, 1.75, -0.4]), ...wheels([[-0.8, 0.65], [0.9, 0.42]])];
      break;
    case 'harvester':
      parts = [box('body', [2.8, 1, 1.5], [0, 1.1, 0]), box('cab', [0.8, 0.9, 1.2], [0.8, 2, 0]),
        box('glass', [0.82, 0.55, 1.1], [0.8, 2.1, 0]), box('implement', [0.5, 0.45, 3.2], [1.7, 0.5, 0]),
        box('accent', [1.2, 0.6, 1.2], [-0.5, 1.9, 0]), ...wheels([[-0.9, 0.45], [0.9, 0.6]], 0.9)];
      break;
    case 'implement':
      parts = modelId === 'M-17'
        ? [box('body', [1.5, 0.35, 1], [0, 0.7, 0]), box('accent', [0.9, 0.7, 0.8], [0, 1.2, 0]),
          box('implement', [0.18, 0.18, 3.6], [0, 1, 0]), ...wheels([[0, 0.35]], 0.7)]
        : [box('body', [1.4, 0.25, 2.2], [0, 0.75, 0]), box('implement', [0.3, 0.6, 0.3], [0.1, 0.35, -0.7]),
          box('implement', [0.3, 0.6, 0.3], [0.1, 0.35, 0]), box('implement', [0.3, 0.6, 0.3], [0.1, 0.35, 0.7])];
      break;
    case 'truck':
      parts = [box('body', [3.2, 0.35, 1.3], [0, 0.7, 0]), box('cab', [0.9, 1.2, 1.3], [1.1, 1.4, 0]),
        box('glass', [0.3, 0.45, 1.1], [1.55, 1.7, 0]), box('accent', [1.9, 1.1, 1.4], [-0.55, 1.4, 0]),
        ...wheels([[-1, 0.4], [-0.35, 0.4], [1.05, 0.4]])];
      break;
    case 'loader':
      parts = [box('body', [2.2, 0.65, 1.2], [0, 0.8, 0]), box('cab', [0.9, 1, 1], [-0.4, 1.6, 0]),
        box('glass', [0.75, 0.6, 1.02], [-0.4, 1.7, 0]), box('implement', [2, 0.25, 0.35], [0.8, 1.65, 0]),
        ...wheels([[-0.7, 0.45], [0.7, 0.45]])];
      break;
    default:
      parts = modelId === 'M-29'
        ? [box('body', [2, 0.25, 1.3], [0, 0.2, 0]), cylinder('accent', 0.55, 1.3, 'x', [0, 0.85, 0]), box('implement', [0.2, 1.3, 0.2], [0.9, 0.9, 0])]
        : [box('body', [2, 0.7, 1.1], [0, 0.8, 0]), box('cab', [0.9, 1, 1], [-0.4, 1.6, 0]),
          box('implement', [0.8, 0.5, 1.2], [1.4, 0.4, 0]), ...wheels([[-0.7, 0.4], [0.7, 0.4]])];
  }
  const scale = kind === 'tractor' ? 0.7 + 0.3 * (def.powerHp ?? 0) / 450
    : kind === 'implement' ? Math.min(1, 0.6 + 0.4 * (def.tractorPowerHpMin ?? 0) / 280) : 1;
  return { modelId, kind, parts, scale, boundingRadius: Math.max(...parts.map(partRadius)) * scale };
}
