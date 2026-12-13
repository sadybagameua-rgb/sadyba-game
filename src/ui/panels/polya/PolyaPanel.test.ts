import { describe, expect, it } from 'vitest';
import { assumptions } from '../../../core/config';
import { executeCommand } from '../../../core/engine';
import { createInitialState } from '../../../core/initialState';
import { createInitialStateV40 } from '../../../core/initialStateV40';
import type { Command, WorldState } from '../../../core/types';
import { getCrop } from '../../../data/catalog';
import { fieldRentUahFor } from '../../../core/lease';
import { operationDurationMinutes } from '../../../core/operations';
import { formatGameDateTime, formatMoney } from '../../format';
import { selectFields } from '../../selectors/fields';
import { renderPolyaPanel, renderPolyaStage } from './PolyaPanel';

function run(state: WorldState, command: Command): WorldState {
  const result = executeCommand(state, command);
  if (!result.ok) throw new Error(result.code);
  return result.state;
}

function advance(state: WorldState, minutes: number): WorldState {
  return run(state, {
    commandKey: `POLYA-PANEL-TIME-${state.gameMinute}`,
    commandType: 'ADVANCE_TIME',
    payload: { minutes },
    issuedAtGameMinute: state.gameMinute,
  });
}

function rentField(state: WorldState): WorldState {
  return run(state, {
    commandKey: 'POLYA-PANEL-RENT',
    commandType: 'RENT_FIELD',
    payload: { fieldId: 'FIELD-01' },
    issuedAtGameMinute: state.gameMinute,
  });
}

function analyzeField(state: WorldState): WorldState {
  return run(state, {
    commandKey: 'POLYA-PANEL-ANALYZE',
    commandType: 'ANALYZE_SOIL',
    payload: { fieldId: 'FIELD-01' },
    issuedAtGameMinute: state.gameMinute,
  });
}

function analyzedField(): WorldState {
  return advance(
    analyzeField(rentField(createInitialState())),
    assumptions.soilSamplingDurationGameMinutes,
  );
}

function growingField(): WorldState {
  let state = analyzedField();

  for (let day = 0; state.calendarDate < '2026-03-05' || state.weather === 'RAIN' || state.field.moisturePct > 85; day += 1) {
    if (day > 100) throw new Error('SOWING_WINDOW_FIXTURE_DID_NOT_OPEN');
    state = advance(state, 24 * 60);
  }

  state = run(state, {
    commandKey: 'POLYA-PANEL-SOW',
    commandType: 'SOW_CROP',
    payload: { fieldId: 'FIELD-01', cropId: 'C-03' },
    issuedAtGameMinute: state.gameMinute,
  });
  state = advance(state, operationDurationMinutes('SOW', state.field.areaHa, 'CONTRACTOR'));
  for (let step = 0; state.field.stage !== 'GROWING' || state.field.progressPct <= 0; step += 1) {
    if (step > 300) throw new Error('GROWING_FIELD_FIXTURE_DID_NOT_PROGRESS');
    state = advance(state, 15);
  }
  return state;
}

function readyField(): WorldState {
  let state = growingField();
  for (let day = 0; state.field.stage !== 'READY' || state.calendarDate < '2026-07-15' || state.weather === 'RAIN'; day += 1) {
    if (day > 160) throw new Error('HARVEST_WINDOW_FIXTURE_DID_NOT_OPEN');
    state = advance(state, 24 * 60);
  }
  return state;
}

