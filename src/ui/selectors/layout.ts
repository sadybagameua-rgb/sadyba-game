export type LayoutMode = 'phone' | 'desktop';

export function selectLayoutMode(width: number, height: number): LayoutMode {
  return width >= 1024 && height > 500 ? 'desktop' : 'phone';
}

export function shouldPromptRotate(input: {
  width: number;
  height: number;
  pointerCoarse: boolean;
  hoverHover: boolean;
}): boolean {
  if (input.height <= input.width || (input.hoverHover && !input.pointerCoarse)) return false;
  return true;
}
