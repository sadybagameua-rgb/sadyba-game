import type { WorldState, WorldStateV40 } from '../../../core/types';
import { migrateToV40 } from '../../../core/saveV40Migration';
import type { FieldCropId } from '../../fieldConstants';
import { renderSegmented, renderSheet } from '../../components';
import { HOSPODARSTVO_TABS, type HospodarstvoTab } from '../../router';
import { selectAnimals, selectDevelopment, selectProcessing, selectSadybaOverview, selectStorage } from '../../selectors/sadyba';
import { selectInputStorage } from '../../selectors/inputStorage';
import { renderAnimals } from './renderAnimals';
import { renderDevelopment } from './renderDevelopment';
import { renderProcessing } from './renderProcessing';
import { renderSadybaOverview } from './renderSadybaOverview';
import { renderStorage } from './renderStorage';
import type { TodoItem } from '../../selectors/todo';
import { renderTodoList } from '../../components/TodoList';

export function renderHospodarstvoPanel(
  state: WorldState,
  tab: HospodarstvoTab,
  selectedCropId: FieldCropId,
  sheetState: 'half' | 'full',
  stateV40?: WorldStateV40,
  cropChoiceConfirmed = false,
  selectedFieldId?: string | null,
  todos: readonly TodoItem[] = [],
  sitesHtml?: string,
): string {
  const activeStateV40 = stateV40 ?? migrateToV40(state);
  const activeFieldId = selectedFieldId && activeStateV40.fields.some((field) => field.fieldId === selectedFieldId)
    ? selectedFieldId
    : activeStateV40.fields[0]?.fieldId ?? 'FIELD-01';
  const overview = selectSadybaOverview(state, selectedCropId, activeStateV40, cropChoiceConfirmed, activeFieldId);
  const tabs = renderSegmented({
    label: 'Підвкладки господарства',
    dataAttr: 'data-sadyba-tab',
    items: HOSPODARSTVO_TABS.map((item) => ({
      id: item.id,
      label: item.label,
      href: item.hash,
      active: item.id === tab,
    })),
  });
  const content = tab === 'spravy' ? `<section><h2>Справи</h2>${renderTodoList(todos)}<a class="ui-button ui-button--secondary" href="#/mapa/hospodarstvo/kalendar">Календар</a></section>`
    : tab === 'kalendar' ? '<div data-farm-calendar aria-busy="true">Завантаження календаря…</div>'
    : tab === 'groshi' ? '<div data-finance-panel aria-busy="true">Завантаження грошей…</div>' : tab === 'oglyad'
      ? renderSadybaOverview(overview, todos)
      : tab === 'sklad'
        ? renderStorage(
          selectStorage(state),
          selectInputStorage(activeStateV40, activeFieldId, selectedCropId),
          sitesHtml,
        )
        : tab === 'tvaryny'
          ? renderAnimals(selectAnimals(state))
          : tab === 'pererobka'
            ? renderProcessing(selectProcessing(state))
            : renderDevelopment(selectDevelopment(state));
  return renderSheet({
    id: 'hospodarstvo',
    title: 'Господарство',
    titleId: 'hospodarstvo-title',
    state: sheetState,
    size: 'narrow',
    tabs,
    content,
    closable: true,
  });
}
