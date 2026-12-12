import { expect, it } from 'vitest';
import { renderButton, renderLinkButton } from './Button';

it('renders a styled link button and escapes its destination', () => {
  const html = renderLinkButton({ className: 'staff-action', href: '#/tekhnika?next=<main>', content: 'До купівлі' });
  expect(html).toBe('<a class="ui-button ui-button--secondary staff-action" href="#/tekhnika?next=&lt;main&gt;">До купівлі</a>');
});

it('disables loading actions and preserves their action attribute', () => {
  const html = renderButton({ variant: 'primary', loading: true, attributes: ' data-buy', content: 'Купити' });
  expect(html).toContain('ui-button--primary');
  expect(html).toContain('disabled aria-busy="true" data-buy');
  expect(html).toContain('ui-spinner');
});

it('позначає недоступну дію та пов’язує її з причиною', () => {
  const html = renderButton({ content: 'Дія', availability: { enabled: false, reason: 'Недоступно', nextStep: null },
    reasonId: 'reason' });
  expect(html).toContain('disabled aria-disabled="true" aria-describedby="reason"');
  expect(html).toContain('Недоступно');
});
