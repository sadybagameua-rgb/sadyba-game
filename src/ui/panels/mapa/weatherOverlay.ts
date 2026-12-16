export function renderWeatherOverlay(
  weather: { kind: 'CLEAR' | 'RAIN' | 'SNOW'; path: string; bounds: { minX: number; minY: number; maxX: number; maxY: number } } | null,
  reducedMotion: boolean, desktop: boolean,
): string {
  if (!weather || weather.kind === 'CLEAR' || reducedMotion || !desktop) return '';
  const { minX, minY, maxX, maxY } = weather.bounds;
  const unit = Math.max(maxX - minX, maxY - minY) / 1000;
  const strokes = Array.from({ length: 40 }, (_, index) => {
    const x = minX + ((index * 37) % 97) / 97 * (maxX - minX);
    const y = minY + ((index * 61) % 89) / 89 * (maxY - minY);
    return weather.kind === 'SNOW'
      ? `<path d="M${x} ${y - unit}v${2 * unit}m${-unit} ${-unit}h${2 * unit}"/>`
      : `<path d="M${x} ${y}l${-unit} ${3 * unit}"/>`;
  }).join('');
  return `<defs><clipPath id="map-weather-clip"><path d="${weather.path}"/></clipPath></defs>
    <g class="mapa-weather-strokes" clip-path="url(#map-weather-clip)" aria-hidden="true">${strokes}</g>`;
}
