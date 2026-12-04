import { z } from 'zod';
import data from './ukraine-oblasts.json';

const coordinate = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]);
const ring = z.array(coordinate).min(4).refine((points) => {
  const first = points[0];
  const last = points.at(-1);
  return first?.[0] === last?.[0] && first?.[1] === last?.[1];
}, 'Polygon ring must be closed');

export const ukraineOblastsSchema = z.object({
  source: z.string().min(1),
  license: z.literal('Public domain'),
  asOf: z.iso.date(),
  features: z.array(z.object({
    id: z.string().regex(/^UA-\d{2}$/),
    name: z.string().min(1),
    polygons: z.array(z.array(ring).min(1)).min(1),
  }).strict()).length(27),
}).strict().refine((value) => new Set(value.features.map((feature) => feature.id)).size === 27);

export type UkraineOblast = z.infer<typeof ukraineOblastsSchema>['features'][number];
export const ukraineOblasts = ukraineOblastsSchema.parse(data);
