import { describe, expect, it } from 'vitest';
import { mapRouteHash, parseMapRoute, type MapRoute, type PlotTab } from './mapRoute';

describe('маршрути мапи', () => {
  it('зберігає рівень і вкладку при круговому проході', () => {
    const tabs: PlotTab[] = ['oglyad', 'roboty', 'finansy', 'istoriia'];
    const routes: MapRoute[] = [
      { level: 'COUNTRY' },
      { level: 'REGION', oblastId: 'UA-32' },
      ...tabs.map((tab): MapRoute => ({ level: 'PLOT', oblastId: 'UA-32', parcelId: 'UA-32-F0042', tab })),
    ];
    for (const route of routes) expect(parseMapRoute(mapRouteHash(route))).toEqual(route);
    expect(parseMapRoute('#/mapa/oblast/UA-32/dilyanka/UA-32-F0042'))
      .toEqual({ level: 'PLOT', oblastId: 'UA-32', parcelId: 'UA-32-F0042', tab: 'oglyad' });
  });

  it('повертає країну для невідомих або некоректних адрес', () => {
    for (const hash of [
      '#/mapa/oblast/UA-99', '#/mapa/oblast/UA-32/dilyanka/UA-32-F9999',
      '#/mapa/oblast/UA-32/dilyanka/UA-05-F0001', '#/mapa/oblast/UA-32/dilyanka/UA-32-F0000',
      '#/mapa/oblast/UA-32/dilyanka/UA-32-F0042/other', '#/mapa/oblast/UA-32/other',
    ]) expect(parseMapRoute(hash)).toEqual({ level: 'COUNTRY' });
  });
});
