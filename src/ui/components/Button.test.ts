import { expect, it } from 'vitest';
import { renderLinkButton } from './Button';

it('renders a styled link button and escapes its destination', () => {
  const html = renderLinkButton({ className: 'staff-action', href: '#/tekhnika?next=<main>', content: 'До купівлі' });
  expect(html).toBe('<a class="staff-action" href="#/tekhnika?next=&lt;main&gt;">До купівлі</a>');
});
