import { describe, expect, it } from 'vitest';
import { installHintText, installStateFrom } from './installPrompt';
import { shouldRegisterServiceWorker } from './register';

describe('встановлення застосунку', () => {
  it('визначає наявність встановлення і ручну інструкцію', () => {
    expect(installStateFrom({ promptAvailable: true, standalone: true, userAgent: '' })).toBe('installed');
    expect(installStateFrom({ promptAvailable: true, standalone: false, userAgent: '' })).toBe('available');
    expect(installStateFrom({ promptAvailable: false, standalone: false, userAgent: 'iPhone Safari' })).toBe('ios-manual');
    expect(installHintText('ios-manual')).toContain('На початковий екран');
  });
  it('не реєструє працівник у розробці, автоматизації чи через незахищений хост', () => {
    const env = { prod: true, hasServiceWorker: true, webdriver: false, protocol: 'https:', hostname: 'example.org' };
    expect(shouldRegisterServiceWorker(env)).toBe(true);
    expect(shouldRegisterServiceWorker({ ...env, prod: false })).toBe(false);
    expect(shouldRegisterServiceWorker({ ...env, webdriver: true })).toBe(false);
    expect(shouldRegisterServiceWorker({ ...env, protocol: 'http:' })).toBe(false);
  });
});
