import type { Command, CommandV40, WorldState, WorldStateV40, WorldStateV41 } from '../../../core/types';
import type { LoopAction } from '../../selectors/loopStep';

export interface MapScreenOptions {
  startOblastId: string;
  getState: () => WorldState;
  getStateV40?: () => WorldStateV40;
  /** Авторитетний стан для логістики (маркери АЗС, дилера, ангарів і техніки, DEC-118). */
  getStateV41?: () => WorldStateV41;
  openField?: (fieldId: string) => void;
  focusParcelId?: string | null;
  issue: (command: Command | CommandV40) => boolean;
  farmOpen?: boolean;
  onMapSelect?: () => void;
  onOpenFarm?: () => void;
  onPanelChange?: (panel: 'region' | 'field' | null) => void;
  onMapPrimaryAction?: (fieldId: string, action: LoopAction, cropId: 'C-03' | 'C-08') => void;
  onMapCue?: (cue: 'select' | 'alert' | 'zoom' | 'tap') => void;
}
