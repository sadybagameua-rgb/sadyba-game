export function viewerColor(token: string): number {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    throw new Error(`VIEWER_THEME_UNAVAILABLE:${token}`);
  }
  const value = window.getComputedStyle(document.documentElement).getPropertyValue(`--${token}`).trim();
  if (!/^#[\da-fA-F]{6}$/.test(value)) throw new Error(`VIEWER_THEME_COLOR_MISSING:${token}`);
  return Number.parseInt(value.slice(1), 16);
}