describe('каркас панелі «Поля»', () => {
  it('показує перемикач для кількох полів v40', () => {
    const state = createInitialState();
    const stateV40 = createInitialStateV40();
    const secondField = {
      ...stateV40.fields[0]!,
      fieldId: 'UA-32-F0123',
      areaHa: 37,
      tenure: 'LEASED' as const,
      leaseUntilMinute: 1440,
    };
    stateV40.fields.push(secondField);
    const panel = renderPolyaPanel(state, '#/polya', secondField.fieldId, { stateV40 });

    expect(panel).toContain('data-field-choice');
    expect(panel).toContain('value="FIELD-01"');
    expect(panel).toContain('value="UA-32-F0123" selected');
    expect(panel).toContain('Поле 2 · 37 га · орендовано до');
    expect(panel).toContain('<span class="polya-summary-chip">Орендовано</span>');
    stateV40.fields[1] = { ...secondField, tenure: 'OWNED' };
    const ownedPanel = renderPolyaPanel(state, '#/polya', secondField.fieldId, { stateV40 });
    expect(ownedPanel).toContain('<span class="polya-summary-chip">У власності</span>');
  });

  it('показує вкладки з правильними hash і активною вкладкою згідно з маршрутом', () => {
    const panel = renderPolyaPanel(createInitialState(), '#/polya/stan');

    expect(panel).toContain('role="tablist"');
    expect(panel).toContain('role="tabpanel"');
    expect(panel).toContain('id="polya-tab-map"');
    expect(panel).toContain('Сівозміна');
    expect(panel).not.toContain('Мапа й сівозміна');
    expect(panel).toContain('data-hash="#/polya"');
    expect(panel).toContain('id="polya-tab-stan"');
    expect(panel).toContain('data-hash="#/polya/stan"');
    expect(panel).toContain('id="polya-tab-roboty"');
    expect(panel).toContain('data-hash="#/polya/roboty"');
    expect(panel).toContain('id="polya-tab-istoriya"');
    expect(panel).toContain('data-hash="#/polya/istoriya"');
    expect(panel).toContain('id="polya-tab-stan"');
    expect(panel).toContain('aria-controls="polya-tabpanel"');
    expect(panel).toContain('tabindex="0"');
    expect(panel).toContain('id="polya-tabpanel" role="tabpanel"');
    expect(panel).toContain('aria-selected="false"');
    expect(panel).toContain('polya-state-content');
  });

  it('формує шапку зі значень selectFields, локалізує площу й показує відсутню культуру як тире', () => {
    const state = createInitialState();
    const [field] = selectFields(state);
    if (!field) throw new Error('FIELD_VIEW_MISSING');

    const panel = renderPolyaPanel(state, '#/polya');

    expect(panel).toContain('<h2 id="polya-title">Поля</h2>');
    expect(panel).toContain(field.fieldId);
    expect(panel).toContain(`${new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 2 }).format(field.areaHa)} га`);
    expect(panel).toContain(field.leased ? 'орендовано' : 'не орендовано');
    expect(panel).toContain('Під паром');
    expect(panel).toContain('—');
    expect(panel).toContain('<details class="polya-assumption">');
    const stage = renderPolyaStage(state, field.fieldId);
    expect(stage).toContain('role="listbox" aria-label="Схематична мапа полів"');
    expect(stage).toContain('preserveAspectRatio="xMidYMid meet"');
    expect(stage).toContain('role="option" aria-label="Поле старту · 20 га · —" aria-selected="true"');
    expect(stage).toContain('<span class="polya-field-label">Поле старту · 20 га · —</span>');
    expect(stage).toContain('class="polya-rotation-strip"');
    expect(panel).toContain('не орендовано');
    expect(stage).toContain('disabled aria-disabled="true" aria-describedby="field-machines-reason">Техніка на полі (0)');
    expect(stage).toContain('На цьому полі зараз немає техніки.');
    expect(panel).toContain('<span>—</span><span class="polya-rotation-arrow" aria-hidden="true">→</span><span>—</span>');
    expect(panel).toContain('title="буде після правила сівозміни в ядрі"');
    expect(panel).toContain('aria-label="Не визначено: буде після правила сівозміни в ядрі"');
    expect(panel).not.toContain('кристал');
    expect(panel).not.toContain('GDD');
    expect(panel).not.toContain('°C');
  });

  it('показує початковий стан до оренди й ховає непроаналізовані показники', () => {
    const state = createInitialState();
    const panel = renderPolyaPanel(state, '#/polya/stan', 'FIELD-01');

    expect(panel).toContain('До оренди');
    expect(panel).toContain('<dt>Статус оренди</dt>\n      <dd>Не орендовано</dd>');
    expect(panel).toContain(`<dt>Оренда за рік</dt>\n      <dd>${formatMoney(fieldRentUahFor(state.field.areaHa, state.catalog.startOblastId))}</dd>`);
    expect(panel).toContain('<dt>Аналіз ґрунту</dt>\n      <dd>Не проведено</dd>');
    expect(panel).toContain('<dt>Гумус</dt>\n      <dd>—</dd>');
    expect(panel).toContain('<dt>N</dt>\n      <dd>—</dd>');
    expect(panel).toContain('<dt>Культура</dt>\n      <dd>—</dd>');
    expect(panel).toContain('<dt>Погода сьогодні</dt>');
    expect(panel).toContain('<dt>Вологість</dt>\n      <dd>—</dd>');
    expect(panel).toContain('<dt>Прогноз урожаю</dt><dd>—</dd>');
    expect(panel).toContain('Прогноз урожаю з’явиться після сівби.');
    expect(panel).not.toContain('ASSUMPTION');
    expect(panel).not.toContain('Посіяти');
    expect(panel).not.toContain('Зібрати');
    expect(panel).not.toContain('Витрати');
  });

  it('показує орендоване поле до завершення аналізу з тире для даних ґрунту', () => {
    const state = rentField(createInitialState());
    const panel = renderPolyaPanel(state, '#/polya/stan', 'FIELD-01');

    expect(panel).toContain('До аналізу');
    expect(panel).toContain('<dt>Статус оренди</dt>\n      <dd>Орендовано</dd>');
    expect(panel).toContain('<dt>Аналіз ґрунту</dt>\n      <dd>Не проведено</dd>');
    expect(panel).toContain('<dt>Вологість</dt>\n      <dd>—</dd>');
    expect(panel).toContain('<dt>P</dt>\n      <dd>—</dd>');
  });

  it('показує виміряні показники після завершення аналізу', () => {
    const state = analyzedField();
    const panel = renderPolyaPanel(state, '#/polya/stan', 'FIELD-01');

    expect(panel).toContain('Ґрунт проаналізовано');
    expect(panel).toContain('<dt>Аналіз ґрунту</dt>\n      <dd>Проведено</dd>');
    expect(panel).toContain(`<dt>Гумус</dt>\n      <dd>${new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 2 }).format(state.field.humusPct)} %</dd>`);
    expect(panel).toContain(`<dt>N</dt>\n      <dd>${state.field.npk.n}</dd>`);
    expect(panel).toContain(`<dt>P</dt>\n      <dd>${state.field.npk.p}</dd>`);
    expect(panel).toContain(`<dt>K</dt>\n      <dd>${state.field.npk.k}</dd>`);
  });

  it('показує культуру та стадію з selectFields для орендованого поля', () => {
    const state = growingField();
    const [field] = selectFields(state);
    if (!field) throw new Error('FIELD_VIEW_MISSING');

    expect(field.progressPct).toBeGreaterThan(0);
    const panel = renderPolyaPanel(state, '#/polya');

    expect(panel).toContain(field.fieldId);
    expect(panel).toContain(`${field.areaHa} га`);
    expect(panel).toContain(field.leased ? 'Орендовано' : 'Не орендовано');
    expect(panel).toContain(field.crop?.name);
    const stage = renderPolyaStage(state, field.fieldId);
    expect(stage).toContain(`stage-growing is-selected`);
    expect(stage).toContain(`aria-label="Поле старту · ${field.areaHa} га · ${field.crop?.name}"`);
    expect(stage).toContain(`<span class="polya-field-label">Поле старту · ${field.areaHa} га · ${field.crop?.name}</span>`);
    expect(panel).toContain(`<span>—</span><span class="polya-rotation-arrow" aria-hidden="true">→</span><span>${field.crop?.name}</span>`);
    expect(panel).not.toContain('урожай');

    const statePanel = renderPolyaPanel(state, '#/polya/stan', 'FIELD-01');
    const crop = getCrop('C-03');
    expect(statePanel).toContain('<dd>Росте</dd>');
    expect(statePanel).toContain(`<dt>Прогрес</dt>\n      <dd>${new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 2 }).format(field.progressPct)} %</dd>`);
    expect(statePanel).toContain(`<dt>Орієнтовна готовність</dt>\n      <dd>${formatGameDateTime(state.calendarDate, state.gameMinute % 1440 + field.growthRemainingMinutes)}</dd>`);
    expect(statePanel).toContain('<dt>Вікно сівби</dt>\n      <dd>05.03 — 20.04</dd>');
    expect(statePanel).toContain(`<dt>Вікно жнив</dt>\n      <dd>15.07 — 20.08</dd>`);
    expect(statePanel).toContain(`<dt>Норма висіву</dt>\n      <dd>${crop.seedRateKgPerHa} кг/га</dd>`);
    expect(statePanel).toContain(`<dt>Ринкова ціна сьогодні</dt>\n      <dd>${formatMoney(field.crop!.marketPriceUahPerTon)} / т</dd>`);
    expect(statePanel).toContain(`<dt>Цільова вологість</dt>\n      <dd>${crop.targetMoisturePct} %</dd>`);
    expect(statePanel).toContain(`<dt>Зберігання</dt>\n      <dd>${crop.storageMonths} міс.</dd>`);
    expect(statePanel).not.toContain('ASSUMPTION');
    expect(statePanel).not.toMatch(/Прогноз урожаю[\s\S]{0,80}>\s*\d/);
  });

  it('після збирання показує порожній стан культури без числового прогнозу', () => {
    let state = readyField();
    state = run(state, {
      commandKey: 'POLYA-PANEL-HARVEST',
      commandType: 'HARVEST_FIELD',
      payload: { fieldId: 'FIELD-01' },
      issuedAtGameMinute: state.gameMinute,
    });
    state = advance(state, operationDurationMinutes('HARVEST', state.field.areaHa, 'CONTRACTOR'));
    const [field] = selectFields(state);
    if (!field) throw new Error('FIELD_VIEW_MISSING');

    const panel = renderPolyaPanel(state, '#/polya', field.fieldId);
    const statePanel = renderPolyaPanel(state, '#/polya/stan', field.fieldId);

    expect(field.previousCropId).toBe('C-03');
    expect(field.crop).toBeNull();
    expect(panel).toContain('<span>Ярий ячмінь</span><span class="polya-rotation-arrow" aria-hidden="true">→</span><span>—</span>');
    expect(panel).toContain('aria-label="Не визначено: буде після правила сівозміни в ядрі">—</span>');
    expect(panel).not.toMatch(/Вплив на врожай<\/span>\s*<p>\s*<span[^>]*>\s*\d/);
    expect(statePanel).toContain('<dt>Культура</dt>\n      <dd>—</dd>');
    expect(statePanel).toContain('<dt>Вікно сівби</dt>\n      <dd>—</dd>');
    expect(statePanel).toContain('<dt>Прогноз урожаю</dt><dd>—</dd>');
    expect(statePanel).not.toMatch(/Прогноз урожаю[\s\S]{0,80}>\s*\d/);
  });
});
