import { describe, expect, it } from 'vitest';
import { getSectionFromHash } from '../router';
import { NAV_ORDER, selectNavigation, selectSectionStub } from './navigation';

describe('навігація v2', () => {
  it('показує десять розділів у визначеному порядку', () => {
    const items = selectNavigation('#/roslyny');
    expect(items.map((item) => item.id)).toEqual(NAV_ORDER);
    expect(items).toHaveLength(10);
    expect(items.some((item) => ['dvir', 'rada', 'meriia'].includes(item.id))).toBe(false);
    expect(items.find((item) => item.id === 'roslyny')?.active).toBe(true);
    expect(items.filter((item) => item.status === 'soon').every((item) => item.hint)).toBe(true);
    expect(items.filter((item) => item.status === 'ready').every((item) => item.hint === null)).toBe(true);
  });

  it('зберігає перехідні маршрути та заглушки', () => {
    expect(getSectionFromHash('#/rada')).toBe('rada');
    expect(selectSectionStub('rada')?.roadmap).toBe('Перехідний розділ');
    expect(selectSectionStub('roslyny')?.roadmap).toBe('Епік (f)');
    expect(selectSectionStub('polya')).toBeNull();
  });
});
