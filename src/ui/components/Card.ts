export function renderCard(content: string, className: string, tag: 'section' | 'li' = 'section', attributes = ''): string {
  return `<${tag} class="${className}"${attributes}>${content}</${tag}>`;
}
