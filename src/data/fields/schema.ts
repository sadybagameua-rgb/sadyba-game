import { z } from 'zod';
import tierData from './tiers.json';
import templateData from './shape-templates.json';
import countData from './counts.json';
import oblastData from './oblasts.json';

export const tierIdSchema = z.enum(['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7']);
export const soilZoneSchema = z.enum(['P', 'LS', 'SA', 'SB', 'SS', 'K', 'KR']);
export const oblastIdSchema = z.string().regex(/^UA-\d{2}$/);
const cropSchema = z.object({
  wheat: z.number().min(0).max(1), barley: z.number().min(0).max(1),
  corn: z.number().min(0).max(1), sunflower: z.number().min(0).max(1),
  soy: z.number().min(0).max(1), rapeseed: z.number().min(0).max(1),
}).strict();
const kindSchema = z.enum(['strip', 'rect', 'trapezoid', 'irregular']);
export const fieldTierSchema = z.object({
  id: tierIdSchema, name: z.string().min(1), minHa: z.number().positive(), maxHa: z.number().positive(),
  kinds: z.array(kindSchema).min(1), templates: z.number().int().positive(),
  buy: z.union([z.literal(true), z.literal('later')]), rent: z.literal(true), unlock: z.string(),
  realShareOfFieldsPct: z.number(), realShareOfAreaPct: z.number(), realMeanHa: z.number().positive(),
  gameCount: z.number().int().nonnegative(), templateIds: z.array(z.string()),
}).strict().refine((value) => value.minHa < value.maxHa && value.templates === value.templateIds.length);
export const fieldTemplateSchema = z.object({
  id: z.string().regex(/^TPL-T[1-7]-\d+$/), tier: tierIdSchema, kind: kindSchema,
  points: z.array(z.tuple([z.number(), z.number()])).min(3), aspect: z.number().positive(),
  unitArea: z.literal(1), source: z.literal('procedural'), assumption: z.literal(true),
}).strict();
export const oblastCountsSchema = z.object({
  name: z.string(), budgetHa: z.number().nonnegative(),
  tierCounts: z.record(tierIdSchema, z.number().int().nonnegative()),
  totalFields: z.number().int().nonnegative(),
  tierMeanHaReal: z.partialRecord(tierIdSchema, z.number().positive()).nullable(),
}).strict().refine((value) => Object.values(value.tierCounts).reduce((a, b) => a + b, 0) === value.totalFields);
export const refValueSchema = z.object({
  uahPerHa: z.number().nonnegative().optional(), uahPerHaYear: z.number().nonnegative().optional(),
  totalUah: z.number().nonnegative().optional(), totalUahYear: z.number().nonnegative().optional(),
  basis: z.string().optional(), source: z.string().min(1), asOf: z.string().min(1), secondary: z.boolean(),
  label: z.enum(['довідкове', 'довідкове, за сусідньою областю']),
  neighborOblastId: oblastIdSchema.optional(), neighborName: z.string().optional(),
}).strict();
export const fieldInstanceSchema = z.object({
  id: z.string().regex(/^UA-\d{2}-F\d{4}$/), oblastId: oblastIdSchema, tier: tierIdSchema,
  areaHa: z.number().positive(), shapeTemplateId: z.string(), rotationDeg: z.number().int().min(0).max(345).multipleOf(15),
  mirror: z.boolean(), anchor: z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]),
  soilZone: soilZoneSchema, cropSuitability: cropSchema.nullable(),
  mode: z.enum(['free', 'rented', 'owned', 'busy']), fieldId: z.string().nullable(),
  priceRef: refValueSchema.nullable(), rentRef: refValueSchema.nullable(),
}).strict();
const regionalReference = z.object({
  value: z.number().nonnegative(), source: z.string().min(1), asOf: z.string().min(1), assumption: z.boolean(),
  averageValue: z.number().nonnegative().optional(),
  neighborOblastId: oblastIdSchema.nullable(), neighborName: z.string().nullable(),
}).strict();
export const oblastDataSchema = z.object({
  id: oblastIdSchema, name: z.string().min(1),
  soilZones: z.object({
    weights: z.partialRecord(soilZoneSchema, z.number().min(0).max(1)), source: z.string().min(1),
    asOf: z.string().nullable(), assumption: z.literal(true),
  }).strict().refine(({ weights }) => Math.abs(Object.values(weights).reduce((a, b) => a + b, 0) - 1) < 0.001),
  price: regionalReference, rent: regionalReference,
  cropSuitability: z.object({
    weights: cropSchema, source: z.string().min(1), asOf: z.string().min(1), assumption: z.boolean(),
  }).strict().nullable(),
}).strict();

export type FieldTier = z.infer<typeof fieldTierSchema>;
export type FieldTemplate = z.infer<typeof fieldTemplateSchema>;
export type OblastCounts = z.infer<typeof oblastCountsSchema>;
export type RefValue = z.infer<typeof refValueSchema>;
export type FieldInstance = z.infer<typeof fieldInstanceSchema>;
export type TierId = z.infer<typeof tierIdSchema>;
export type SoilZone = z.infer<typeof soilZoneSchema>;
export type OblastId = z.infer<typeof oblastIdSchema>;
export const fieldTiers = z.array(fieldTierSchema).length(7).parse(tierData.tiers);
export const fieldTemplates = z.array(fieldTemplateSchema).length(34).parse(templateData.shapeTemplates);
export const oblastCounts = z.record(oblastIdSchema, oblastCountsSchema).parse(countData);
export const fieldOblasts = z.array(oblastDataSchema).length(27).parse(oblastData);
