const moneyFormatter = new Intl.NumberFormat('uk-UA', {
  style: 'currency',
  currency: 'UAH',
  maximumFractionDigits: 0,
});

const oneDecimalFormatter = new Intl.NumberFormat('uk-UA', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

export function formatMoney(amount: number): string {
  return moneyFormatter.format(amount);
}

export function formatTons(tons: number): string {
  return `${oneDecimalFormatter.format(tons)} т`;
}

export function formatLiters(liters: number): string {
  return `${oneDecimalFormatter.format(liters)} л`;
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
