import { z } from 'zod';

export const catalogStateSchema = z.object({
  generatorVersion: z.literal('fieldgen-2'),
  worldSeed: z.string().min(1),
  startOblastId: z.string().regex(/^UA-\d{2}$/),
  parcels: z.record(z.string().regex(/^UA-\d{2}-F\d{4}$/), z.object({
    mode: z.enum(['rented', 'owned', 'busy']),
    fieldId: z.string().min(1).optional(),
    since: z.number().int().nonnegative(),
  }).strict()),
}).strict();

export type CatalogState = z.infer<typeof catalogStateSchema>;
