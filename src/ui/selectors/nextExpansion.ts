import { getCrop, getMachine } from '../../data/catalog';
import { selectFieldCatalog } from '../../core/data/fieldCatalog/catalogSelection';
import { createParcelField } from '../../core/fields';
import { fieldRentUah } from '../../core/lease';
import { dateForGameMinute } from '../../core/calendar';
import { parcelMode, quoteParcel } from '../../core/parcels';
import { formatGameDate, formatHa, formatMoney } from '../format';
import type { CropId, WorldStateV40 } from '../../core/types';
import { selectCropForecast } from './cropForecast';

export interface ExpansionOption {
  id: 'SECOND_FIELD' | 'REPEAT_CYCLE' | 'OWN_EQUIPMENT';
  title: string;
  detail: string;
  costUah: number;
  enabled: boolean;
  parcelId: string | null;
  action: 'RENT_PARCEL' | 'RENT_FIELD' | 'NAVIGATE';
  cropId?: CropId;
  sowingDate?: string;
}

export function selectNextExpansion(state: WorldStateV40): ExpansionOption[] {
  const home = state.fields[0];
  if (!home) return [];
  const options: ExpansionOption[] = [];
  const firstCropId = home.cropId ?? home.plannedCropId ?? home.previousCropId;
  const secondCropId: CropId = firstCropId === 'C-08' ? 'C-03' : 'C-08';
  const secondCrop = getCrop(secondCropId);
  const windowClosed = state.calendarDate.slice(5) > secondCrop.sowingWindow.end;
  const sowingDate = `${Number(state.calendarDate.slice(0, 4)) + (windowClosed ? 1 : 0)}-${secondCrop.sowingWindow.start}`;
  const catalog = selectFieldCatalog({ catalog: state.catalog });
  const candidates = catalog
    .filter((parcel) => parcel.oblastId === home.oblastId && ['T1', 'T2', 'T3'].includes(parcel.tier)
      && parcelMode(state, catalog, parcel) === 'free'
      && !state.fields.some((field) => field.fieldId === parcel.id && field.tenure !== 'NONE'))
    .map((parcel) => {
      const rent = quoteParcel(parcel, 'rent');
      if (rent === null) throw new Error('PARCEL_PRICE_NOT_AVAILABLE');
      const field = createParcelField(parcel, 'rented', state.gameMinute, state.seed);
      field.cycle.costs.RENT = rent;
      const previewState = { ...state, fields: [field] };
      const forecast = selectCropForecast(previewState, field.fieldId, secondCropId);
      return { parcel, forecast, rent };
    })
    .sort((a, b) => Number(b.forecast.profitUah > 0) - Number(a.forecast.profitUah > 0) || a.rent - b.rent);
  const best = candidates[0];
  if (best && state.fields.filter((field) => field.tenure !== 'NONE').length < 2) options.push({
    id: 'SECOND_FIELD',
    title: 'Друге поле',
    detail: `${secondCrop.name} · ${windowClosed ? 'вікно цього року минуло; наступне' : 'вікно'} з ${formatGameDate(sowingDate)} · ${formatHa(best.parcel.areaHa)} · оренда ${formatMoney(best.rent)} · прогноз ${best.forecast.profitUah >= 0 ? '+' : ''}${formatMoney(best.forecast.profitUah)}`,
    costUah: best.rent,
    enabled: state.balance.UAH >= best.rent,
    parcelId: best.parcel.id,
    action: 'RENT_PARCEL',
    cropId: secondCropId,
    sowingDate,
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
    detail: `Комплект за ${formatMoney(equipmentCost)} · підрядникам цього циклу: ${formatMoney(contractorSpend)} · окупність ${paybackCycles === null ? 'поки не оцінити' : `≈ ${paybackCycles} циклів на цій площі`}.`,
    costUah: equipmentCost,
    enabled: true,
    parcelId: null,
    action: 'NAVIGATE',
  });
  return options.slice(0, 3);
}
