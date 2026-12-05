/** Порожньо — кнопки ще немає куди вести. Коли власник впише URL, кнопка відкриє його. */
export const DONATE_URL = '';
export type DonateMode = 'soon' | 'open';

export function donateMode(url: string = DONATE_URL): DonateMode {
  return url.trim().length === 0 ? 'soon' : 'open';
}
