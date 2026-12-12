const ACTION_ATTRIBUTE = /^data-(?:buy|sell|build|process|deliver|upgrade|map-object-primary|loop-action|start-|skip-|rent|renew)/;

function actionKey(button: HTMLButtonElement): string | null {
  const attributes = [...button.attributes].filter(({ name }) => ACTION_ATTRIBUTE.test(name));
  return attributes.length ? attributes.map(({ name, value }) => `${name}=${value}`).sort().join('|') : null;
}

export function bindActionFeedback(root: HTMLElement) {
  const pending = new Map<string, number>();
  const successes = new Map<string, number>();
  let activeKey: string | null = null;
  root.addEventListener('click', (event) => {
    const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>('button.ui-button') : null;
    if (!button || button.disabled) return;
    const key = actionKey(button);
    if (!key) return;
    const now = Date.now();
    if ((pending.get(key) ?? 0) > now) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    pending.set(key, now + 250);
    activeKey = key;
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
    const spinner = document.createElement('span');
    spinner.className = 'ui-spinner';
    spinner.setAttribute('aria-hidden', 'true');
    button.prepend(spinner);
    window.setTimeout(() => {
      pending.delete(key);
      button.removeAttribute('aria-busy');
      button.disabled = false;
      spinner.remove();
      if (activeKey === key) activeKey = null;
    }, 250);
  }, true);
  return {
    finish(ok: boolean): void {
      if (activeKey && ok) successes.set(activeKey, Date.now() + 250);
      activeKey = null;
    },
    restore(): void {
      const now = Date.now();
      for (const [key, until] of successes) if (until <= now) successes.delete(key);
      for (const button of root.querySelectorAll<HTMLButtonElement>('button.ui-button')) {
        const key = actionKey(button);
        if (key && !button.disabled && (pending.get(key) ?? 0) > now) {
          button.disabled = true;
          button.setAttribute('aria-busy', 'true');
          window.setTimeout(() => {
            button.disabled = false;
            button.removeAttribute('aria-busy');
          }, Math.max(0, (pending.get(key) ?? now) - now));
        }
        if (key && (successes.get(key) ?? 0) > now) {
          button.classList.add('is-action-success');
          window.setTimeout(() => button.classList.remove('is-action-success'), 250);
        }
      }
    },
  };
}
