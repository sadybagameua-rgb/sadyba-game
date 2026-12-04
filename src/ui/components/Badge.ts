export function renderBadge(content: string, className: string, tag: 'span' | 'p' = 'span'): string {
  return `<${tag} class="${className}">${content}</${tag}>`;
}
