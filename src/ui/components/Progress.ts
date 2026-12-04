interface ProgressOptions {
  className: string;
  label: string;
  value: number;
  text: string;
  fillClass: string;
  labelClass: string;
}

export function renderProgress({ className, label, value, text, fillClass, labelClass }: ProgressOptions): string {
  return `<div class="${className}" role="progressbar" aria-label="${label}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${value}">
    <span class="${fillClass}" style="width: ${value}%"></span><span class="${labelClass}">${text}</span>
  </div>`;
}
