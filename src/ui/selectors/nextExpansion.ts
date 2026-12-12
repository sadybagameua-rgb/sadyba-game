import { getCrop, getMachine } from '../../data/catalog';
import { selectFieldCatalog } from '../../core/data/fieldCatalog/catalogSelection';
import { createParcelField } from '../../core/fields';
import { fieldRentUah } from '../../core/lease';
import { dateForGameMinute } from '../../core/calendar';
import { fieldOblasts } from '../../data/fields/schema';
import { formatGameDate } from '../format';
import type { WorldStateV40 } from '../../core/types';
import { selectCropForecast } from './cropForecast';

export interface ExpansionOption {
  id: 'SECOND_FIELD' | 'REPEAT_CYCLE' | 'OWN_EQUIPMENT';
  title: string;
  detail: string;
  costUah: number;
  enabled: boolean;
  parcelId: string | null;
  action: 'RENT_PARCEL' | 'RENT_FIELD' | 'NAVIGATE';
}

export function selectNextExpansion(state: WorldStateV40): ExpansionOption[] {
  const home = state.fields[0];
  if (!home) return [];
  const options: ExpansionOption[] = [];
  const candidates = selectFieldCatalog({ catalog: state.catalog })
    .filter((parcel) => parcel.oblastId === home.oblastId && ['T1', 'T2', 'T3'].includes(parcel.tier) && parcel.mode === 'free')
    .map((parcel) => {
      const field = createParcelField(parcel, 'rented', state.gameMinute, state.seed);
      const previewState = { ...state, fields: [field] };
      const forecast = selectCropForecast(previewState, field.fieldId, 'C-08');
      const rate = fieldOblasts.find((oblast) => oblast.id === field.oblastId)?.rent.value ?? 0;
      return { parcel, forecast, rent: Math.round(rate * field.areaHa) };
    })
    .filter((candidate) => candidate.forecast.profitUah > 0)
    .sort((a, b) => a.rent - b.rent);
  const best = candidates[0];
  if (best) options.push({
    id: 'SECOND_FIELD',
    title: 'Друге поле',
    detail: `${best.parcel.id} · ${best.parcel.areaHa} га · оренда ${best.rent.toLocaleString('uk-UA')} ₴ · прогноз сої +${best.forecast.profitUah.toLocaleString('uk-UA')} ₴`,
    costUah: best.rent,
    enabled: state.balance.UAH >= best.rent,
    parcelId: best.parcel.id,
    action: 'RENT_PARCEL',
  });
  const crop = getCrop('C-08');
  const monthDay = state.calendarDate.slice(5);
  const nextSowingDate = monthDay < crop.sowingWindow.start
    ? `${state.calendarDate.slice(0, 4)}-${crop.sowingWindow.start}`
    : monthDay <= crop.sowingWindow.end
      ? state.calendarDate
      : `${Number(state.calendarDate.slice(0, 4)) + 1}-${crop.sowingWindow.start}`;
  const repeatRent = home.tenure === 'NONE'
    || (home.tenure === 'LEASED' && home.leaseUntilMinute !== null
      && home.leaseUntilMinute - state.gameMinute <= 30 * 1440);
  const repeatCost = repeatRent ? fieldRentUah(home) : 0;
  const leaseDate = home.leaseUntilMinute === null ? null : dateForGameMinute(home.leaseUntilMinute);
  options.push({
    id: 'REPEAT_CYCLE',
    title: 'Засіяти поле знову',
    detail: repeatRent
      ? `${leaseDate ? `Оренда спливає ${formatGameDate(leaseDate)}. ` : ''}Продовжіть її перед наступною сівбою ${formatGameDate(nextSowingDate)}.`
      : `Найближче вікно сої: ${formatGameDate(nextSowingDate)}.`,
    costUah: repeatCost,
    enabled: !repeatRent || state.balance.UAH >= repeatCost,
    parcelId: null,
    action: repeatRent ? 'RENT_FIELD' : 'NAVIGATE',
  });
  const equipmentIds = ['M-03', 'M-14', 'M-15', 'M-17', 'M-18'] as const;
  const equipmentCost = equipmentIds.reduce((sum, id) => sum + getMachine(id).priceUah, 0);
  const contractorSpend = home.cycle.costs.SERVICES;
  const paybackCycles = contractorSpend > 0 ? Math.ceil(equipmentCost / contractorSpend) : null;
  options.push({
    id: 'OWN_EQUIPMENT',
    title: 'Власна техніка',
    detail: `Комплект за ${equipmentCost.toLocaleString('uk-UA')} ₴ · підрядникам цього циклу: ${contractorSpend.toLocaleString('uk-UA')} ₴ · окупність ${paybackCycles === null ? 'поки не оцінити' : `≈ ${paybackCycles} циклів на цій площі`}.`,
    costUah: equipmentCost,
    enabled: true,
    parcelId: null,
    action: 'NAVIGATE',
  });
  return options.slice(0, 3);
}
