import type { WorldState, WorldStateV40 } from '../../../core/types';
import type { FieldCropId } from '../../fieldConstants';
import { renderSegmented, renderSheet } from '../../components';
import { SADYBA_TABS, type SadybaTab } from '../../router';
import { selectAnimals, selectDevelopment, selectProcessing, selectSadybaOverview, selectStorage } from '../../selectors/sadyba';
import { renderAnimals } from './renderAnimals';
import { renderDevelopment } from './renderDevelopment';
import { renderProcessing } from './renderProcessing';
import { renderSadybaOverview } from './renderSadybaOverview';
import { renderSadybaPeek } from './renderSadybaPeek';
import { renderStorage } from './renderStorage';

export function renderSadybaPanel(
  state: WorldState,
  tab: SadybaTab,
  selectedCropId: FieldCropId,
  sheetState: 'peek' | 'half' | 'full',
  stateV40?: WorldStateV40,
  cropChoiceConfirmed = false,
): string {
  const overview = selectSadybaOverview(state, selectedCropId, stateV40, cropChoiceConfirmed);
  const tabs = sheetState === 'peek' ? '' : renderSegmented({
    label: 'Підвкладки садиби',
    dataAttr: 'data-sadyba-tab',
    items: SADYBA_TABS.map((item) => ({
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
        ? renderStorage(selectStorage(state))
        : tab === 'tvaryny'
          ? renderAnimals(selectAnimals(state))
          : tab === 'pererobka'
            ? renderProcessing(selectProcessing(state))
            : renderDevelopment(selectDevelopment(state));
  return renderSheet({
    id: 'sadyba',
    title: 'Садиба',
    titleId: 'sadyba-title',
    state: sheetState,
    size: 'narrow',
    tabs,
    content,
    closable: false,
  });
}
