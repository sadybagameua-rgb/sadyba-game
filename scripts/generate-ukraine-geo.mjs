/* global process, console, Buffer */
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

const [adminPath, riverPath] = process.argv.slice(2);
if (!adminPath || !riverPath) {
  throw new Error('Usage: node scripts/generate-ukraine-geo.mjs <admin1.geojson> <rivers.geojson>');
}
const admin = JSON.parse(await readFile(adminPath, 'utf8'));
const rivers = JSON.parse(await readFile(riverPath, 'utf8'));
const names = new Map((await readFile('docs/fields/data/oblasts.csv', 'utf8')).split(/\r?\n/)
  .slice(1).filter(Boolean).map((line) => line.split(',').slice(0, 2)));
const tolerance = 0.002;

function simplify(points) {
  if (points.length <= 2) return points;
  const first = points[0];
  const last = points.at(-1);
  const dx = last[0] - first[0];
  const dy = last[1] - first[1];
  const length = dx * dx + dy * dy;
  let max = tolerance * tolerance;
  let index = 0;
  for (let i = 1; i < points.length - 1; i += 1) {
    const point = points[i];
    const t = length ? Math.max(0, Math.min(1, ((point[0] - first[0]) * dx + (point[1] - first[1]) * dy) / length)) : 0;
    const distance = (point[0] - first[0] - t * dx) ** 2 + (point[1] - first[1] - t * dy) ** 2;
    if (distance > max) { max = distance; index = i; }
  }
  if (!index) return [first, last];
  return [...simplify(points.slice(0, index + 1)).slice(0, -1), ...simplify(points.slice(index))];
}

function round(point) {
  return point.slice(0, 2).map((coordinate) => Number(coordinate.toFixed(5)));
}

function simplifyRing(ring) {
  const result = simplify(ring).map(round);
  return result.length >= 4 ? result : ring.map(round);
}

const selected = admin.features.filter((feature) => feature.properties.iso_3166_2?.startsWith('UA-'));
if (selected.length !== 27 || new Set(selected.map((feature) => feature.properties.iso_3166_2)).size !== 27) {
  throw new Error(`Expected 27 unique UA-* features, got ${selected.length}`);
}
const features = selected.map((feature) => {
  const id = feature.properties.iso_3166_2;
  const name = names.get(id);
  if (!name) throw new Error(`Missing Ukrainian name: ${id}`);
  const geometry = feature.geometry;
  if (!['Polygon', 'MultiPolygon'].includes(geometry.type)) throw new Error(`Unexpected geometry: ${id}`);
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  return { id, name, polygons: polygons.map((polygon) => polygon.map(simplifyRing)) };
}).sort((a, b) => a.id.localeCompare(b.id, 'en'));

const riverLines = rivers.features.filter((feature) => feature.properties.name === 'Dnipro')
  .flatMap((feature) => feature.geometry.type === 'MultiLineString'
    ? feature.geometry.coordinates : [feature.geometry.coordinates])
  .map((line) => simplify(line).map(round));
if (!riverLines.length) throw new Error('Dnipro not found in river source');

async function write(path, data) {
  await mkdir(dirname(path), { recursive: true });
  const json = `${JSON.stringify(data)}\n`;
  await writeFile(path, json);
  console.log(`${path}: ${Buffer.byteLength(json)} bytes`);
}

await write('src/data/geo/ukraine-oblasts.json', {
  source: 'Natural Earth 1:10m Admin 1 – States, Provinces',
  license: 'Public domain',
  asOf: '2022-05-05',
  features,
});
await write('src/data/geo/dnipro.json', {
  source: 'Natural Earth 1:10m Rivers + Lake Centerlines',
  license: 'Public domain',
  asOf: '2022-05-05',
  lines: riverLines,
});
