import { describe, expect, it } from 'vitest';
import { createInitialState } from '../../../core/initialState';
import { selectFields } from '../../selectors/fields';
import { renderPolyaPanel } from './PolyaPanel';

describe('каркас панелі «Поля»', () => {
  it('показує вкладки з правильними hash і активною вкладкою згідно з маршрутом', () => {
    const panel = renderPolyaPanel(createInitialState(), '#/polya/stan');

    expect(panel).toContain('role="tablist"');
    expect(panel).toContain('role="tabpanel"');
    expect(panel).toContain('id="polya-tab-map"');
    expect(panel).toContain('Мапа й сівозміна');
    expect(panel).toContain('data-hash="#/polya"');
    expect(panel).toContain('id="polya-tab-stan"');
    expect(panel).toContain('data-hash="#/polya/stan"');
    expect(panel).toContain('id="polya-tab-roboty"');
    expect(panel).toContain('data-hash="#/polya/roboty"');
    expect(panel).toContain('id="polya-tab-istoriya"');
    expect(panel).toContain('data-hash="#/polya/istoriya"');
    expect(panel).toContain('id="polya-tab-stan"\n              role="tab" aria-controls="polya-tabpanel" aria-selected="true"\n              tabindex="0"');
    expect(panel).toContain('id="polya-tabpanel" role="tabpanel"');
    expect(panel).toContain('aria-selected="false"');
    expect(panel).toContain('Детальний стан поля з’явиться в наступному кроці.');
  });

  it('формує шапку зі значень selectFields, локалізує площу й показує відсутню культуру як тире', () => {
    const state = createInitialState();
    const [field] = selectFields(state);
    if (!field) throw new Error('FIELD_VIEW_MISSING');

    const panel = renderPolyaPanel(state, '#/polya');

    expect(panel).toContain('<h1>Поля</h1>');
    expect(panel).toContain(`<dd>${field.fieldId}</dd>`);
    expect(panel).toContain(`<dd>${new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 2 }).format(field.areaHa)} га</dd>`);
    expect(panel).toContain(`<dd>${field.leased ? 'Орендовано' : 'Не орендовано'}</dd>`);
    expect(panel).toContain('<dd>Під паром</dd>');
    expect(panel).toContain('<dd>—</dd>');
    expect(panel).toContain('Мапа ділянок з’явиться в наступному кроці.');
    expect(panel).not.toContain('кристал');
    expect(panel).not.toContain('GDD');
    expect(panel).not.toContain('°C');
  });

  it('показує культуру та стадію з selectFields для орендованого поля', () => {
    const state = createInitialState();
    state.field.leased = true;
    state.field.cropId = 'C-03';
    state.field.stage = 'GROWING';
    state.field.progressPct = 42;
    const [field] = selectFields(state);
    if (!field) throw new Error('FIELD_VIEW_MISSING');

    const panel = renderPolyaPanel(state, '#/polya');

    expect(panel).toContain(`<dd>${field.fieldId}</dd>`);
    expect(panel).toContain(`<dd>${field.areaHa} га</dd>`);
    expect(panel).toContain(`<dd>${field.leased ? 'Орендовано' : 'Не орендовано'}</dd>`);
    expect(panel).toContain(`<dd>${field.crop?.name}</dd>`);
    expect(panel).toContain('<dd>Росте</dd>');
    expect(panel).not.toContain('42');
    expect(panel).not.toContain('урожай');
  });
});
