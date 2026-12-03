export function messageForCode(code: string): string {
  const messages: Record<string, string> = {
    FIELD_ALREADY_RENTED: 'Це поле вже орендоване.',
    FIELD_NOT_RENTED: 'Спочатку орендуйте поле.',
    SOIL_NOT_ANALYZED: 'Спочатку завершіть аналіз ґрунту.',
    SOIL_ALREADY_ANALYZED: 'Ґрунт уже проаналізовано.',
    FIELD_NOT_AVAILABLE: 'Поле зараз недоступне для сівби.',
    NO_CROP: 'На полі немає культури для збирання.',
    INSUFFICIENT_FUEL_STOCK: 'Недостатньо дизельного пального на складі.',
    ACTIVE_TASK_EXISTS: 'Спочатку завершіть поточну роботу.',
    OUTSIDE_SOWING_WINDOW: 'Зараз поза календарним вікном сівби для цієї культури.',
    OUTSIDE_HARVEST_WINDOW: 'Зараз поза календарним вікном збирання.',
    WEATHER_BLOCKED: 'Погодні умови поки не дозволяють виїзд у поле.',
    CROP_NOT_READY: 'Культура ще росте. Стежте за прогресом у журналі.',
    BATCH_RESERVED: 'Частину цієї партії вже зарезервовано для рейсу.',
    INVALID_QUANTITY: 'Некоректна кількість для продажу.',
    INSUFFICIENT_FUNDS: 'Недостатньо коштів для цієї дії.',
    GAME_PAUSED: 'Зніміть паузу, щоб продовжити.',
    ROUTE_LOCKED: 'Спочатку відкрийте потрібний рівень розвитку та регіон.',
    FREIGHT_TRUCK_REQUIRED: 'Для цього рейсу потрібна справна вантажівка M-22.',
    DRIVER_REQUIRED: 'Найміть водія вантажного транспорту S-04.',
    TRUCK_PAYLOAD_EXCEEDED: 'Кількість вантажу перевищує місткість вантажівки.',
    DELIVERY_MILESTONE_REQUIRED: 'Спершу доставте потрібний обсяг продукції.',
    INVALID_DEVELOPMENT_STAGE: 'Перехід доступний лише на наступний рівень.',
  };
  return messages[code] ?? `Дію не виконано (${code}).`;
}
