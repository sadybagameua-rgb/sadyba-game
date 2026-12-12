export async function loadCycleSummary(): Promise<typeof import('./renderCycleSummary')> {
  return import('./renderCycleSummary');
}
