import { escapeHtml } from '../html';
import { iconManifest, type IconSlotId } from '../iconManifest';

export function renderIconSlot({ id, size, src }: {
  id: IconSlotId; size: 'dock' | 'hud' | 'more'; src?: string | null;
}): string {
  const image = src === undefined ? iconManifest[id] : src;
  return `<span class="icon-slot icon-slot--${size}" aria-hidden="true">${image
    ? `<img src="${escapeHtml(image)}" alt="" loading="lazy" decoding="async">` : ''}</span>`;
}
