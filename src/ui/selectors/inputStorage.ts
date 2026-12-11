import { getInput } from '../../data/catalog';
import { fertilizerPlan, herbicideNeedL, seedNeedKg } from '../../core/agronomy';
import { quoteOperation } from '../../core/operations';
import { getField } from '../../core/fields';
import type { CropId, InputId, WorldStateV40 } from '../../core/types';

export interface InputStockLine {
  inputId: InputId;
  name: string;
  unit: string;
  stockQuantity: number;
  neededQuantity: number;
  buyQuantity: number;
  unitPriceUah: number;
  costUah: number;
  source: string;
  enabled: boolean;
}

export interface InputStorageView {
  lines: InputStockLine[];
  totalCostUah: number;
  canBuyAll: boolean;
  ownFuelHint: string | null;
}

export function selectInputStorage(state: WorldStateV40, fieldId: string, cropId: CropId): InputStorageView {
  const field = getField(state, fieldId);
  const requirements = new Map<InputId, number>([
    ['SKU-02', 0], ['SKU-05', 0], ['FERT-AN', 0], ['FERT-TSP', 0], ['FERT-MOP', 0], ['HERB-01', 0],
  ]);
  const seed = getInput(cropId === 'C-03' ? 'SKU-02' : 'SKU-05');
  requirements.set(seed.id as InputId, seedNeedKg(field, cropId));
  for (const item of fertilizerPlan(field, cropId)) requirements.set(item.inputId, item.totalKg);
  requirements.set('HERB-01', herbicideNeedL(field));
  const lines = [...requirements].map(([inputId, neededQuantity]) => {
    const item = getInput(inputId);
    const stock = state.inputs[inputId];
    const buyQuantity = Math.ceil(Math.max(0, neededQuantity - stock.quantity) / item.packUnits) * item.packUnits;
    const costUah = Math.ceil(buyQuantity * item.priceUahPerUnit);
    return {
      inputId, name: item.name, unit: item.unit, stockQuantity: stock.quantity, neededQuantity,
      buyQuantity, unitPriceUah: item.priceUahPerUnit, costUah, source: item.source,
      enabled: buyQuantity > 0 && state.balance.UAH >= costUah,
    };
  });
  const totalCostUah = lines.reduce((sum, line) => sum + line.costUah, 0);
  const till = quoteOperation(state, fieldId, 'TILL', 'OWN', cropId);
  return {
    lines, totalCostUah, canBuyAll: totalCostUah > 0 && state.balance.UAH >= totalCostUah,
    ownFuelHint: till.fuelLiters > 0 ? `Потрібно для власної техніки: ≈ ${till.fuelLiters} л на культивацію` : null,
  };
}
