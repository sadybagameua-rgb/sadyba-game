let chosenOblastId: string | null = null;

export function bindStartOblastScreen(root: HTMLElement, onStart: (id: string) => void): void {
  const options = [...root.querySelectorAll<HTMLButtonElement>('[data-start-oblast]')];
  const start = root.querySelector<HTMLButtonElement>('[data-action="start-game"]');
  for (const option of options) {
    option.setAttribute('aria-pressed', String(option.dataset.startOblast === chosenOblastId));
    option.addEventListener('click', () => {
      chosenOblastId = option.dataset.startOblast ?? null;
      for (const button of options) button.setAttribute('aria-pressed', String(button === option));
      if (start) start.disabled = !chosenOblastId;
    });
  }
  if (start) start.disabled = !chosenOblastId;
  start?.addEventListener('click', () => {
    if (chosenOblastId) {
      const selected = chosenOblastId;
      chosenOblastId = null;
      onStart(selected);
    }
  });
  (options.find((option) => option.dataset.startOblast === chosenOblastId) ?? options[0])?.focus();
}
