import { escapeHtml } from '../html';
import type { PriceChartView } from '../selectors/marketChart';

export function renderPriceChart(view: PriceChartView): string {
  const x = (n: number) => 105 + n * 505;
  const y = (n: number) => 15 + n * 190;
  const points = view.points.map((point) => `${x(point.x).toFixed(1)},${y(point.y).toFixed(1)}`).join(' ');
  const lines = [
    { value: view.corridor.minY, label: 'мін', className: 'price-chart-corridor' },
    { value: view.corridor.maxY, label: 'макс', className: 'price-chart-corridor' },
    { value: view.seedY, label: 'опорна', className: 'price-chart-seed' },
  ].filter((line) => line.value !== null).map((line) => `<line class="${line.className}" x1="105" x2="610" y1="${y(line.value!)}" y2="${y(line.value!)}"/><text class="price-chart-axis" x="108" y="${y(line.value!) - 3}">${line.label}</text>`).join('');
  const plot = view.empty ? '' : `<path class="price-chart-area" d="M ${x(view.points[0]!.x)} 205 L ${view.points.map((p) => `${x(p.x)} ${y(p.y)}`).join(' L ')} L ${x(view.points[view.points.length - 1]!.x)} 205 Z"/><polyline class="price-chart-line" points="${points}"/>`;
  const sales = view.sales.map((sale) => `<g class="price-chart-sale"><title>${escapeHtml(sale.label)}</title><circle cx="${x(sale.x)}" cy="${y(sale.y)}" r="4"/><text x="${x(sale.x)}" y="${y(sale.y) - 8}" text-anchor="${sale.x > 0.5 ? 'end' : 'start'}">${escapeHtml(sale.label)}</text></g>`).join('');
  const summary = `${view.summary}${view.sales.length ? ` · ${view.sales.map((sale) => sale.label).join(', ')}` : ''}`;
  return `<figure class="price-chart-figure" data-price-chart="${view.id}"><svg class="price-chart" viewBox="0 0 640 240" role="img" aria-label="${escapeHtml(summary)}"><title>${escapeHtml(summary)}</title>${view.yTicks.map((tick) => `<line class="price-chart-grid" x1="105" x2="610" y1="${y(tick.y)}" y2="${y(tick.y)}"/><text class="price-chart-axis" x="2" y="${y(tick.y) + 4}">${escapeHtml(tick.label)}</text>`).join('')}${view.xTicks.map((tick) => `<text class="price-chart-axis" x="${x(tick.x)}" y="230" text-anchor="middle">${tick.label}</text>`).join('')}${lines}${plot}${sales}</svg><figcaption class="sr-only">${escapeHtml(summary)}</figcaption>${view.news.map((news) => `<p class="market-news" role="status">${escapeHtml(news)}</p>`).join('')}${view.empty ? '<p class="price-chart-empty" data-chart-empty>Історія накопичується: перші точки з’являться за добу.</p>' : ''}</figure>`;
}
export function renderSparkline(values: number[], trend: 'up' | 'down' | 'flat'): string {
  if (values.length < 2) return '<svg class="sparkline" viewBox="0 0 120 32" role="img" aria-label="Недостатньо даних"></svg>';
  const lo = Math.min(...values); const span = Math.max(...values) - lo || 1;
  const points = values.map((value, i) => `${(i / (values.length - 1) * 118 + 1).toFixed(1)},${(30 - (value - lo) / span * 28).toFixed(1)}`).join(' ');
  return `<svg class="sparkline sparkline-${trend}" viewBox="0 0 120 32" role="img" aria-label="Тренд за 30 діб"><polyline points="${points}"/></svg>`;
}
