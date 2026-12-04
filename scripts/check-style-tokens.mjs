/* global URL, console, process */
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

const sourceRoot = new URL('../src/', import.meta.url);
const hexColor = new RegExp('#' + '[\\da-fA-F]{3,8}\\b');
const rgbaColor = new RegExp('rgba?' + '\\(');
const violations = [];

async function visit(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      await visit(path);
      continue;
    }
    if (!/\.(css|ts)$/.test(entry.name) || path.endsWith('/ui/theme.css')) continue;
    const source = await readFile(path, 'utf8');
    if (hexColor.test(source) || rgbaColor.test(source)) violations.push(path);
  }
}

await visit(sourceRoot.pathname);
if (violations.length) {
  console.error(`Color literals must be declared in src/ui/theme.css:\n${violations.join('\n')}`);
  process.exitCode = 1;
}
