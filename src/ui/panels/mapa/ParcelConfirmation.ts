import { renderButton } from '../../components/Button';
import { formatMoney } from '../../format';
import { escapeHtml } from '../../html';

export function renderParcelConfirmation(
  kind: 'rent' | 'buy', name: string, cost: number | null, balanceAfter: number | null,
): string {
  return `<section class="mapa-parcel-confirm" aria-live="polite">
    <p>${kind === 'rent' ? 'Оренда' : 'Купівля'} ${escapeHtml(name.toLowerCase())}: ${cost === null ? '—' : formatMoney(cost)} · залишок після: ${balanceAfter === null ? '—' : formatMoney(balanceAfter)}</p>
    ${renderButton({ className: 'mapa-control', attributes: ' data-parcel-confirm', content: 'Підтвердити' })}
    ${renderButton({ className: 'mapa-control', attributes: ' data-parcel-cancel', content: 'Скасувати' })}
  </section>`;
}
