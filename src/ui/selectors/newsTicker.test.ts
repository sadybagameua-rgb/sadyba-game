import { describe, expect, it } from 'vitest';
import { createInitialState } from '../../core/initialState';
import { selectNewsTicker } from './newsTicker';

describe('селектор стрічки новин', () => {
  it('повертає до ліміту останніх коректних записів від найновішого до найстарішого', () => {
    const state = createInitialState();
    state.eventLog = [
      '2026-03-01 08:00 — Перша подія',
      'Господарство створено: Лісостеп, 1 березня 2026 року.',
      '2026-02-30 09:30 — Некоректна дата',
      '2026-03-02 09:30 — Друга подія',
      '2026-03-02 25:30 — Некоректний час',
      '2026-03-03 10:45 — Третя подія',
    ];
    expect(selectNewsTicker(state, 2)).toEqual([
      { date: '2026-03-03', time: '10:45', text: 'Третя подія' },
      { date: '2026-03-02', time: '09:30', text: 'Друга подія' },
    ]);
    expect(selectNewsTicker(state, 5)).toEqual([
      { date: '2026-03-03', time: '10:45', text: 'Третя подія' },
      { date: '2026-03-02', time: '09:30', text: 'Друга подія' },
      { date: '', time: '', text: 'Господарство створено: Лісостеп, 1 березня 2026 року.' },
      { date: '2026-03-01', time: '08:00', text: 'Перша подія' },
    ]);
  });

  it('повертає порожній список для порожнього журналу або некоректного ліміту', () => {
    const state = createInitialState();
    state.eventLog = ['2026-02-30 09:30 — Некоректна дата', '2026-03-01 25:30 — Некоректний час'];
    expect(selectNewsTicker(state, 3)).toEqual([]);
    expect(selectNewsTicker(state, 0)).toEqual([]);
  });

  it('показує зрозумілий опис замість кодів задач, культур і ділянок', () => {
    const state = createInitialState();
    state.eventLog = [
      '2026-03-01 08:00 — Завдання завершено: SOIL_ANALYSIS.',
      'Поле FIELD-01 орендовано на рік.',
      '2026-03-01 09:00 — Посіяно C-08 з партії BATCH-10-C-08.',
    ];

    expect(selectNewsTicker(state, 3).map((event) => event.text)).toEqual([
      'Посіяно сою з партії урожаю.',
      'Стартове поле орендовано на рік.',
      'Аналіз ґрунту завершено.',
    ]);
  });

  it('показує дати всередині старих подій у людському форматі', () => {
    const state = createInitialState();
    state.eventLog = ['2026-09-08 09:00 — Навчання завершиться 2026-09-15.'];
    expect(selectNewsTicker(state, 1)).toEqual([
      { date: '2026-09-08', time: '09:00', text: 'Навчання завершиться 15 вересня 2026.' },
    ]);
  });

  it('не показує службові підтвердження вибору та закриття поради зі старого журналу', () => {
    const state = createInitialState();
    state.eventLog = [
      '2026-03-01 08:00 — Пораду агронома закрито.',
      '2026-03-01 08:01 — Обрано культуру: Соя.',
      '2026-03-01 08:02 — Роботу розпочато.',
    ];
    expect(selectNewsTicker(state, 10).map((event) => event.text)).toEqual(['Роботу розпочато.']);
  });
});
