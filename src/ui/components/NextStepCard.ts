import { renderCard } from './Card';

export function renderNextStepCard(titleId: string, content: string, stepId: string): string {
  return renderCard(content, 'sadyba-next-step', 'section', ` aria-labelledby="${titleId}" data-loop-step="${stepId}"`);
}
