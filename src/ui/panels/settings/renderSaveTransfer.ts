import { assumptions } from '../../../core/config';
import { exportSaveFile, parseSaveFile } from '../../../core/saveTransfer';
import { loadStateFromText } from '../../../core/loadState';
import type { WorldStateV41 } from '../../../core/types';
import { formatGameDate, formatMoney } from '../../format';
import { escapeHtml } from '../../html';
import { messageForCode } from '../../messageForCode';
import type { SaveTransferContext } from './lazySaveTransfer';

let pending: WorldStateV41 | null = null;
let notice = '';
let busy = false;
let parseRequest = 0;
let backupText: string | null = null;
let backup: WorldStateV41 | null = null;
let backupError = false;
let focusTarget: 'confirm' | 'file' | null = null;

function summary(state: WorldStateV41): string {
  return `${formatGameDate(state.calendarDate)} у грі · каса ${formatMoney(state.balance.UAH)} · полів ${state.fields.filter((field) => field.tenure !== 'NONE').length}`;
}

async function download(context: SaveTransferContext): Promise<void> {
  try {
    const file = await exportSaveFile(structuredClone(context.getState()));
    const url = URL.createObjectURL(new Blob([file.text], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url; link.download = file.fileName; document.body.append(link); link.click(); link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (error: unknown) {
    console.error('Не вдалося зберегти файл:', error);
    notice = 'Не вдалося створити файл збереження. Спробуйте знову.';
    context.reportError(notice);
  }
}

export function mountSaveTransfer(context: SaveTransferContext): void {
  context.root.querySelectorAll<HTMLButtonElement>('[data-save-export]').forEach((button) => button.addEventListener('click', () => void download(context)));
  const slot = context.root.querySelector<HTMLElement>('[data-save-transfer]');
  if (!slot) return;
  slot.innerHTML = `<h3>Збереження</h3><button class="ui-button ui-button--secondary" type="button" data-transfer-export>Зберегти у файл</button>
    <label class="ui-button ui-button--secondary">Завантажити з файлу<input type="file" data-transfer-file accept=".json,application/json" aria-label="Завантажити з файлу"${busy ? ' disabled' : ''}></label>
    ${notice ? `<p role="alert">${escapeHtml(notice)}</p>` : ''}
    ${busy ? '<p role="status">Перевірка або запис збереження; дочекайтеся завершення.</p>' : ''}
    <p>Попередня копія: ${backup ? escapeHtml(summary(backup)) : backupError ? 'пошкоджена' : 'немає'}
      ${backup ? '<button class="ui-button ui-button--secondary" type="button" data-transfer-restore>Відновити</button>' : ''}</p>
    ${pending ? `<section role="region" aria-labelledby="save-preview-title"><h4 id="save-preview-title">Збереження: ${escapeHtml(summary(pending))}</h4>
      <p>Поточна гра буде замінена. Її копію можна відновити в Налаштуваннях.</p>
      <button class="ui-button ui-button--primary" type="button" data-transfer-confirm${busy ? ' disabled' : ''}>Замінити</button>
      <button class="ui-button ui-button--secondary" type="button" data-transfer-cancel${busy ? ' disabled' : ''}>Скасувати</button></section>` : ''}`;
  slot.querySelector('[data-transfer-export]')?.addEventListener('click', () => void download(context));
  slot.querySelector<HTMLInputElement>('[data-transfer-file]')?.addEventListener('change', (event) => {
    const input = event.currentTarget;
    if (!(input instanceof HTMLInputElement) || !input.files?.[0]) return;
    const file = input.files[0];
    const request = ++parseRequest;
    pending = null; notice = ''; busy = true;
    context.rerender();
    void (async () => {
      if (file.size > assumptions.maxSaveFileBytes) {
        notice = messageForCode('SAVE_FILE_TOO_LARGE'); return;
      }
      const result = await parseSaveFile(await file.text());
      if (request !== parseRequest) return;
      if (result.ok) { pending = result.state; focusTarget = 'confirm'; }
      else notice = messageForCode(result.code);
    })().catch((error: unknown) => {
      console.error('Не вдалося прочитати файл:', error);
      notice = 'Не вдалося прочитати файл. Поточна гра не змінена.';
    }).finally(() => {
      if (request !== parseRequest) return;
      busy = false; context.rerender();
      context.root.querySelector<HTMLElement>('[data-transfer-confirm]')?.focus();
    });
  });
  slot.querySelector('[data-transfer-cancel]')?.addEventListener('click', () => {
    pending = null; focusTarget = 'file'; context.rerender();
    context.root.querySelector<HTMLElement>('[data-transfer-file]')?.focus();
  });
  slot.querySelector('[data-transfer-restore]')?.addEventListener('click', () => {
    if (!backup) throw new Error('BACKUP_NOT_FOUND');
    pending = structuredClone(backup); notice = ''; focusTarget = 'confirm'; context.rerender();
  });
  slot.querySelector('[data-transfer-confirm]')?.addEventListener('click', () => {
    if (!pending || busy) return;
    const next = pending;
    busy = true; context.rerender();
    void context.replace(next).then((ok) => {
      if (ok) { pending = null; notice = 'Збереження замінено. Попередня гра лишилася у копії.'; }
    }).catch((error: unknown) => {
      console.error('Не вдалося замінити збереження:', error);
      notice = 'Не вдалося замінити збереження. Поточна гра не змінена.';
    }).finally(() => { busy = false; context.rerender(); });
  });
  const text = context.getBackup();
  if (text !== backupText) {
    backupText = text; backup = null; backupError = false;
    if (text === null) context.rerender();
    else void loadStateFromText(text).then((state) => {
      if (backupText !== text) return;
      backup = state; context.rerender();
    }).catch((error: unknown) => {
      console.error('Не вдалося прочитати попередню копію:', error);
      if (backupText !== text) return;
      backupError = true; context.rerender();
    });
  }
  if (focusTarget) {
    slot.querySelector<HTMLElement>(focusTarget === 'confirm' ? '[data-transfer-confirm]' : '[data-transfer-file]')?.focus();
    focusTarget = null;
  }
}
