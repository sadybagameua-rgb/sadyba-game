// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { createInitialStateV40 } from '../../../core/initialStateV40';
import { migrateToV41 } from '../../../core/saveV41Migration';
import { serializeSaveV41 } from '../../../core/save';
import { exportSaveFile } from '../../../core/saveTransfer';
import { mountSaveTransfer } from './renderSaveTransfer';
import type { SaveTransferContext } from './lazySaveTransfer';

describe('підтвердження перенесення', () => {
  it('перевіряє файл без заміни; скасування не змінює гру, підтвердження замінює один раз', async () => {
    const current = migrateToV41(createInitialStateV40());
    const incoming = structuredClone(current);
    incoming.balance.UAH += 100;
    incoming.ledger.push({ key: 'transfer-income', minute: 0, kind: 'INCOME', currency: 'UAH', amount: 100, description: 'Дохід' });
    incoming.processedCommandKeys.push('transfer-income');
    const file = await exportSaveFile(incoming);
    const root = document.createElement('div');
    root.innerHTML = '<section data-save-transfer></section>';
    document.body.append(root);
    const replace = vi.fn(async () => true);
    const context: SaveTransferContext = { root, getState: () => current, getBackup: () => null, replace,
      rerender: () => mountSaveTransfer(context), reportError: vi.fn() };
    mountSaveTransfer(context);
    const choose = () => {
      const input = root.querySelector<HTMLInputElement>('[data-transfer-file]')!;
      Object.defineProperty(input, 'files', { value: [{ size: file.text.length, text: async () => file.text }] });
      input.dispatchEvent(new Event('change'));
    };
    choose();
    await vi.waitFor(() => expect(root.querySelector('[data-transfer-confirm]')).not.toBeNull());
    expect(replace).not.toHaveBeenCalled();
    root.querySelector<HTMLButtonElement>('[data-transfer-cancel]')!.click();
    expect(current.balance.UAH).toBe(incoming.balance.UAH - 100);
    choose();
    await vi.waitFor(() => expect(root.querySelector('[data-transfer-confirm]')).not.toBeNull());
    root.querySelector<HTMLButtonElement>('[data-transfer-confirm]')!.click();
    await vi.waitFor(() => expect(replace).toHaveBeenCalledExactlyOnceWith(incoming));
    await vi.waitFor(() => expect(root.querySelector('[data-transfer-confirm]')).toBeNull());
    root.remove();
  });

  it('відновлення копії спочатку показує підтвердження', async () => {
    const state = migrateToV41(createInitialStateV40());
    const text = await serializeSaveV41(state);
    const root = document.createElement('div');
    root.innerHTML = '<section data-save-transfer></section>';
    document.body.append(root);
    const replace = vi.fn(async () => true);
    const context: SaveTransferContext = { root, getState: () => state, getBackup: () => text, replace,
      rerender: () => mountSaveTransfer(context), reportError: vi.fn() };
    mountSaveTransfer(context);
    await vi.waitFor(() => expect(root.querySelector('[data-transfer-restore]')).not.toBeNull());
    root.querySelector<HTMLButtonElement>('[data-transfer-restore]')!.click();
    expect(root.querySelector('[data-transfer-confirm]')).not.toBeNull();
    expect(replace).not.toHaveBeenCalled();
    root.querySelector<HTMLButtonElement>('[data-transfer-cancel]')!.click();
    root.remove();
  });
});
