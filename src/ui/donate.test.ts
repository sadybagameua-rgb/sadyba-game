import { describe, expect, it } from 'vitest';
import { donateMode } from './donate';
import { renderSettingsSheet } from './panels/settings/SettingsDialog';

describe('підтримка проєкту', () => {
  it('показує стан Скоро без адреси', () => {
    expect(donateMode('')).toBe('soon');
    expect(donateMode(' \t ')).toBe('soon');
    const markup = renderSettingsSheet('');
    expect(markup).toContain('Скоро');
    expect(markup).toContain('aria-disabled="true"');
    expect(markup).not.toContain('href=');
  });

  it('відкриває налаштовану адресу без доступу до opener', () => {
    expect(donateMode('https://example.org')).toBe('open');
    const markup = renderSettingsSheet('https://example.org');
    expect(markup).toContain('href="https://example.org"');
    expect(markup).toContain('rel="noopener noreferrer"');
  });

  it('renders settings actions in a sheet and hides fullscreen on desktop', () => {
    const phone = renderSettingsSheet(undefined, 'available', 'phone');
    expect(phone).toContain('data-sheet="settings"');
    expect(phone).toContain('aria-modal="true"');
    expect(phone).toContain('data-action="save"');
    expect(phone).toContain('автоматично після кожної дії');
    expect(phone).toContain('data-install-row');
    expect(phone).toContain('data-install-button');
    expect(phone).toContain('data-action="toggle-fullscreen"');

    const desktop = renderSettingsSheet(undefined, 'unavailable', 'desktop');
    expect(desktop).not.toContain('data-action="toggle-fullscreen"');
  });
});
