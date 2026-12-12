import { expect, it } from 'vitest';
import { layoutPlotLabels } from './plotLabels';

it('не накладає підписи щільних ділянок і не виводить їх за межі екрана', () => {
  const labels = [
    { id: 'a', left: 10, top: 10, width: 100, height: 40 },
    { id: 'b', left: 50, top: 20, width: 100, height: 40 },
    { id: 'c', left: 120, top: 10, width: 100, height: 40 },
    { id: 'outside', left: 180, top: 90, width: 100, height: 40 },
  ];
  expect([...layoutPlotLabels(labels, { width: 240, height: 100 }, 5)]).toEqual(['a', 'c']);
});
