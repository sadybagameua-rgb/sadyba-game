import { z } from 'zod';

export const startOblastIds = [
  'UA-05', 'UA-07', 'UA-09', 'UA-12', 'UA-14', 'UA-18', 'UA-21', 'UA-23', 'UA-26',
  'UA-30', 'UA-32', 'UA-35', 'UA-40', 'UA-43', 'UA-46', 'UA-48', 'UA-51', 'UA-53',
  'UA-56', 'UA-59', 'UA-61', 'UA-63', 'UA-65', 'UA-68', 'UA-71', 'UA-74', 'UA-77',
] as const;
const startOblastIdSet: ReadonlySet<string> = new Set(startOblastIds);

export const catalogStateSchema = z.object({
  generatorVersion: z.literal('fieldgen-2'),
  worldSeed: z.string().min(1),
  startOblastId: z.string().refine((id) => startOblastIdSet.has(id)),
  parcels: z.record(z.string().regex(/^UA-\d{2}-F\d{4}$/), z.object({
    mode: z.enum(['rented', 'owned', 'busy']),
    fieldId: z.string().min(1).optional(),
    since: z.number().int().nonnegative(),
  }).strict()),
}).strict();

export type CatalogState = z.infer<typeof catalogStateSchema>;
