import { formatMoney } from '../../format';

let chosenOblastId: string | null = null;
// Екран перемальовується, коли догружаються ліниві модулі; фокус лишається там, де був.
let focusedOblastId: string | null = null;

export function bindStartOblastScreen(root: HTMLElement, onStart: (id: string, adviserEnabled: boolean) => void): void {
  const options = [...root.querySelectorAll<HTMLButtonElement>('[data-start-oblast]')];
  const start = root.querySelector<HTMLButtonElement>('[data-action="start-game"]');
  const hadSelection = chosenOblastId !== null;
  chosenOblastId ??= options.find((option) => option.getAttribute('aria-pressed') === 'true')?.dataset.startOblast ?? null;
  const details = root.querySelector<HTMLElement>('[data-oblast-details]');
  const setDetails = (option: HTMLButtonElement) => {
    const set = (selector: string, value: string) => {
      const target = details?.querySelector<HTMLElement>(selector);
      if (target) target.textContent = value;
    };
    set('[data-oblast-name]', option.dataset.name ?? '');
    set('[data-oblast-rent]', `${formatMoney(Number(option.dataset.rent))}/га на рік`);
    set('[data-oblast-precip]', `${option.dataset.precip} мм/рік`);
    const july = Number(option.dataset.july);
    set('[data-oblast-july]', `${july > 0 ? '+' : ''}${july} °C`);
    set('[data-oblast-crop]', option.dataset.crop ?? '');
    set('[data-oblast-profit]', formatMoney(Number(option.dataset.profit)));
  };
  const selected = options.find((option) => option.dataset.startOblast === chosenOblastId);
  if (selected) {
    for (const option of options) option.setAttribute('aria-pressed', String(option === selected));
    setDetails(selected);
  }
  for (const option of options) {
    option.addEventListener('focus', () => { focusedOblastId = option.dataset.startOblast ?? null; });
    option.addEventListener('click', () => {
      chosenOblastId = option.dataset.startOblast ?? null;
      for (const button of options) button.setAttribute('aria-pressed', String(button === option));
      setDetails(option);
      if (start) start.disabled = !chosenOblastId;
    });
  }
  if (start) start.disabled = !chosenOblastId;
  start?.addEventListener('click', () => {
    if (chosenOblastId) {
      const selected = chosenOblastId;
      chosenOblastId = null;
      focusedOblastId = null;
      const adviserEnabled = root.querySelector<HTMLInputElement>('[data-adviser-toggle]')?.checked ?? true;
      onStart(selected, adviserEnabled);
    }
  });
  const focused = options.find((option) => option.dataset.startOblast === focusedOblastId);
  if (focused) focused.focus({ preventScroll: true });
  else if (!root.contains(document.activeElement) || document.activeElement === document.body) (hadSelection ? selected : options[0])?.focus({ preventScroll: true });
}
