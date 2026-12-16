import { escapeHtml } from '../html';
import type { PortraitSpec } from '../selectors/workerIdentity';

export function renderPortrait(spec: PortraitSpec, options: { label: string; size: 'sm' | 'md' | 'lg'; src?: string | null }): string {
  if (options.src) return `<svg class="portrait portrait-${options.size}" viewBox="0 0 64 64" role="img" aria-label="Портрет: ${escapeHtml(options.label)}"><rect width="64" height="64" rx="8" fill="var(--portrait-bg)"/><image href="${escapeHtml(options.src)}" width="64" height="64" preserveAspectRatio="xMidYMin meet"/></svg>`;
  const hairShapes = [
    'M19 27Q17 10 32 10Q47 10 45 27L42 20Q32 24 22 20Z',
    'M18 29Q15 9 32 9Q49 9 46 29L42 19Q29 23 22 18Z',
    'M19 28Q18 11 32 10Q46 10 45 28L42 21Q34 16 22 22Z',
    'M18 28Q18 8 32 11Q46 8 46 28L42 20Q31 26 22 20Z',
    'M19 29Q14 15 26 11Q36 5 44 14Q49 20 45 29L42 20Q30 19 22 22Z',
    'M18 28Q17 12 27 10Q40 6 46 19L45 28L42 20Q32 22 22 19Z',
  ];
  const hat = spec.headwear === 'cap'
    ? '<path d="M17 18Q19 8 32 8Q43 8 46 18Z" fill="var(--portrait-headwear)"/><path d="M19 18H49L47 21H18Z" fill="var(--portrait-accent-1)"/>'
    : spec.headwear === 'hat'
      ? '<path d="M21 18L24 8H40L43 18Z" fill="var(--portrait-headwear)"/><rect x="15" y="18" width="34" height="3" rx="1" fill="var(--portrait-headwear)"/>'
      : spec.headwear === 'helmet'
        ? '<path d="M18 19Q19 7 32 7Q45 7 46 19Z" fill="var(--portrait-headwear)"/><rect x="16" y="18" width="32" height="3" rx="1" fill="var(--portrait-accent-2)"/>'
        : '';
  return `<svg class="portrait portrait-${options.size}" viewBox="0 0 64 64" role="img" aria-label="Портрет: ${escapeHtml(options.label)}">
    <rect width="64" height="64" rx="8" fill="var(--portrait-bg)"/>
    ${spec.gender === 'f' ? '<path d="M17 30Q15 10 32 10Q49 10 47 30L49 45H15Z" fill="var(--portrait-hair-' + (spec.hairColor + 1) + ')"/>' : ''}
    <path d="${spec.gender === 'f' ? 'M7 64Q9 48 24 46H40Q55 48 57 64Z' : 'M4 64Q7 48 24 46H40Q57 48 60 64Z'}" fill="var(--portrait-cloth-${spec.cloth + 1})"/>
    <rect x="27" y="39" width="10" height="13" rx="3" fill="var(--portrait-skin-${spec.skin + 1})"/>
    <ellipse cx="32" cy="28" rx="13" ry="17" fill="var(--portrait-skin-${spec.skin + 1})"/>
    <path d="${hairShapes[spec.hairStyle]}" fill="var(--portrait-hair-${spec.hairColor + 1})"/>
    ${hat}
    <path d="M23 27h5M36 27h5" fill="var(--portrait-outline)" stroke="var(--portrait-outline)"/>
    <circle cx="26" cy="30" r="1" fill="var(--portrait-outline)"/><circle cx="38" cy="30" r="1" fill="var(--portrait-outline)"/>
    <path d="M29 38Q32 40 35 38" fill="var(--portrait-outline)" stroke="var(--portrait-outline)"/>
    <path d="M24 47L32 54L40 47L37 56H27Z" fill="var(--portrait-accent-${spec.accent + 1})"/>
  </svg>`;
}
