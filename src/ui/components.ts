interface ButtonOptions {
  className: string;
  attributes?: string;
  content: string;
}

interface ModalOptions {
  overlayClass: string;
  dialogClass: string;
  labelledBy: string;
  header: string;
  content: string;
}

interface ProgressOptions {
  className: string;
  label: string;
  value: number;
  text: string;
  fillClass: string;
}

export function renderButton({ className, attributes = '', content }: ButtonOptions): string {
  return `<button type="button" class="${className}"${attributes}>${content}</button>`;
}

export function renderCard(content: string, className = 'polya-state-card', tag: 'section' | 'li' = 'section', attributes = ''): string {
  return `<${tag} class="${className}"${attributes}>${content}</${tag}>`;
}

export function renderModal({ overlayClass, dialogClass, labelledBy, header, content }: ModalOptions): string {
  return `<div class="${overlayClass}">
    <div class="${dialogClass}" role="dialog" aria-modal="true" aria-labelledby="${labelledBy}">
      ${header}
      ${content}
    </div>
  </div>`;
}

export function renderProgress({ className, label, value, text, fillClass }: ProgressOptions): string {
  return `<div class="${className}" role="progressbar" aria-label="${label}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${value}">
    <span class="${fillClass}" style="width: ${value}%"></span><span class="polya-operation-label">${text}</span>
  </div>`;
}

export function renderBadge(content: string, className: string, tag: 'span' | 'p' = 'span'): string {
  return `<${tag} class="${className}">${content}</${tag}>`;
}
