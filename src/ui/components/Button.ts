interface ButtonOptions {
  className: string;
  attributes?: string;
  content: string;
}

export function renderButton({ className, attributes = '', content }: ButtonOptions): string {
  return `<button type="button" class="${className}"${attributes}>${content}</button>`;
}
