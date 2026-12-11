import type { Command, WorldState } from '../../../core/types';
import type { FieldCropId } from '../../fieldConstants';
import { selectNextGoal } from '../../selectors/nextGoal';

export function bindSadybaPanel(options: {
  root: HTMLElement;
  state: WorldState;
  selectedCropId: FieldCropId;
  issue: (command: Command) => boolean;
  onCropChange: (cropId: FieldCropId) => void;
}): void {
  const { root, state, issue } = options;
  root.addEventListener('change', (event) => {
    if (!(event.target instanceof HTMLSelectElement) || !event.target.matches('[data-crop-choice]')) return;
    if (event.target.value === 'C-03' || event.target.value === 'C-08') options.onCropChange(event.target.value);
  });
  root.addEventListener('click', (event) => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest<HTMLButtonElement>('[data-action="goal"], [data-sell], [data-sell-eggs], [data-build-poultry], [data-buy-layers], [data-buy-feed], [data-buy-water], [data-buy-fuel], [data-build-processing], [data-upgrade-stage], [data-deliver], [data-process-soy], [data-sell-processed]');
    if (!button || !button.closest('[data-sheet="sadyba"], [data-map-next-step], .adviser-bubble')) return;

    if (button.matches('[data-action="goal"]')) {
      const goal = selectNextGoal(state, options.selectedCropId);
      if (goal.command) issue(goal.command);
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
