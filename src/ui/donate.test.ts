import { describe, expect, it } from 'vitest';
import { donateMode } from './donate';
import { renderSettingsDialog } from './panels/settings/SettingsDialog';

describe('підтримка проєкту', () => {
  it('показує стан Скоро без адреси', () => {
    expect(donateMode('')).toBe('soon');
    expect(donateMode(' \t ')).toBe('soon');
    const markup = renderSettingsDialog('');
    expect(markup).toContain('Скоро');
    expect(markup).toContain('aria-disabled="true"');
    expect(markup).not.toContain('href=');
  });

  it('відкриває налаштовану адресу без доступу до opener', () => {
    expect(donateMode('https://example.org')).toBe('open');
    const markup = renderSettingsDialog('https://example.org');
    expect(markup).toContain('href="https://example.org"');
    expect(markup).toContain('rel="noopener noreferrer"');
  });
});
