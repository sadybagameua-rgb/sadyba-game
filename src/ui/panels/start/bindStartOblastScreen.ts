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
  }
  start?.addEventListener('click', () => {
    if (selected) onStart(selected);
  });
  options[0]?.focus();
}
