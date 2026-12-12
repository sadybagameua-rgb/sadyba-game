import type { Command, CommandV40, WorldState, WorldStateV40 } from '../../../core/types';
import type { LoopAction } from '../../selectors/loopStep';

export interface MapScreenOptions {
  startOblastId: string;
  getState: () => WorldState;
  getStateV40?: () => WorldStateV40;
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
