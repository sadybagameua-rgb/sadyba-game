import { renderBadge, renderButton, renderModal } from '../../components';
import { DONATE_URL, donateMode } from '../../donate';
import { escapeHtml } from '../../html';
import { icon } from '../../icons';
import { installHintText, type InstallState } from '../../../pwa/installPrompt';

export function renderSettingsDialog(url: string = DONATE_URL, installState: InstallState = 'unavailable'): string {
  const mode = donateMode(url);
  const content = mode === 'soon'
    ? `${renderButton({ className: 'settings-donate', attributes: ' data-donate data-donate-mode="soon" disabled aria-disabled="true"', content: `${icon('heart', 20)} Підтримати проєкт` })}${renderBadge('Скоро', 'settings-badge')}`
    : `<a class="settings-donate" data-donate data-donate-mode="open" href="${escapeHtml(url.trim())}" target="_blank" rel="noopener noreferrer">${icon('heart', 20)} Підтримати проєкт</a>`;
  return renderModal({
    overlayClass: 'settings-overlay',
    dialogClass: 'settings-dialog',
    labelledBy: 'settings-title',
    header: `<header class="journal-dialog-header"><h2 id="settings-title">Налаштування</h2>${renderButton({ className: 'dialog-close', attributes: ' data-action="close-settings" data-focus-key="settings-close" aria-label="Закрити налаштування"', content: icon('close', 20) })}</header>`,
    content: `<div class="settings-content">${content}<div data-install-row data-install-state="${installState}"><strong>Встановити застосунок</strong><p>${installHintText(installState)}</p>${installState === 'available' ? renderButton({ className: 'settings-donate', attributes: ' data-install-button', content: 'Встановити' }) : ''}</div></div>`,
  });
}
