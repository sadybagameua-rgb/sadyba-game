import { escapeHtml } from '../html';
import { icon, type IconName } from '../icons';

export function renderHudChip(options: {
  icon: IconName;
  value: string;
  label: string;
  ariaLabel: string;
  priority: 1 | 2 | 3 | 4 | 5;
  extra?: string;
  valueDataAttribute?: 'data-hud-money' | 'data-hud-datetime';
  warning?: boolean;
}): string {
  const { icon: iconName, value, label, ariaLabel, priority, extra = '', valueDataAttribute = '' } = options;
  return `<div class="hud-chip${options.warning ? ' is-low' : ''}" data-hud-priority="${priority}" aria-label="${escapeHtml(ariaLabel)}">${icon(iconName, 18)}<span><strong${valueDataAttribute ? ` ${valueDataAttribute}` : ''}>${escapeHtml(value)}</strong><span class="sr-only">${escapeHtml(label)}</span>${extra}</span></div>`;
}
