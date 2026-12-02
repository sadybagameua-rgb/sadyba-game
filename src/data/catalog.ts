import { z } from 'zod';
import cropData from './crops.json';
import machineryData from './machinery.json';
import staffData from './staff.json';
import resourceData from './resources.json';
import type { MachineId, SpecialtyId } from '../core/types';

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
  seedPriceUahPerTon: z.number().positive(),
});

export const cropCatalog = z.array(cropSchema).parse(cropData);
export const cropsById = Object.fromEntries(cropCatalog.map((crop) => [crop.id, crop]));
export function getCrop(id: 'C-03' | 'C-08') {
  const crop = cropCatalog.find((item) => item.id === id);
  if (!crop) throw new Error(`UNKNOWN_CROP:${id}`);
  return crop;
}
export type CropDefinition = (typeof cropCatalog)[number];

export const machineIds: MachineId[] = Array.from({ length: 30 }, (_, index) => `M-${String(index + 1).padStart(2, '0')}` as MachineId);
export const specialtyIds: SpecialtyId[] = Array.from({ length: 32 }, (_, index) => `S-${String(index + 1).padStart(2, '0')}` as SpecialtyId);

const machineSchema = z.object({
  id: z.enum(machineIds as [MachineId, ...MachineId[]]),
  name: z.string().min(1),
  priceUah: z.number().positive(),
  workRateHaPerHour: z.number().positive().optional(),
  workRateTonsPerHour: z.number().positive().optional(),
  workRateCubicMetersPerHour: z.number().positive().optional(),
  fuelLitersPerHour: z.number().positive().optional(),
  fuelLitersPer100Km: z.number().positive().optional(),
  payloadTons: z.number().positive().optional(),
  tractorPowerHpMin: z.number().positive().optional(),
  specialtyId: z.string().regex(/^S-\d{2}$/),
});

const staffSchema = z.object({
  id: z.enum(specialtyIds as [SpecialtyId, ...SpecialtyId[]]),
  name: z.string().min(1),
  baseMonthlySalaryUah: z.number().positive(),
  machineIds: z.array(z.string().regex(/^M-\d{2}$/)),
});

const resourceSchema = z.object({
  id: z.literal('SKU-55'),
  name: z.string().min(1),
  priceUahPerLiter: z.number().positive(),
});

export const machineryCatalog = z.array(machineSchema).parse(machineryData);
export const staffCatalog = z.array(staffSchema).parse(staffData);
export const resourceCatalog = z.array(resourceSchema).parse(resourceData);

function assertCatalogIntegrity(): void {
  const machineCatalogIds = machineryCatalog.map((item) => item.id);
  const staffCatalogIds = staffCatalog.map((item) => item.id);
  if (new Set(machineCatalogIds).size !== 30 || machineIds.some((id) => !machineCatalogIds.includes(id))) {
    throw new Error('MACHINERY_CATALOG_INCOMPLETE_OR_DUPLICATED');
  }
  if (new Set(staffCatalogIds).size !== 32 || specialtyIds.some((id) => !staffCatalogIds.includes(id))) {
    throw new Error('STAFF_CATALOG_INCOMPLETE_OR_DUPLICATED');
  }
  const knownMachines = new Set(machineIds);
  for (const worker of staffCatalog) {
    if (worker.machineIds.some((id) => !knownMachines.has(id as MachineId))) {
      throw new Error(`UNKNOWN_MACHINE_REFERENCE:${worker.id}`);
    }
  }
  for (const machine of machineryCatalog) {
    if (!specialtyIds.includes(machine.specialtyId as SpecialtyId)) {
      throw new Error(`UNKNOWN_SPECIALTY_REFERENCE:${machine.id}`);
    }
  }
}

assertCatalogIntegrity();

export function getMachine(id: MachineId) {
  const machine = machineryCatalog.find((item) => item.id === id);
  if (!machine) throw new Error(`UNKNOWN_MACHINE:${id}`);
  return machine;
}

export function getSpecialty(id: SpecialtyId) {
  const specialty = staffCatalog.find((item) => item.id === id);
  if (!specialty) throw new Error(`UNKNOWN_SPECIALTY:${id}`);
  return specialty;
}

export function getResource(id: 'SKU-55') {
  const resource = resourceCatalog.find((item) => item.id === id);
  if (!resource) throw new Error(`UNKNOWN_RESOURCE:${id}`);
  return resource;
}
