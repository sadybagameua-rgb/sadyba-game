import { quoteSale } from '../../core/sales';
import { marketPrice } from '../../core/market';
import { projectV41ForExecution, projectV41ToV39 } from '../../core/saveV41Migration';
import type { CropId, WorldStateV41 } from '../../core/types';
import { effectiveHistory } from './market';
import { explainRefusal } from './action';

export function selectSaleOverview(state: WorldStateV41, cropId: CropId, quantityTons: number) {
  const quote = quoteSale(projectV41ForExecution(state), cropId, quantityTons);
  const history = effectiveHistory(projectV41ToV39(state), cropId);
  if (!history.length) throw new Error(`MARKET_HISTORY_MISSING:${cropId}`);
  const recent = history.slice(-30);
  const range = history.slice(-90);
  if (!quote.ok && !quote.code) throw new Error('SALE_REFUSAL_MISSING');
  return {
    quote, priceUahPerTon: marketPrice(state, cropId),
    mean30UahPerTon: recent.reduce((sum, price) => sum + price, 0) / recent.length,
    min90UahPerTon: Math.min(...range), max90UahPerTon: Math.max(...range),
    availability: quote.ok ? { enabled: true, reason: null, nextStep: null }
      : explainRefusal(quote.code!, projectV41ToV39(state)),
  };
}
