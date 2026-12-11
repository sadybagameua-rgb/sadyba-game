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
import { renderSadybaPeek } from './renderSadybaPeek';
import { renderStorage } from './renderStorage';

export function renderSadybaPanel(
  state: WorldState,
  tab: HospodarstvoTab,
  selectedCropId: FieldCropId,
  sheetState: 'peek' | 'half' | 'full',
  stateV40?: WorldStateV40,
  cropChoiceConfirmed = false,
  selectedFieldId?: string | null,
): string {
  const activeStateV40 = stateV40 ?? migrateToV40(state);
  const activeFieldId = selectedFieldId && activeStateV40.fields.some((field) => field.fieldId === selectedFieldId)
    ? selectedFieldId
    : activeStateV40.fields[0]?.fieldId ?? 'FIELD-01';
  const overview = selectSadybaOverview(state, selectedCropId, activeStateV40, cropChoiceConfirmed, activeFieldId);
  const tabs = sheetState === 'peek' ? '' : renderSegmented({
    label: 'Підвкладки господарства',
    dataAttr: 'data-sadyba-tab',
    items: HOSPODARSTVO_TABS.map((item) => ({
      id: item.id,
      label: item.label,
      href: item.hash,
      active: item.id === tab,
    })),
  });
  const content = sheetState === 'peek'
    ? renderSadybaPeek(overview.loopStep, selectedCropId)
    : tab === 'oglyad'
      ? renderSadybaOverview(overview)
      : tab === 'sklad'
        ? renderStorage(
          selectStorage(state),
          selectInputStorage(activeStateV40, activeFieldId, selectedCropId),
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
    closable: false,
  });
}
