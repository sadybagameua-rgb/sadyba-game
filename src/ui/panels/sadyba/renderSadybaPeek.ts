import type { LoopStepView } from '../../selectors/loopStep';
import { renderLoopStepCard } from './renderLoopStep';

export function renderSadybaPeek(view: LoopStepView, selectedCropId: string): string {
  return renderLoopStepCard(view, selectedCropId, false);
}
