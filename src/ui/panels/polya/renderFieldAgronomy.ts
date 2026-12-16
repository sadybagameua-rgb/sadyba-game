import type { FieldAgronomyView } from '../../selectors/fieldAgronomy';
import { formatNumber, formatPercent, formatTons } from '../../format';

function progress(label: string, value: number): string {
  const pct = Math.max(0, Math.min(100, value));
  return `<div class="polya-agronomy-meter"><span>${label}</span><progress max="100" value="${pct}" aria-label="${label}">${formatPercent(pct)}</progress><strong>${formatPercent(pct)}</strong></div>`;
}

export function renderFieldAgronomy(view: FieldAgronomyView | null): string {
  if (!view) return '<section class="polya-state-card"><h2>Стан культури</h2><p>Поле ще не засіяне.</p></section>';
  return `<section class="polya-state-card polya-agronomy">
    <h2>Стан культури</h2>
    <p>${view.phase.name} · фаза ${view.phase.index + 1}/${view.phase.total}${view.phase.nextName ? ` · далі ${view.phase.nextName}` : ''}</p>
    ${progress('Розвиток наступної фази', view.phase.progressToNextPct)}
    ${progress(`Вода · ${view.water.mm} мм · ${view.water.status}`, view.water.pct)}
    <div class="polya-agronomy-nutrients">${progress(`Азот N · ${view.nutrients.n} %`, view.nutrients.n)}${progress(`Фосфор P · ${view.nutrients.p} %`, view.nutrients.p)}${progress(`Калій K · ${view.nutrients.k} %`, view.nutrients.k)}</div>
    <p>Бур’яни: ${view.weeds} · заморозки: ${view.frostPct} %</p>
    <p><strong>Очікуваний урожай: ${formatTons(view.expectedTons)} (${formatNumber(view.yieldTPerHa)} т/га)</strong></p>
    <p>${view.factorsText}</p>
  </section>`;
}
