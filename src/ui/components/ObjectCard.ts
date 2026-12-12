import { renderCard } from './Card';

export function renderObjectCard(content: string, className = ''): string {
  return renderCard(content, `polya-state-card${className ? ` ${className}` : ''}`);
}
