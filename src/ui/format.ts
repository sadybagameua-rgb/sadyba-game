const moneyFormatter = new Intl.NumberFormat('uk-UA', {
  style: 'currency',
  currency: 'UAH',
  currencyDisplay: 'narrowSymbol',
  maximumFractionDigits: 0,
});

const oneDecimalFormatter = new Intl.NumberFormat('uk-UA', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

const compactNumberFormatter = new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 2 });
const integerFormatter = new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 0 });
const hudMonths = ['січ.', 'лют.', 'берез.', 'квіт.', 'трав.', 'черв.', 'лип.', 'серп.', 'верес.', 'жовт.', 'листоп.', 'груд.'];

export function formatNumber(value: number, maximumFractionDigits = 2): string {
  if (!Number.isFinite(value)) throw new RangeError('INVALID_DISPLAY_NUMBER');
  return new Intl.NumberFormat('uk-UA', { maximumFractionDigits }).format(value);
}

export function formatPercent(value: number): string { return `${formatNumber(value, 1)} %`; }
export function formatHa(value: number): string { return `${formatNumber(value, 1)} га`; }
export function formatPricePerTon(value: number): string { return `${formatMoney(value)}/т`; }
export function formatDuration(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes < 0) throw new RangeError('INVALID_DURATION');
  const total = Math.ceil(minutes);
  const hours = Math.floor(total / 60);
  const remainder = total % 60;
  return hours === 0 ? `${remainder} хв` : `${hours} год${remainder ? ` ${remainder} хв` : ''}`;
}

export function formatMoney(amount: number): string {
  return moneyFormatter.format(amount);
}

export function formatCompactMoney(amount: number): string {
  if (!Number.isFinite(amount)) throw new RangeError('INVALID_MONEY_AMOUNT');
  if (amount === 0) return '0 ₴';
  const sign = amount < 0 ? '−' : '';
  const absolute = Math.abs(amount);
  if (absolute >= 1_000_000) return `${sign}${compactNumberFormatter.format(absolute / 1_000_000)} млн ₴`;
  if (absolute >= 10_000) return `${sign}${compactNumberFormatter.format(absolute / 1_000)} тис. ₴`;
  return `${sign}${integerFormatter.format(absolute)} ₴`;
}

export function formatTons(tons: number): string {
  return `${oneDecimalFormatter.format(tons)} т`;
}

export function formatCompactTons(tons: number): string {
  if (!Number.isFinite(tons)) throw new RangeError('INVALID_TONNAGE');
  if (tons === 0) return '0 т';
  const value = Math.abs(tons) >= 1_000 ? integerFormatter.format(tons) : oneDecimalFormatter.format(tons);
  return `${value} т`;
}

export function formatLiters(liters: number): string {
  return `${oneDecimalFormatter.format(liters)} л`;
}

export function formatCompactLiters(liters: number): string {
  if (!Number.isFinite(liters)) throw new RangeError('INVALID_LITER_AMOUNT');
  const absolute = Math.abs(liters);
  if (absolute >= 10_000) return `${compactNumberFormatter.format(liters / 1_000)} тис. л`;
  return `${integerFormatter.format(liters)} л`;
}

export function formatHudDate(date: string, minuteOfDay: number): string {
  const [year, month, day] = date.split('-').map(Number);
  const normalized = new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1) + minuteOfDay * 60_000);
  const monthLabel = hudMonths[normalized.getUTCMonth()];
  if (!monthLabel) throw new RangeError('INVALID_GAME_DATE');
  const time = new Intl.DateTimeFormat('uk-UA', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'UTC',
  }).format(normalized);
  return `${normalized.getUTCDate()} ${monthLabel} · ${time}`;
}

export function formatGameDate(date: string, referenceDate?: string): string {
  const [year, month, day] = date.split('-').map(Number);
  const normalized = new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1));
  if (!Number.isFinite(normalized.getTime())) throw new RangeError('INVALID_GAME_DATE');
  return new Intl.DateTimeFormat('uk-UA', {
    day: 'numeric',
    month: 'long',
    year: referenceDate?.slice(0, 4) === date.slice(0, 4) ? undefined : 'numeric',
    timeZone: 'UTC',
  }).format(normalized);
}

export function formatFieldCount(count: number): string {
  const lastTwo = count % 100;
  const last = count % 10;
  const noun = lastTwo >= 11 && lastTwo <= 14 ? 'полів'
    : last === 1 ? 'поле'
      : last >= 2 && last <= 4 ? 'поля' : 'полів';
  return `${count} ${noun}`;
}

export function formatGameDateTime(date: string, minuteOfDay: number): string {
  const [year, month, day] = date.split('-').map(Number);
  const normalized = new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1) + minuteOfDay * 60_000);
  const dateText = new Intl.DateTimeFormat('uk-UA', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(normalized);
  const timeText = new Intl.DateTimeFormat('uk-UA', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'UTC',
  }).format(normalized);
  return `${dateText} · ${timeText}`;
}
