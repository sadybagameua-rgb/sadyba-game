import { z } from 'zod';
import { assumptions } from './config';
import type { CropGrowth, FieldCycle, InputStock } from './types';

const npkSchema = z.strictObject({
  n: z.number().nonnegative(),
  p: z.number().nonnegative(),
  k: z.number().nonnegative(),
});

export const cropGrowthSchema: z.ZodType<CropGrowth> = z.strictObject({
  sownAtMinute: z.number().nonnegative(),
  sumEtcMm: z.number().nonnegative(),
  sumEtaMm: z.number().nonnegative(),
  frostLossPct: z.number().min(0).max(100),
  lateLossPct: z.number().min(0).max(100),
  weedsControlled: z.boolean(),
  weedWindowMissed: z.boolean(),
  lastPhaseIndex: z.number().int().nonnegative(),
});

const costsSchema = z.strictObject({
  RENT: z.number().nonnegative(),
  SOIL: z.number().nonnegative(),
  SEED: z.number().nonnegative(),
  FERTILIZER: z.number().nonnegative(),
  HERBICIDE: z.number().nonnegative(),
  SERVICES: z.number().nonnegative(),
  FUEL: z.number().nonnegative(),
});

export const fieldCycleSchema: z.ZodType<FieldCycle> = z.strictObject({
  no: z.number().int().positive(),
  openedAtMinute: z.number().nonnegative(),
  costs: costsSchema,
});

export const inputStockSchema: z.ZodType<InputStock> = z.strictObject({
  quantity: z.number().nonnegative(),
  valueUah: z.number().nonnegative(),
});

export const fieldV40Schema = z.strictObject({
  fieldId: z.string().min(1),
  oblastId: z.string().regex(/^UA-\d{2}$/),
  areaHa: z.number().positive(),
  tenure: z.enum(['NONE', 'LEASED', 'OWNED']),
  leaseUntilMinute: z.number().nonnegative().nullable(),
  soilAnalyzed: z.boolean(),
  soilAnalysisSkipped: z.boolean().optional(),
  plannedCropId: z.enum(['C-03', 'C-08']).nullable().optional(),
  humusPct: z.number(),
  moisturePct: z.number(),
  waterMm: z.number().min(0).max(assumptions.soilWaterCapacityMm),
  npk: npkSchema,
  tilled: z.boolean(),
  appliedNpk: npkSchema,
  cropId: z.enum(['C-03', 'C-08']).nullable(),
  stage: z.enum(['FALLOW', 'SOIL_ANALYSIS', 'SOWN', 'GROWING', 'READY', 'HARVESTING']),
  progressPct: z.number().min(0).max(100),
  growthRemainingMinutes: z.number().nonnegative(),
  growth: cropGrowthSchema.nullable(),
  previousCropId: z.string().nullable(),
  cycle: fieldCycleSchema,
}).refine((field) => field.tenure === 'LEASED' ? field.leaseUntilMinute !== null : field.leaseUntilMinute === null);

const activeTaskV40Schema = z.discriminatedUnion('kind', [
  z.strictObject({
    taskId: z.string().min(1), kind: z.enum(['SOIL_ANALYSIS', 'SOWING', 'HARVEST', 'TILL', 'DISC', 'FERTILIZE', 'SPRAY', 'PEST_SCOUT']),
    inputId: z.literal('INSECT-01').optional(), riskTreatment: z.literal('FOLIAR').optional(),
    targetFieldId: z.string().min(1),
    durationMinutes: z.number().int().positive(), remainingMinutes: z.number().int().positive(),
    executor: z.enum(['CONTRACTOR', 'OWN']), cropId: z.enum(['C-03', 'C-08']).optional(),
    machineUnitId: z.string().optional(), machineUnitIds: z.array(z.string()).optional(),
    operatorWorkerId: z.string().optional(), operationHours: z.number().nonnegative().optional(),
  }),
  z.strictObject({
    taskId: z.string().min(1), kind: z.literal('DELIVERY'),
    durationMinutes: z.number().int().positive(), remainingMinutes: z.number().int().positive(),
    batchId: z.string(), quantityTons: z.number().positive(), routeId: z.literal('RT-01'),
    salePriceUahPerTon: z.number().positive(), truckUnitId: z.string(), operationHours: z.number().positive(),
  }),
]);

export const stateV40FieldsSchema = z.strictObject({
  fields: z.array(fieldV40Schema).min(1),
  activeTasks: z.array(activeTaskV40Schema),
  inputs: z.strictObject({
    'SKU-02': inputStockSchema, 'SKU-05': inputStockSchema, 'FERT-AN': inputStockSchema,
    'FERT-TSP': inputStockSchema, 'FERT-MOP': inputStockSchema, 'HERB-01': inputStockSchema,
    'INSECT-01': inputStockSchema.default({ quantity: 0, valueUah: 0 }),
  }),
  cycleHistory: z.array(z.strictObject({
    fieldId: z.string().min(1), cycleNo: z.number().int().positive(), cropId: z.enum(['C-03', 'C-08']),
    areaHa: z.number().positive(), sownAtMinute: z.number().nonnegative(), harvestedAtMinute: z.number().nonnegative(),
    costs: costsSchema,
    harvestedTons: z.number().nonnegative(), soldTons: z.number().nonnegative(), revenueUah: z.number().nonnegative(),
    factors: z.strictObject({
      risks: z.number().min(0).max(1).optional(),
      water: z.number().min(0).max(1), nutrients: z.number().min(0).max(1),
      weeds: z.number().min(0).max(1), frost: z.number().min(0).max(1), late: z.number().min(0).max(1),
    }),
  })),
  adviser: z.strictObject({ enabled: z.boolean(), seenTipIds: z.array(z.string()) }),
}).superRefine((state, ctx) => {
  const fieldIds = state.fields.map((field) => field.fieldId);
  const fieldTasks = state.activeTasks.filter((task) => task.kind !== 'DELIVERY');
  const machineIds = state.activeTasks.flatMap((task) => task.kind === 'DELIVERY'
    ? [task.truckUnitId]
    : [...new Set([...(task.machineUnitIds ?? []), ...(task.machineUnitId ? [task.machineUnitId] : [])])]);
  const operatorIds = fieldTasks.flatMap((task) => task.operatorWorkerId ? [task.operatorWorkerId] : []);
  if (fieldIds[0] !== 'FIELD-01' || new Set(fieldIds).size !== fieldIds.length
    || new Set(fieldTasks.map((task) => task.targetFieldId)).size !== fieldTasks.length
    || fieldTasks.some((task) => !fieldIds.includes(task.targetFieldId))
    || new Set(machineIds).size !== machineIds.length
    || new Set(operatorIds).size !== operatorIds.length
    || state.activeTasks.filter((task) => task.kind === 'DELIVERY').length > 1
    || new Set(state.activeTasks.map((task) => task.taskId)).size !== state.activeTasks.length
    || state.activeTasks.some((task) => task.remainingMinutes > task.durationMinutes)) {
    ctx.addIssue({ code: 'custom', message: 'Invalid fields or active tasks' });
  }
});
