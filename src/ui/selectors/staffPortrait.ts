import tractorPortrait from '../assets/traktoryst-512.webp?inline';
import type { SpecialtyId } from '../../core/types';

export function selectStaffPortrait(specialtyId: SpecialtyId): string | null {
  return specialtyId === 'S-01' ? tractorPortrait : null;
}
