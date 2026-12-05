import { z } from 'zod';
import namesData from '../../data/workerNames.json';
import { fnv1a, mulberry32 } from '../../core/data/fieldCatalog/prng';
import type { Worker } from '../../core/types';

const names = z.object({
  asOf: z.string(), assumption: z.literal(true), note: z.string(),
  first: z.array(z.object({ name: z.string().min(1), gender: z.enum(['m', 'f']) })).length(24),
  surnames: z.array(z.string().min(1)).length(24),
}).parse(namesData);

export interface PortraitSpec {
  gender: 'm' | 'f'; skin: 0 | 1 | 2 | 3 | 4; hairStyle: 0 | 1 | 2 | 3 | 4 | 5;
  hairColor: 0 | 1 | 2 | 3 | 4 | 5; cloth: 0 | 1 | 2 | 3 | 4 | 5;
  headwear: 'none' | 'cap' | 'hat' | 'helmet'; accent: 0 | 1 | 2;
}
export interface WorkerIdentity { fullName: string; portrait: PortraitSpec }

export function workerIdentity(seed: number, worker: Pick<Worker, 'workerId' | 'specialtyId' | 'hiredAtMinute'>): WorkerIdentity {
  const random = mulberry32(fnv1a(`${seed}:${worker.workerId}:${worker.hiredAtMinute}`));
  const pick = (n: number): number => Math.floor(random() * n);
  const first = names.first[pick(names.first.length)]!;
  const surname = names.surnames[pick(names.surnames.length)]!;
  const specialty = Number(worker.specialtyId.slice(2));
  const headwear = [2, 3, 7, 24, 25].includes(specialty) ? 'helmet'
    : specialty <= 8 ? 'cap' : specialty === 9 || specialty === 10 ? 'hat' : 'none';
  const cloth = specialty <= 3 ? 0 : specialty <= 8 ? 1 : specialty <= 10 ? 2
    : specialty <= 23 ? 3 : specialty <= 29 ? 4 : 5;
  return {
    fullName: `${first.name} ${surname}`,
    portrait: { gender: first.gender, skin: pick(5) as PortraitSpec['skin'], hairStyle: pick(6) as PortraitSpec['hairStyle'],
      hairColor: pick(6) as PortraitSpec['hairColor'], cloth: cloth as PortraitSpec['cloth'],
      headwear, accent: pick(3) as PortraitSpec['accent'] },
  };
}
