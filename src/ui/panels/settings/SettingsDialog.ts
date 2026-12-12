import { renderBadge, renderButton, renderSheet, renderToggle } from '../../components';
import { DONATE_URL, donateMode } from '../../donate';
import { escapeHtml } from '../../html';
import { icon } from '../../icons';
import { installHintText, type InstallState } from '../../../pwa/installPrompt';
import { soundEnabled } from '../../sound/sfx';

export function renderSettingsSheet(
  url: string = DONATE_URL,
  installState: InstallState = 'unavailable',
  layoutMode: 'phone' | 'desktop' = 'phone',
  adviserEnabled = true,
): string {
  const mode = donateMode(url);
  const donateAction = mode === 'soon'
    ? `${renderButton({ className: 'settings-action', attributes: ' data-donate data-donate-mode="soon"', availability: { enabled: false, reason: 'Підтримка проєкту стане доступною пізніше.', nextStep: null }, reasonId: 'donate-reason', content: `${icon('heart', 20)} Підтримати проєкт` })}${renderBadge('Скоро', 'settings-badge')}`
    : `<a class="settings-action" data-donate data-donate-mode="open" href="${escapeHtml(url.trim())}" target="_blank" rel="noopener noreferrer">${icon('heart', 20)} Підтримати проєкт</a>`;
  const fullscreenRow = layoutMode === 'phone'
    ? `<div class="settings-row"><div><strong>На весь екран</strong></div>${renderButton({ className: 'settings-action', attributes: ' data-action="toggle-fullscreen" data-focus-key="settings-fullscreen"', content: 'Увімкнути' })}</div>`
    : '';
  return `<div class="settings-sheet-overlay">
    <button type="button" class="ui-button ui-button--secondary sheet-scrim" data-action="close-settings" aria-label="Закрити налаштування"></button>
    ${renderSheet({
      id: 'settings',
      title: 'Налаштування',
      titleId: 'settings-title',
      state: 'half',
      size: 'narrow',
      modal: true,
      closable: true,
      closeAction: 'close-settings',
      closeLabel: 'Закрити налаштування',
      content: `<div class="settings-content">
        <div class="settings-row"><div><strong>Зберегти зараз</strong><small>Гра зберігається автоматично після кожної дії</small></div>${renderButton({ className: 'settings-action', attributes: ' data-action="save"', content: 'Зберегти' })}</div>
        <section data-save-transfer aria-label="Перенесення збереження">Завантаження інструментів збереження…</section>
        <div class="settings-row"><div><strong>Нова гра</strong><small>Замінити гру після підтвердження</small></div><button class="ui-button ui-button--secondary settings-action" type="button" data-new-game>Почати</button></div>
        ${fullscreenRow}
        <div class="settings-row"><div><strong>Звукові ефекти</strong><small>Короткі сигнали без музики</small></div>${renderToggle({ label: 'Звукові ефекти', checked: soundEnabled(), dataAttr: 'data-sfx-toggle' })}</div>
        <div class="settings-row"><div><strong>Поради агронома</strong><small>Показувати підказки під час гри</small></div>${renderToggle({ label: 'Поради агронома', checked: adviserEnabled, dataAttr: 'data-adviser-setting' })}</div>
        <div class="settings-row"><div><strong>Показати поради знову</strong><small>Скинути позначки прочитаних порад</small></div><button type="button" class="ui-button ui-button--secondary settings-action" data-adviser-reset>Показати</button></div>
        <div class="settings-row" data-install-row data-install-state="${installState}"><div><strong>Встановити застосунок</strong><small>${installHintText(installState)}</small></div>${installState === 'available' ? renderButton({ className: 'settings-action', attributes: ' data-install-button', content: 'Встановити' }) : ''}</div>
        <div class="settings-row"><div><strong>Підтримати проєкт</strong></div>${donateAction}</div>
        <div class="settings-row settings-about"><div><strong>Про гру</strong><small>САДИБА</small></div></div>
      </div>`,
    })}
  </div>`;
}
