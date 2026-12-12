import { getCrop } from '../../data/catalog';
import { marketPrice } from '../../core/market';
import type { CostCategory, CycleReport as CycleReportData, WorldStateV40 } from '../../core/types';

export interface CycleReportView {
  report: CycleReportData;
  lines: { category: CostCategory | 'REVENUE'; label: string; amountUah: number }[];
  costsUah: number;
  revenueUah: number;
  profitUah: number;
  marginPct: number;
  factorsText: string;
  explanation: string;
}

export const COST_LABELS: Record<CostCategory, string> = {
  RENT: 'Оренда', SOIL: 'Аналіз ґрунту', SEED: 'Насіння', FERTILIZER: 'Добрива',
  HERBICIDE: 'Захист рослин', SERVICES: 'Послуги', FUEL: 'Пальне',
};

const FACTOR_LABELS = {
  water: 'Посуха', nutrients: 'Живлення', weeds: 'Бур’яни', frost: 'Заморозки', late: 'Пізнє збирання',
  risks: 'Ризики',
} as const;

export function selectCycleReport(state: WorldStateV40, fieldId: string, cycleNo: number): CycleReportView | null {
  const report = state.cycleHistory.find((item) => item.fieldId === fieldId && item.cycleNo === cycleNo);
  if (!report) return null;
  const costsUah = Object.values(report.costs).reduce((sum, amount) => sum + amount, 0);
  const inventoryRevenue = Math.max(0, report.harvestedTons - report.soldTons) * marketPrice(state, report.cropId);
  const revenueUah = Number((report.revenueUah + inventoryRevenue).toFixed(2));
  const sortedFactors = (Object.keys(report.factors) as (keyof CycleReportData['factors'])[])
    .sort((a, b) => (report.factors[a] ?? 1) - (report.factors[b] ?? 1));
  const weakest = sortedFactors[0]!;
  const lostPct = Math.round((1 - (report.factors[weakest] ?? 1)) * 100);
  const factorsText = [
    `Вода ${Math.round(report.factors.water * 100)} %`,
    `Живлення ${Math.round(report.factors.nutrients * 100)} %`,
    `Бур’яни ${Math.round(report.factors.weeds * 100)} %`,
    `Заморозки ${Math.round(report.factors.frost * 100)} %`,
    ...(report.factors.risks === undefined ? [] : [`Ризики −${Math.round((1 - report.factors.risks) * 100)} %`]),
  ].join(' · ');
  const explanation = lostPct > 0
    ? `Найбільше врожаю втрачено через: ${FACTOR_LABELS[weakest]} (−${lostPct} %).`
    : 'Усі чинники врожаю були сприятливими.';
  return {
    report,
    lines: [
      ...(Object.keys(report.costs) as CostCategory[])
        .map((category) => ({ category, label: COST_LABELS[category], amountUah: report.costs[category] })),
      { category: 'REVENUE', label: `Виручка · ${getCrop(report.cropId).name}`, amountUah: revenueUah },
    ],
    costsUah,
    revenueUah,
    profitUah: Number((revenueUah - costsUah).toFixed(2)),
    marginPct: costsUah > 0 ? Number((100 * (revenueUah - costsUah) / costsUah).toFixed(1)) : 0,
    factorsText,
    explanation,
  };
}

export function selectLatestCycleReport(state: WorldStateV40): CycleReportView | null {
  const report = [...state.cycleHistory].sort((a, b) => b.harvestedAtMinute - a.harvestedAtMinute)[0];
  return report ? selectCycleReport(state, report.fieldId, report.cycleNo) : null;
}
