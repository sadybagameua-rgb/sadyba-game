import { escapeHtml } from '../html';

export function renderStatTile(options: { label: string; value: string; hint?: string }): string {
  const hint = options.hint === undefined ? '' : `<small>${escapeHtml(options.hint)}</small>`;
  return `<div class="stat-tile"><span>${escapeHtml(options.label)}</span><strong>${escapeHtml(options.value)}</strong>${hint}</div>`;
}
