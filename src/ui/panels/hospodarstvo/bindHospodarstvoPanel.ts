import type { Command, CommandV40, WorldState, WorldStateV40 } from '../../../core/types';
import { migrateToV40 } from '../../../core/saveV40Migration';
import type { FieldCropId } from '../../fieldConstants';
import type { LoopStepView } from '../../selectors/loopStep';
import { selectInputStorage } from '../../selectors/inputStorage';

export function bindHospodarstvoPanel(options: {
  root: HTMLElement;
  state: WorldState;
  loopStep: LoopStepView;
  selectedCropId: FieldCropId;
  selectedFieldId?: string | null;
  stateV40?: WorldStateV40;
  issue: (command: Command | CommandV40) => boolean;
  onConfirmCrop: () => void;
  onCropChange: (cropId: FieldCropId) => void;
  onOpenCropForecast?: (fieldId: string) => void;
  onOpenCycleSummary?: (fieldId: string) => void;
  onExpansionRented?: (fieldId: string) => void;
}): void {
  const { root, state, issue } = options;
  const stateV40 = options.stateV40 ?? migrateToV40(state);
  const fieldId = options.selectedFieldId ?? 'FIELD-01';
  root.addEventListener('change', (event) => {
    if (!(event.target instanceof HTMLSelectElement) || !event.target.matches('[data-crop-choice]')) return;
    if (event.target.value === 'C-03' || event.target.value === 'C-08') options.onCropChange(event.target.value);
  });
  root.addEventListener('click', (event) => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest<HTMLButtonElement>('[data-action="goal"], [data-loop-skip-soil], [data-loop-alternative], [data-loop-focus-crop], [data-open-crop-forecast], [data-cycle-summary], [data-buy-input], [data-buy-all-inputs], [data-sell], [data-sell-eggs], [data-build-poultry], [data-buy-layers], [data-buy-feed], [data-buy-water], [data-buy-fuel], [data-build-processing], [data-upgrade-stage], [data-deliver], [data-process-soy], [data-sell-processed]');
    if (!button || !button.closest('[data-sheet="hospodarstvo"], [data-map-next-step], .adviser-bubble')) return;

    if (button.hasAttribute('data-loop-skip-soil')) {
      const skip = options.loopStep.secondary.find((item) => item.attr === 'data-loop-skip-soil');
      if (skip?.command) issue(skip.command);
      return;
    }
    if (button.hasAttribute('data-loop-focus-crop')) {
      options.onConfirmCrop();
      root.querySelector<HTMLSelectElement>('[data-crop-choice]')?.focus();
      return;
    }
    if (button.hasAttribute('data-loop-alternative')) {
      const alternative = options.loopStep.secondary.find((item) => item.attr === 'data-loop-alternative');
      if (alternative?.command) issue(alternative.command);
      return;
    }
    if (button.hasAttribute('data-open-crop-forecast')) {
      options.onOpenCropForecast?.(options.loopStep.fieldId);
      return;
    }
    if (button.hasAttribute('data-cycle-summary')) {
      options.onOpenCycleSummary?.(options.loopStep.fieldId);
      return;
    }
    if (button.matches('[data-action="goal"]')) {
      const commands = options.loopStep.primary.commands
        ?? (options.loopStep.primary.command ? [options.loopStep.primary.command] : []);
      for (const command of commands) {
        if (!issue(command)) break;
        if (command.commandType === 'RENT_PARCEL') options.onExpansionRented?.(command.payload.parcelId);
      }
      return;
    }
    if (button.hasAttribute('data-buy-input') || button.hasAttribute('data-buy-all-inputs')) {
      const storage = selectInputStorage(stateV40, fieldId, options.selectedCropId);
      const lines = button.hasAttribute('data-buy-all-inputs')
        ? storage.canBuyAll ? storage.lines.filter((line) => line.buyQuantity > 0) : []
        : storage.lines.filter((line) => line.inputId === button.dataset.buyInput && line.enabled);
      for (const [index, line] of lines.entries()) {
        const command: CommandV40 = {
          commandKey: `loop-BUY_INPUT-${stateV40.gameMinute}-${stateV40.processedCommandKeys.length + index}`,
          commandType: 'BUY_INPUT',
          payload: { inputId: line.inputId, quantity: line.buyQuantity },
          issuedAtGameMinute: stateV40.gameMinute,
        };
        if (!issue(command)) break;
      }
      return;
    }
    if (button.hasAttribute('data-sell')) {
      const batch = state.batches.find((item) => item.batchId === button.dataset.sell);
      if (!batch) return;
      const quantityTons = Number((batch.quantityTons - batch.reservedTons).toFixed(3));
      if (quantityTons > 0) issue({ commandKey: `sell-${batch.batchId}-${state.gameMinute}`, commandType: 'SELL_BATCH', payload: { batchId: batch.batchId, quantityTons }, issuedAtGameMinute: state.gameMinute });
      return;
    }
    if (button.hasAttribute('data-sell-eggs')) {
      const batch = state.eggBatches.find((item) => item.batchId === button.dataset.sellEggs);
      if (batch) issue({
        commandKey: `sell-eggs-${batch.batchId}-${state.gameMinute}`,
        commandType: 'SELL_EGGS',
        payload: { batchId: batch.batchId, quantityThousands: batch.quantityThousands },
        issuedAtGameMinute: state.gameMinute,
      });
      return;
    }
    if (button.hasAttribute('data-build-poultry')) {
      issue({ commandKey: 'build-poultry-house', commandType: 'BUILD_POULTRY_HOUSE', payload: { infrastructureId: 'INF-11' }, issuedAtGameMinute: state.gameMinute });
      return;
    }
    if (button.hasAttribute('data-buy-layers')) {
      const heads = Number(button.dataset.buyLayers);
      if (Number.isInteger(heads) && heads > 0) issue({
        commandKey: `buy-layers-${state.gameMinute}-${state.animals.length}`,
        commandType: 'BUY_LAYERS',
        payload: { heads },
        issuedAtGameMinute: state.gameMinute,
      });
      return;
    }
    if (button.hasAttribute('data-buy-feed') || button.hasAttribute('data-buy-water')) {
      const water = button.hasAttribute('data-buy-water');
      const quantity = Number(water ? button.dataset.buyWater : button.dataset.buyFeed);
      if (Number.isFinite(quantity) && quantity > 0) issue({
        commandKey: water
          ? `buy-water-${state.gameMinute}-${state.waterStockCubicMeters}`
          : `buy-feed-${state.gameMinute}-${state.feedStockKg}`,
        commandType: 'BUY_ANIMAL_RESOURCE',
        payload: { skuCode: water ? 'SKU-59' : 'SKU-60', quantity },
        issuedAtGameMinute: state.gameMinute,
      });
      return;
    }
    if (button.hasAttribute('data-buy-fuel')) {
      const liters = Number(button.dataset.buyFuel);
      if (Number.isFinite(liters) && liters > 0) issue({
        commandKey: `buy-fuel-${state.gameMinute}-${state.fuelMovements.length}-${liters}`,
        commandType: 'BUY_FUEL',
        payload: { liters },
        issuedAtGameMinute: state.gameMinute,
      });
      return;
    }
    if (button.hasAttribute('data-build-processing')) {
      issue({ commandKey: 'build-processing-plant', commandType: 'BUILD_PROCESSING_PLANT', payload: { recipeId: 'PR-01' }, issuedAtGameMinute: state.gameMinute });
      return;
    }
    if (button.hasAttribute('data-upgrade-stage')) {
      const stage = Number(button.dataset.upgradeStage);
      if (stage === 2 || stage === 3) issue({
        commandKey: `upgrade-stage-${stage}`,
        commandType: 'UPGRADE_DEVELOPMENT_STAGE',
        payload: { stage },
        issuedAtGameMinute: state.gameMinute,
      });
      return;
    }
    if (button.hasAttribute('data-deliver')) {
      const quantityTons = Number(button.dataset.deliverQuantity);
      if (Number.isFinite(quantityTons) && quantityTons > 0) issue({
        commandKey: `deliver-${button.dataset.deliver}-${state.gameMinute}`,
        commandType: 'DELIVER_BATCH',
        payload: { batchId: button.dataset.deliver ?? '', quantityTons, routeId: 'RT-01' },
        issuedAtGameMinute: state.gameMinute,
      });
      return;
    }
    if (button.hasAttribute('data-process-soy')) {
      const quantityTons = Number(button.dataset.processQuantity);
      if (Number.isFinite(quantityTons) && quantityTons > 0) issue({
        commandKey: `process-soy-${button.dataset.processSoy}-${state.gameMinute}-${quantityTons}`,
        commandType: 'PROCESS_SOYBEANS',
        payload: { batchId: button.dataset.processSoy ?? '', quantityTons },
        issuedAtGameMinute: state.gameMinute,
      });
      return;
    }
    if (button.hasAttribute('data-sell-processed')) {
      const batch = state.processedBatches.find((item) => item.batchId === button.dataset.sellProcessed);
      if (batch) issue({
        commandKey: `sell-processed-${batch.batchId}-${state.gameMinute}`,
        commandType: 'SELL_PROCESSED_PRODUCT',
        payload: { batchId: batch.batchId, quantityTons: batch.quantityTons },
        issuedAtGameMinute: state.gameMinute,
      });
    }
  });
}
