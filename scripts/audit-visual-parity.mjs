/* global process, console, fetch, URL, document, Image, getComputedStyle, localStorage */
import { execFileSync, spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const root = resolve(new URL('..', import.meta.url).pathname);
const baseRef = process.env.UI_VISUAL_BASE || 'origin/main';
const output = resolve(process.env.UI_VISUAL_SCREENSHOTS || join(root, 'dist', 'visual-parity'));
const reference = await mkdtemp(join(tmpdir(), 'sadyba-visual-reference-'));
const previews = [];
let browser;

async function preview(directory, port) {
  const child = spawn(process.execPath, [
    join(root, 'node_modules/vite/bin/vite.js'), 'preview',
    '--config', join(directory, 'vite.config.ts'),
    '--host', '127.0.0.1', '--port', String(port), '--strictPort',
  ], { cwd: directory, stdio: ['ignore', 'pipe', 'pipe'] });
  previews.push(child);
  let errors = '';
  child.stderr.on('data', (data) => { errors += data.toString(); });
  const url = `http://127.0.0.1:${port}/sadyba-game/`;
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (child.exitCode !== null) throw new Error(`Preview exited: ${errors}`);
    try {
      if ((await fetch(url)).ok) return url;
    } catch {
      // Only retry the readiness probe while Vite is starting.
    }
    await delay(100);
  }
  throw new Error(`Preview did not become ready: ${errors}`);
}

async function enterGame(page) {
  if (await page.locator('[data-start-screen]').isVisible()) {
    await page.locator('[data-start-oblast="UA-32"]').click();
    await page.locator('[data-action="start-game"]').click();
  }
}

async function screenshot(url, route, viewport, label, save = null) {
  const { width, height } = viewport;
  const page = await browser.newPage({
    viewport,
    isMobile: width < 1024,
    hasTouch: width < 1024,
    reducedMotion: 'reduce',
  });
  try {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    await page.addInitScript(() => { Date.now = () => 1_796_342_400_000; });
    if (save) {
      await page.addInitScript((value) => localStorage.setItem('sadyba.save.v39', value), save);
    }
    await page.goto(`${url}${route}`, { waitUntil: 'networkidle' });
    if (save && await page.locator('[data-start-screen]').count()) {
      throw new Error(`${label} ${route} ${width}: seeded save showed start screen`);
    }
    if (!save && label === 'branch' && route === '#/') {
      await page.locator('[data-start-screen]').waitFor();
      await page.screenshot({ path: join(output, `start-choice-${width}x${height}.png`), fullPage: true, animations: 'disabled' });
    }
    await enterGame(page);
    await page.locator('.app-shell').waitFor();
    if (route === '#/') {
      await page.waitForSelector('#scene-layer.scene-ready, #scene-unavailable:not([hidden])');
    } else if (route === '#/polya') {
      await page.locator('.polya-panel').waitFor();
    } else {
      await page.getByRole('heading', { name: 'Техніка' }).waitFor();
    }
    await page.evaluate(() => document.fonts.ready);
    const image = await page.screenshot({ animations: 'disabled' });
    const name = route === '#/' ? 'yard' : route.slice(2);
    await writeFile(join(output, `${name}-${width}x${height}-${label}.png`), image);
    if (errors.length) throw new Error(`${label} ${route} ${width}: ${errors.join('; ')}`);
    return {
      image,
      styles: await page.evaluate(() => [...document.querySelectorAll('body *')].map((element) => {
        const style = getComputedStyle(element);
        return {
          element: `${element.tagName}.${element.getAttribute('class') ?? ''}`,
          color: style.color,
          background: style.background,
          font: style.font,
          letterSpacing: style.letterSpacing,
          padding: style.padding,
          margin: style.margin,
          gap: style.gap,
          borderRadius: style.borderRadius,
          boxShadow: style.boxShadow,
        };
      })),
    };
  } finally {
    await page.close();
  }
}

