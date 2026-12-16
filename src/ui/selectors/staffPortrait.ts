import { TRAKTORYST_PORTRAIT_DATA_URI as tractorPortrait } from '../assets/traktorystPortrait';
import type { SpecialtyId } from '../../core/types';

export function selectStaffPortrait(specialtyId: SpecialtyId): string | null {
  return specialtyId === 'S-01' ? tractorPortrait : null;
}
