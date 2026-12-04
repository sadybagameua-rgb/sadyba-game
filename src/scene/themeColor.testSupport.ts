/// <reference types="node" />
import { readFileSync } from 'node:fs';

const themeSource = readFileSync(new URL('../ui/theme.css', import.meta.url), 'utf8');
const sceneTokens = new Map(
  [...themeSource.matchAll(/(--scene-color-[a-z-]+):\s*(#[\da-f]{6});/g)]
    .map(([, token, value]) => [token!, value!]),
);

export function readSceneThemeToken(name: string): string {
  return sceneTokens.get(name) ?? '';
}
