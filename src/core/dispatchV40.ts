import { advanceV40Time, executeV40FieldOperation, executeV40ParcelCommand, executeV40Sale, executeV40SetupCommand } from './engineV40';
import type { CommandV40, WorldStateV40 } from './types';
import type { FieldInstance } from '../data/fields/schema';

export function dispatchV40(state: WorldStateV40, command: CommandV40, catalog?: readonly FieldInstance[]) {
  switch (command.commandType) {
    case 'ADVANCE_TIME': return advanceV40Time(state, command.payload.minutes);
    case 'RENT_PARCEL':
    case 'BUY_PARCEL': return executeV40ParcelCommand(state, command, catalog);
    case 'BUY_INPUT':
    case 'RENT_FIELD':
    case 'ANALYZE_SOIL':
    case 'SKIP_SOIL_ANALYSIS':
    case 'SELECT_CROP':
    case 'ADVISER_SET':
    case 'ADVISER_TIP_SEEN': return executeV40SetupCommand(state, command);
    case 'SELL_BATCH': return executeV40Sale(state, command);
    case 'TILL_FIELD':
    case 'DISC_FIELD':
    case 'FERTILIZE_FIELD':
    case 'SOW_CROP':
    case 'SPRAY_FIELD':
    case 'HARVEST_FIELD': return executeV40FieldOperation(state, command);
  }
}
