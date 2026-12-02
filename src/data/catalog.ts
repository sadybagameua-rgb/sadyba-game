import { z } from 'zod';
import cropData from './crops.json';

const cropSchema = z.object({
  id: z.enum(['C-03', 'C-08']),
  name: z.string().min(1),
  sowingWindow: z.object({ start: z.string().regex(/^\d{2}-\d{2}$/), end: z.string().regex(/^\d{2}-\d{2}$/) }),
  harvestWindow: z.object({ start: z.string().regex(/^\d{2}-\d{2}$/), end: z.string().regex(/^\d{2}-\d{2}$/) }),
  seedRateKgPerHa: z.number().positive(),
  npk: z.object({ n: z.number().nonnegative(), p: z.number().nonnegative(), k: z.number().nonnegative() }),
  protectionSkus: z.array(z.string()),
  targetMoisturePct: z.number().min(0).max(100),
  storageMonths: z.number().positive(),
  basePriceUahPerTon: z.number().positive(),
  seedSku: z.string().regex(/^SKU-\d{2}$/),
});

export const cropCatalog = z.array(cropSchema).parse(cropData);
export const cropsById = Object.fromEntries(cropCatalog.map((crop) => [crop.id, crop]));
export function getCrop(id: 'C-03' | 'C-08') {
  const crop = cropCatalog.find((item) => item.id === id);
  if (!crop) throw new Error(`UNKNOWN_CROP:${id}`);
  return crop;
}
export type CropDefinition = (typeof cropCatalog)[number];
