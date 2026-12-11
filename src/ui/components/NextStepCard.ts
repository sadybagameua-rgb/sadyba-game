import { renderCard } from './Card';

export function renderNextStepCard(titleId: string, content: string): string {
  return renderCard(content, 'sadyba-next-step', 'section', ` aria-labelledby="${titleId}"`);
}
