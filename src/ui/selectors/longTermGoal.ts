import type { WorldStateV40 } from '../../core/types';
import { EQUIPMENT_GOAL_MODELS, goalFacts, isGoalSnoozed } from '../../core/goals';
import { selectFieldCatalog } from '../../core/data/fieldCatalog/catalogSelection';
import { createParcelField } from '../../core/fields';
import { parcelMode, quoteParcel } from '../../core/parcels';
import { getInfrastructure, getMachine, getProcessingRecipe } from '../../data/catalog';
import { selectCropForecast } from './cropForecast';
import { formatMoney, formatHa } from '../format';
import type { TodoItem } from './todo';

export function selectLongTermGoal(state: WorldStateV40): TodoItem | null {
  const goal = goalFacts(state).find((goal) => !goal.complete);
  if (!goal || isGoalSnoozed(state, `goal:${goal.id}`)) return null;
  let title = '';
  let detail = '';
  let route: string | undefined;
  let fieldId: string | undefined;
  let reason: string | null = null;
  if (goal.id === 'equipment') {
    title = 'Власна техніка';
    const owned = EQUIPMENT_GOAL_MODELS.filter((id) => state.machines.some((unit) => unit.modelId === id));
    const cost = EQUIPMENT_GOAL_MODELS.reduce((sum, id) => sum + getMachine(id).priceUah, 0);
    const spent = state.fields.reduce((sum, field) => sum + field.cycle.costs.SERVICES, 0);
    detail = `${owned.length} з 5 · комплект ${formatMoney(cost)} · підрядникам у поточних циклах: ${formatMoney(spent)}. `
      + (spent > 0 ? `Окупність ≈ ${Math.ceil(cost / spent)} таких циклів.` : 'Без витрат підрядникам окупність не оцінити.');
    route = '#/tekhnika/kupivlia';
  } else if (goal.id === 'region') {
    title = 'Друга область';
    const home = state.fields.find((field) => field.tenure !== 'NONE') ?? state.fields[0]!;
    const catalog = selectFieldCatalog({ catalog: state.catalog });
    const candidates = catalog.filter((parcel) => parcel.oblastId !== home.oblastId && parcelMode(state, catalog, parcel) === 'free')
      .map((parcel) => {
        const rent = quoteParcel(parcel, 'rent');
        if (rent === null) throw new Error('PARCEL_PRICE_NOT_AVAILABLE');
        return { parcel, rent };
      }).sort((a, b) => a.rent - b.rent || a.parcel.id.localeCompare(b.parcel.id));
    for (const candidate of candidates) {
      const field = createParcelField(candidate.parcel, 'rented', state.gameMinute, state.seed);
      field.cycle.costs.RENT = candidate.rent;
      const preview = { ...state, fields: [field] };
      const profit = Math.max(...(['C-03', 'C-08'] as const).map((cropId) => selectCropForecast(preview, field.fieldId, cropId).profitUah));
      if (profit <= 0) continue;
      fieldId = candidate.parcel.id;
      detail = `${formatHa(field.areaHa)} · оренда ${formatMoney(candidate.rent)} · позитивний прогноз ${formatMoney(profit)}. Перевірте культури перед орендою.`;
      break;
    }
    if (!fieldId) {
      detail = 'У вільних полів інших областей зараз немає позитивного прогнозу.';
      reason = 'Немає прибуткового варіанта за поточними цінами.';
    }
  } else if (goal.id === 'animals') {
    title = 'Тварини';
    detail = `Пташник ${formatMoney(getInfrastructure('INF-11').priceUah)}. Після будівництва придбайте перших несучок.`;
    route = '#/mapa/hospodarstvo/tvaryny';
  } else {
    title = 'Переробка';
    detail = `Цех ${formatMoney(getProcessingRecipe('PR-01').plantPriceUah)}. Потрібні соя й оператор.`;
    route = '#/mapa/hospodarstvo/pererobka';
  }
  return { id: `goal:${goal.id}`, kind: 'GOAL', title, detail, urgency: 'LATER', dueText: null,
    primary: { label: fieldId ? 'Показати на мапі' : goal.id === 'equipment' ? 'До магазину' : 'Відкрити',
      attr: fieldId ? 'data-goal-map' : '', route, enabled: reason === null, reason,
      nextStep: reason ? { label: 'Перевірте прогноз після зміни ринкових цін.', route: '#/bazar' } : null },
    mapTarget: fieldId ? { fieldId } : { yard: true } };
}