try {
  await mkdir(output, { recursive: true });
  const archive = execFileSync('git', [
    'archive', baseRef, 'src', 'public', 'index.html', 'package.json', 'vite.config.ts',
  ], { cwd: root, maxBuffer: 32 * 1024 * 1024 });
  execFileSync('tar', ['-x', '-C', reference], { input: archive });
  await symlink(join(root, 'node_modules'), join(reference, 'node_modules'), 'dir');
  execFileSync(process.execPath, [
    join(root, 'node_modules/vite/bin/vite.js'), 'build',
    '--config', join(reference, 'vite.config.ts'),
  ], { cwd: reference, stdio: 'pipe' });
  const [mainUrl, branchUrl] = await Promise.all([preview(reference, 4181), preview(root, 4182)]);
  const moduleServer = await createServer({
    configFile: false, root, appType: 'custom',
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true },
  });
  let save;
  try {
    const { createInitialState } = await moduleServer.ssrLoadModule('/src/core/initialState.ts');
    const { serializeSave } = await moduleServer.ssrLoadModule('/src/core/save.ts');
    save = await serializeSave(createInitialState());
  } finally {
    await moduleServer.close();
  }
  browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
    headless: true,
    args: ['--no-sandbox', '--enable-unsafe-swiftshader'],
  });
  const comparator = await browser.newPage();
  const results = [];
  for (const viewport of [{ width: 1280, height: 800 }, { width: 852, height: 393 }]) {
    for (const { route, seeded } of [
      { route: '#/', seeded: false }, { route: '#/polya', seeded: false },
      { route: '#/tekhnika', seeded: false }, { route: '#/', seeded: true },
    ]) {
      const suffix = seeded ? '-saved' : '';
      const main = await screenshot(mainUrl, route, viewport, `main${suffix}`, seeded ? save : null);
      const branch = await screenshot(branchUrl, route, viewport, `branch${suffix}`, seeded ? save : null);
      const changedPixels = await comparator.evaluate(async ([mainImage, branchImage]) => {
        async function pixels(base64) {
          const image = new Image();
          image.src = `data:image/png;base64,${base64}`;
          await image.decode();
          const canvas = document.createElement('canvas');
          canvas.width = image.width;
          canvas.height = image.height;
          const context = canvas.getContext('2d');
          if (!context) throw new Error('PIXEL_COMPARATOR_CONTEXT_MISSING');
          context.drawImage(image, 0, 0);
          return context.getImageData(0, 0, image.width, image.height).data;
        }
        const a = await pixels(mainImage);
        const b = await pixels(branchImage);
        if (a.length !== b.length) throw new Error('SCREENSHOT_DIMENSIONS_DIFFER');
        let changed = 0;
        for (let index = 0; index < a.length; index += 4) {
          if (a[index] !== b[index] || a[index + 1] !== b[index + 1]
            || a[index + 2] !== b[index + 2] || a[index + 3] !== b[index + 3]) changed += 1;
        }
        return changed;
      }, [main.image.toString('base64'), branch.image.toString('base64')]);
      results.push({ route, width: viewport.width, height: viewport.height, seeded, changedPixels, tolerance: 0 });
      if (changedPixels) {
        await writeFile(join(output, `styles-${viewport.width}x${viewport.height}-${route.slice(2) || 'yard'}.json`),
          JSON.stringify({ main: main.styles, branch: branch.styles }, null, 2));
      }
    }
  }
  console.table(results);
  await writeFile(join(output, 'report.json'), JSON.stringify({ baseRef, results }, null, 2));
  if (results.some((result) => result.changedPixels !== 0)) throw new Error('VISUAL_PARITY_FAILED');
} finally {
  await browser?.close();
  for (const child of previews) {
    if (child.exitCode === null) {
      await new Promise((resolveExit) => { child.once('exit', resolveExit); child.kill(); });
    }
  }
  await rm(reference, { recursive: true, force: true });
}
