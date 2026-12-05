export function bindStartOblastScreen(root: HTMLElement, onStart: (id: string) => void): void {
  const options = [...root.querySelectorAll<HTMLButtonElement>('[data-start-oblast]')];
  const start = root.querySelector<HTMLButtonElement>('[data-action="start-game"]');
  let selected: string | null = null;
  for (const option of options) {
    option.addEventListener('click', () => {
      selected = option.dataset.startOblast ?? null;
      for (const button of options) button.setAttribute('aria-pressed', String(button === option));
      if (start) start.disabled = !selected;
    });
    option.addEventListener('keydown', (event) => {
      if (event.key === 'Tab' && !event.shiftKey && option.getAttribute('aria-pressed') === 'true' && start) {
        event.preventDefault();
        start.focus();
      }
    });
  }
  start?.addEventListener('click', () => {
    if (selected) onStart(selected);
  });
  options[0]?.focus();
}
