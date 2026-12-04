import { afterEach, expect, it, vi } from 'vitest';
import { createInitialState } from '../../../core/initialState';
import { bindPolyaPanel } from './bindPolyaPanel';

afterEach(() => vi.unstubAllGlobals());

it('замикає Tab/Shift+Tab у вікні техніки та закриває його Escape', () => {
  const document = Object.assign(new EventTarget(), { activeElement: null as unknown });
  vi.stubGlobal('document', document);
  const first = { focus: () => { document.activeElement = first; } };
  const last = { focus: () => { document.activeElement = last; } };
  const dialog = Object.assign(new EventTarget(), { querySelectorAll: () => [first, last] });
  const root = {
    querySelector: (selector: string) => selector === '.field-machines-dialog' ? dialog : null,
    querySelectorAll: () => [],
  };
  const close = vi.fn();
  bindPolyaPanel({
    root: root as unknown as HTMLElement,
    state: createInitialState(),
    selectedCropId: 'C-03',
    selectedFieldId: null,
    onCropChange: vi.fn(),
    onFieldSelect: vi.fn(),
    onMachineDialog: close,
    onTabFocus: vi.fn(),
    issue: vi.fn(),
  });
  function key(key: string, shiftKey = false): Event {
    const event = Object.assign(new Event('keydown', { cancelable: true }), { key, shiftKey });
    dialog.dispatchEvent(event);
    return event;
  }
  document.activeElement = last;
  expect(key('Tab').defaultPrevented).toBe(true);
  expect(document.activeElement).toBe(first);
  expect(key('Tab', true).defaultPrevented).toBe(true);
  expect(document.activeElement).toBe(last);
  expect(key('Escape').defaultPrevented).toBe(false);
  const bodyEscape = Object.assign(new Event('keydown', { cancelable: true }), { key: 'Escape' });
  document.dispatchEvent(bodyEscape);
  expect(bodyEscape.defaultPrevented).toBe(true);
  expect(close).toHaveBeenCalledExactlyOnceWith(null);
});

it('знімає document keydown listener після закриття модалки', () => {
  const document = Object.assign(new EventTarget(), { activeElement: null as unknown });
  vi.stubGlobal('document', document);
  const dialog = Object.assign(new EventTarget(), { querySelectorAll: () => [] });
  const rootWithDialog = {
    querySelector: (selector: string) => selector === '.field-machines-dialog' ? dialog : null,
    querySelectorAll: () => [],
  };
  const rootWithoutDialog = { querySelector: () => null, querySelectorAll: () => [] };
  const onMachineDialog = vi.fn();
  const bind = (root: object): void => bindPolyaPanel({
    root: root as HTMLElement,
    state: createInitialState(),
    selectedCropId: 'C-03',
    selectedFieldId: null,
    onCropChange: vi.fn(),
    onFieldSelect: vi.fn(),
    onMachineDialog,
    onTabFocus: vi.fn(),
    issue: vi.fn(),
  });
  bind(rootWithDialog);
  bind(rootWithoutDialog);
  const event = Object.assign(new Event('keydown', { cancelable: true }), { key: 'Escape' });
  document.dispatchEvent(event);
  expect(event.defaultPrevented).toBe(false);
  expect(onMachineDialog).not.toHaveBeenCalled();
});
