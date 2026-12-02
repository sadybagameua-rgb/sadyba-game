import type { WorldState } from '../core/types';
import { APP_SECTIONS, getSectionFromHash } from './router';

function formatGameClock(gameMinute: number): string {
  const minuteOfDay = gameMinute % 1440;
  return `${String(Math.floor(minuteOfDay / 60)).padStart(2, '0')}:${String(minuteOfDay % 60).padStart(2, '0')}`;
}

function formatGameDate(calendarDate: string): string {
  return new Intl.DateTimeFormat('uk-UA', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${calendarDate}T12:00:00Z`));
}

export function renderAppShell(state: WorldState, gameScreen: string): string {
  const activeSection = getSectionFromHash(window.location.hash);
  const section = APP_SECTIONS.find((item) => item.id === activeSection);
  const gameContent = activeSection === 'dvir'
    ? gameScreen
    : `<main class="section-placeholder"><p class="eyebrow">РОЗДІЛ</p><h1>${section?.label ?? 'Двір'}</h1><p>Панель розділу буде додана пізніше.</p></main>`;
  const date = formatGameDate(state.calendarDate);
  const money = new Intl.NumberFormat('uk-UA', {
    style: 'currency',
    currency: 'UAH',
    maximumFractionDigits: 0,
  }).format(state.balance.UAH);

  return `
    <div class="app-shell">
      <header class="app-hud">
        <a class="app-brand" href="#/dvir" aria-label="САДИБА — Двір">САДИБА</a>
        <div class="app-hud-stats">
          <div class="app-hud-stat">
            <span>ДАТА ГРИ</span>
            <strong>${date} · <time data-hud-clock>${formatGameClock(state.gameMinute)}</time></strong>
          </div>
          <div class="app-hud-stat">
            <span>ГРОШІ</span>
            <strong data-hud-money>${money}</strong>
          </div>
        </div>
      </header>
      <div class="app-content">${gameContent}</div>
      <nav class="bottom-nav" aria-label="Розділи гри">
        <div class="bottom-nav-track">
          ${APP_SECTIONS.map(({ id, label }) => `
            <button type="button" class="nav-button${id === activeSection ? ' active' : ''}"
              data-route="${id}"${id === activeSection ? ' aria-current="page"' : ''}>${label}</button>
          `).join('')}
        </div>
      </nav>
    </div>
  `;
}
