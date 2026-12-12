export type OpenPanel = 'region' | 'field' | 'farm' | 'adviser' | 'more' | 'settings' | 'journal' | null;

export function createPanelController(onChange: (next: OpenPanel, previous: OpenPanel) => void) {
  let current: OpenPanel = null;
  const open = (next: OpenPanel): void => {
    if (next === current) return;
    const previous = current;
    current = next;
    onChange(next, previous);
  };
  return {
    get current(): OpenPanel { return current; },
    open,
    close(panel: OpenPanel): void {
      if (current === panel) open(null);
    },
  };
}
