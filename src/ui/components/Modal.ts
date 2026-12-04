interface ModalOptions {
  overlayClass: string;
  dialogClass: string;
  labelledBy: string;
  header: string;
  content: string;
}

export function renderModal({ overlayClass, dialogClass, labelledBy, header, content }: ModalOptions): string {
  return `<div class="${overlayClass}">
    <div class="${dialogClass}" role="dialog" aria-modal="true" aria-labelledby="${labelledBy}">
      ${header}
      ${content}
    </div>
  </div>`;
}
