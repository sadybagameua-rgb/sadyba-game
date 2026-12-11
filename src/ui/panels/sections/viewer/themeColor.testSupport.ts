/// <reference types="node" />
import { readFileSync } from 'node:fs';

const themeSource = readFileSync(new URL('../../../theme.css', import.meta.url), 'utf8');
const viewerTokens = new Map(
  [...themeSource.matchAll(/(--machine-color-[a-z-]+):\s*(#[\da-fA-F]{6});/g)]
    .map(([, token, value]) => [token!, value!]),
);

export function readViewerThemeToken(name: string): string | undefined {
  return viewerTokens.get(name);
}
