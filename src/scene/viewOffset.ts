export interface SceneViewInsets {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export interface SceneViewSize {
  width: number;
  height: number;
}

export interface SceneViewOffset {
  fullWidth: number;
  fullHeight: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export function viewOffsetFor(size: SceneViewSize, insets: SceneViewInsets): SceneViewOffset {
  const width = Math.max(1, size.width);
  const height = Math.max(1, size.height);
  return {
    fullWidth: width,
    fullHeight: height,
    x: (insets.right - insets.left) / 2,
    y: (insets.bottom - insets.top) / 2,
    width,
    height,
  };
}
