import { executeV40Sale } from './engineV40';
import { marketPrice } from './market';
import type { CommandV40, CropId, WorldStateV40 } from './types';

type SaleCommand = Extract<CommandV40, { commandType: 'SELL_BATCH' }>;
export interface SaleQuote {
  ok: boolean; code: string | null; availableTons: number; quantityTons: number;
  revenueUah: number; priceAfterUahPerTon: number; commands: SaleCommand[];
}

export function quoteSale(current: WorldStateV40, cropId: CropId, quantityTons: number): SaleQuote {
  const sku = cropId === 'C-03' ? 'SKU-21' : 'SKU-26';
  const batches = current.batches.filter((batch) => batch.skuCode === sku && batch.quantityTons > batch.reservedTons)
    .sort((a, b) => a.harvestedAtMinute - b.harvestedAtMinute || a.batchId.localeCompare(b.batchId));
  const availableTons = Number(batches.reduce((sum, batch) => sum + batch.quantityTons - batch.reservedTons, 0).toFixed(3));
  const reject = (code: string): SaleQuote => ({ ok: false, code, availableTons, quantityTons,
    revenueUah: 0, priceAfterUahPerTon: marketPrice(current, cropId), commands: [] });
  if (!Number.isFinite(quantityTons) || quantityTons <= 0 || quantityTons > availableTons
    || Math.abs(quantityTons * 1000 - Math.round(quantityTons * 1000)) > 1e-8) return reject('INVALID_QUANTITY');
  let state = current;
  let remaining = quantityTons;
  let revenueUah = 0;
  const commands: SaleCommand[] = [];
  for (const batch of batches) {
    if (remaining <= 0) break;
    const quantity = Math.min(remaining, Number((batch.quantityTons - batch.reservedTons).toFixed(3)));
    const command: SaleCommand = {
      commandKey: `sale-${current.gameMinute}-${current.processedCommandKeys.length}-${batch.batchId}-${quantity}`,
      commandType: 'SELL_BATCH', payload: { batchId: batch.batchId, quantityTons: quantity },
      issuedAtGameMinute: current.gameMinute,
    };
    const result = executeV40Sale(state, command);
    if (!result.ok) return reject(result.code);
    const income = result.state.ledger.find((entry) => entry.key === command.commandKey && entry.kind === 'INCOME');
    if (!income) throw new Error(`SALE_INCOME_MISSING:${command.commandKey}`);
    revenueUah = Number((revenueUah + income.amount).toFixed(2));
    remaining = Number((remaining - quantity).toFixed(3));
    commands.push(command);
    state = result.state;
  }
  return { ok: true, code: null, availableTons, quantityTons, revenueUah,
    priceAfterUahPerTon: marketPrice(state, cropId), commands };
}
