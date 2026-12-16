export async function lockLandscape(): Promise<void> {
  if (typeof screen === 'undefined' || !('orientation' in screen)) return;
  const orientation = screen.orientation as ScreenOrientation & {
    lock?: (orientation: 'landscape') => Promise<void>;
  };
  if (typeof orientation.lock !== 'function') return;
  try {
    await orientation.lock('landscape');
  } catch {
    // Platform restrictions, including iOS, are expected.
  }
}
