import { describe, expect, it } from 'vitest';
import { getCrop, getMarketEntry, getProcessedProduct, getResource, MARKET_IDS, marketEntries } from './catalog';

describe('опорні ціни ринку', () => {
  it('покривають кожен товар один раз і збігаються з каталогами', () => {
    expect(marketEntries).toHaveLength(MARKET_IDS.length);
    expect(new Set(marketEntries.map((entry) => entry.id))).toEqual(new Set(MARKET_IDS));
    for (const id of MARKET_IDS) {
      const expected = id === 'C-03' || id === 'C-08' ? getCrop(id).basePriceUahPerTon
        : id === 'SKU-74' || id === 'SKU-75' ? getProcessedProduct(id).priceUahPerTon
          : getResource(id).priceUah;
      expect(getMarketEntry(id).seedPriceUah).toBe(expected);
    }
  });
});
