import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const bg = '#182719';
const layers = [
  { color: '#e2b85c', circle: [256, 150, 58] },
  { color: '#435139', points: [[30, 305], [150, 225], [280, 300], [390, 230], [482, 290], [482, 482], [30, 482]] },
  { color: '#263d2b', points: [[30, 365], [155, 310], [300, 360], [420, 290], [482, 325], [482, 482], [30, 482]] },
  { color: '#a98652', points: [[166, 335], [346, 335], [346, 426], [166, 426]] },
  { color: '#e2b85c', points: [[140, 337], [256, 250], [372, 337]] },
  { color: bg, points: [[236, 365], [276, 365], [276, 426], [236, 426]] },
];
const polygonContains = (points, x, y) => {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, yi] = points[i]; const [xj, yj] = points[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const crc32 = (data) => {
  let crc = 0xffffffff;
  for (const byte of data) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
};
const chunk = (name, data) => {
  const type = Buffer.from(name); const length = Buffer.alloc(4); const crc = Buffer.alloc(4);
  length.writeUInt32BE(data.length); crc.writeUInt32BE(crc32(Buffer.concat([type, data])));
  return Buffer.concat([length, type, data, crc]);
};
function png(size, scale) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const sums = [0, 0, 0];
    for (let sy = 0; sy < 3; sy++) for (let sx = 0; sx < 3; sx++) {
      const px = (((x + (sx + 0.5) / 3) / size * 512 - 256) / scale) + 256;
      const py = (((y + (sy + 0.5) / 3) / size * 512 - 256) / scale) + 256;
      let color = bg;
      for (const layer of layers) {
        const hit = layer.circle
          ? (px - layer.circle[0]) ** 2 + (py - layer.circle[1]) ** 2 <= layer.circle[2] ** 2
          : polygonContains(layer.points, px, py);
        if (hit) color = layer.color;
      }
      rgb(color).forEach((value, i) => { sums[i] += value; });
    }
    const offset = y * (size * 4 + 1) + 1 + x * 4;
    sums.forEach((value, i) => { raw[offset + i] = Math.round(value / 9); });
    raw[offset + 3] = 255;
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
mkdirSync('public/icons', { recursive: true });
const shapes = layers.map((layer) => layer.circle
  ? `<circle cx="${layer.circle[0]}" cy="${layer.circle[1]}" r="${layer.circle[2]}" fill="${layer.color}"/>`
  : `<polygon points="${layer.points.map((point) => point.join(',')).join(' ')}" fill="${layer.color}"/>`).join('');
writeFileSync('public/icons/icon.svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" fill="${bg}"/>${shapes}</svg>\n`);
for (const [name, size, scale] of [['icon-192.png', 192, 1], ['icon-512.png', 512, 1], ['icon-maskable-512.png', 512, 0.8], ['apple-touch-icon.png', 180, 1]]) {
  writeFileSync(`public/icons/${name}`, png(size, scale));
}
