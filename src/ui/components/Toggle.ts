import { renderButton } from './Button';
import { escapeHtml } from '../html';

export function renderToggle(options: { label: string; checked: boolean; dataAttr: string }): string {
  if (!/^data-[a-z][a-z0-9-]*$/.test(options.dataAttr)) throw new Error('INVALID_TOGGLE_ATTRIBUTE');
  return renderButton({
    variant: 'ghost',
    className: 'ui-toggle',
    attributes: ` role="switch" aria-checked="${options.checked}" aria-label="${escapeHtml(options.label)}" ${options.dataAttr}`,
    content: '<span class="ui-toggle-track" aria-hidden="true"><span></span></span>',
  });
}

export function renderCheckbox(options: { label: string; checked: boolean; dataAttr: string }): string {
  if (!/^data-[a-z][a-z0-9-]*$/.test(options.dataAttr)) throw new Error('INVALID_TOGGLE_ATTRIBUTE');
  return `<label class="ui-checkbox"><input type="checkbox" ${options.dataAttr}${options.checked ? ' checked' : ''}><span>${escapeHtml(options.label)}</span></label>`;
}
