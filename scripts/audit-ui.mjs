/* global process, fetch, console, document, sessionStorage, localStorage, getComputedStyle, innerWidth, innerHeight, NodeFilter, HTMLCanvasElement, window */
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';

const port = 4175;
const url = `http://127.0.0.1:${port}/sadyba-game/`;
const screenshotDirectory = process.env.UI_AUDIT_SCREENSHOTS;
const preview = spawn(process.execPath, [
  'node_modules/vite/bin/vite.js', 'preview', '--config', 'vite.config.ts',
  '--host', '127.0.0.1', '--port', String(port), '--strictPort',
], { stdio: ['ignore', 'pipe', 'pipe'] });
let previewError = '';
preview.stderr.on('data', (data) => { previewError += data.toString(); });

async function waitForPreview() {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (preview.exitCode !== null) throw new Error(`Preview exited: ${previewError}`);
    try {
      if (screenshotDirectory) await mkdir(screenshotDirectory, { recursive: true });
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // The server may not have started listening yet.
    }
    await delay(100);
  }
  throw new Error(`Preview did not start: ${previewError}`);
}

async function enterGame(page) {
  if (await page.locator('[data-start-screen]').isVisible()) {
    await page.locator('[data-start-oblast="UA-32"]').click();
    await page.locator('[data-action="start-game"]').click();
  }
}

async function clickVisibleAction(page, action) {
  const buttons = page.locator(`[data-action="${action}"]`);
  for (let index = 0; index < await buttons.count(); index += 1) {
    const button = buttons.nth(index);
    if (await button.isVisible()) {
      await button.click();
      return;
    }
  }
  const more = page.locator('[data-nav-more]');
  if (await more.isVisible()) {
    await more.click();
    const item = page.locator(`[data-more-sheet] [data-action="${action}"]`);
    await item.waitFor({ state: 'visible' });
    await item.click();
    return;
  }
  throw new Error(`Visible action not found: ${action}`);
}

let browser;
try {
  await waitForPreview();
  browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
    headless: true,
    args: ['--no-sandbox', '--enable-unsafe-swiftshader'],
  });
  let failed = false;
  for (const viewport of [{ width: 1280, height: 800 }, { width: 852, height: 393 }]) {
    const { width, height } = viewport;
    const page = await browser.newPage({
      viewport,
      isMobile: width < 1024,
      hasTouch: width < 1024,
      reducedMotion: 'reduce',
    });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    await page.addInitScript(() => {
      const offset = Number(sessionStorage.getItem('audit-time-offset') || 0);
      if (offset) {
        const realNow = Date.now.bind(Date);
        Date.now = () => realNow() + offset;
      }
      const original = HTMLCanvasElement.prototype.getContext;
      window.__sceneContexts = 0;
      HTMLCanvasElement.prototype.getContext = function (...args) {
        if (args[0] === 'webgl' || args[0] === 'webgl2') window.__sceneContexts += 1;
        return original.apply(this, args);
      };
    });
    await page.goto(url, { waitUntil: 'networkidle' });
    const startChecks = await page.evaluate(() => {
      const screen = document.querySelector('[data-start-screen]');
      if (!screen) return { startOptions: false, startOverflow: false, startTargets: false };
      const buttons = [...screen.querySelectorAll('button')];
      return {
        startOptions: screen.querySelectorAll('[data-start-oblast]').length === 26
          && !screen.querySelector('[data-start-oblast="UA-30"]')
          && screen.querySelector('[data-action="start-game"]').disabled,
        startOverflow: document.documentElement.scrollWidth <= innerWidth && document.body.scrollWidth <= innerWidth,
        startTargets: buttons.every((button) => {
          const rect = button.getBoundingClientRect();
          return rect.width >= 44 && rect.height >= 44;
        }),
      };
    });
    await enterGame(page);
    const savedChoice = await page.waitForFunction(() => {
      const save = localStorage.getItem('sadyba.save.v39');
      return Boolean(save && JSON.parse(save).state.catalog.startOblastId === 'UA-32');
    });
    const startSave = await savedChoice.jsonValue();
    await savedChoice.dispose();
    await page.waitForSelector('#scene-layer.scene-ready, #scene-unavailable:not([hidden])');
    const hudFits = await page.evaluate(() => {
      return [document.documentElement, ...document.querySelectorAll('.app-hud, .hud-topline')]
        .every((element) => element.scrollWidth <= element.clientWidth + 1);
    });
    if (screenshotDirectory) await page.screenshot({ path: join(screenshotDirectory, `start-${width}.png`) });
    const firstCanvas = await page.locator('#scene-canvas').elementHandle();
    const initialContexts = await page.evaluate(() => window.__sceneContexts);
    await page.locator('[data-action="pause"]').first().click();
    await page.locator('[data-action="pause"]').first().click();
    await page.locator('[data-route="tekhnika"]').click();
    const navigationVisible = await page.locator('[data-route="tekhnika"][aria-current="page"]').evaluate((button) => {
      const track = button.closest('.app-nav-track').getBoundingClientRect();
      const bounds = button.getBoundingClientRect();
      return bounds.left >= track.left - 1 && bounds.right <= track.right + 1;
    });
    await page.locator('[data-route="dvir"]').click();
    await page.locator('.app-shell[data-route-section="dvir"]').waitFor();
    const sameCanvas = await page.locator('#scene-canvas').evaluate((node, canvas) => node === canvas, firstCanvas);
    await clickVisibleAction(page, 'open-settings');
    const settingsOpened = await page.locator('#settings-sheet').isVisible();
    const settingsFocused = await page.evaluate(() => document.activeElement?.dataset.focusKey === 'settings-close');
    await page.keyboard.press('Escape');
    const settingsClosed = await page.locator('#settings-sheet').count() === 0;
    await clickVisibleAction(page, 'open-journal');
    const journalOpened = await page.locator('#journal-sheet').isVisible();
    await page.keyboard.press('Escape');
    const journalClosed = await page.locator('#journal-sheet').count() === 0;
    await page.evaluate(() => {
      for (let index = 0; index < 100; index += 1) {
        document.querySelector('[data-action="pause"]').click();
      }
    });
    const finalContexts = await page.evaluate(() => window.__sceneContexts);
    const metrics = await page.evaluate(() => {
      const visible = (element) => {
        const style = getComputedStyle(element);
        const rect = element.getBoundingClientRect();
        return style.visibility === 'visible' && style.display !== 'none'
          && rect.width > 0 && rect.height > 0 && rect.right > 0 && rect.left < innerWidth
          && rect.bottom > 0 && rect.top < innerHeight;
      };
      const smallText = [];
      const smallTargets = [];
      const lowContrast = [];
      const parseColor = (value) => {
        const parts = value.match(/[\d.]+/g)?.map(Number);
        if (!parts || parts.length < 3) return null;
        return [parts[0], parts[1], parts[2], parts[3] ?? 1];
      };
      const composite = (foreground, background) => {
        const alpha = foreground[3];
        return foreground.slice(0, 3).map((component, index) => component * alpha + background[index] * (1 - alpha));
      };
      const luminance = (color) => color.map((component) => {
        const channel = component / 255;
        return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
      }).reduce((sum, component, index) => sum + component * [0.2126, 0.7152, 0.0722][index], 0);
      const contrast = (foreground, background) => {
        const a = luminance(foreground);
        const b = luminance(background);
        return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      };
      const walker = document.createTreeWalker(document.querySelector('#app'), NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const node = walker.currentNode;
        const parent = node.parentElement;
        if (!node.textContent.trim() || !parent || !visible(parent)) continue;
        const style = getComputedStyle(parent);
        const size = parseFloat(style.fontSize);
        if (size < 12) smallText.push(`${node.textContent.trim().slice(0, 45)} (${size}px)`);
        const foreground = parseColor(style.color);
        if (!foreground) continue;
        const ancestors = [];
        for (let element = parent; element && element.id !== 'app'; element = element.parentElement) ancestors.push(element);
        let backgrounds = [[255, 255, 255]];
        for (const element of ancestors.reverse()) {
          const current = getComputedStyle(element);
          const color = parseColor(current.backgroundColor);
          if (color && color[3] > 0) backgrounds = backgrounds.map((background) => composite(color, background));
          const gradientColors = [...current.backgroundImage.matchAll(/rgba?\([^)]+\)/g)]
            .map((match) => parseColor(match[0])).filter(Boolean);
          if (gradientColors.length) {
            backgrounds = backgrounds.flatMap((background) => gradientColors.map((gradient) => composite(gradient, background)));
          }
          if (backgrounds.length > 64) backgrounds = backgrounds.slice(0, 64);
        }
        const ratio = Math.min(...backgrounds.map((background) => contrast(composite(foreground, background), background)));
        const threshold = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700) ? 3 : 4.5;
        if (ratio < threshold) lowContrast.push(`${node.textContent.trim().slice(0, 45)} (${ratio.toFixed(2)}:1)`);
      }
      for (const element of document.querySelectorAll('button, select, a[href]')) {
        if (!visible(element)) continue;
        const rect = element.getBoundingClientRect();
        if (rect.width < 44 || rect.height < 44) {
          smallTargets.push(`${element.getAttribute('aria-label') || element.textContent.trim().slice(0, 35)} (${Math.round(rect.width)}×${Math.round(rect.height)})`);
        }
      }
      return {
        overflow: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) > innerWidth,
        smallText,
        smallTargets,
        lowContrast,
      };
    });
    await page.waitForFunction(() => Object.keys(localStorage).some((key) => key.startsWith('sadyba.save')));
    await page.waitForTimeout(300);
    await page.evaluate(() => sessionStorage.setItem('audit-time-offset', String(2 * 60 * 60 * 1000)));
    await page.reload({ waitUntil: 'networkidle' });
    await page.locator('.app-shell[data-route-section="dvir"]').waitFor();
    await page.waitForSelector('#scene-layer.scene-ready, #scene-unavailable:not([hidden])');
    const offlineSummary = await page.evaluate(() => {
      const messages = [...document.querySelectorAll('.toast-region .toast')]
        .filter((element) => element.textContent.includes('Поки вас не було'));
      const message = messages[0];
      const overlaps = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
      const rect = message?.getBoundingClientRect();
      const blockers = document.querySelectorAll('.app-hud, .app-nav, .panel-sheet, [data-event-pill]:not([hidden])');
      const stage = document.querySelector('.app-stage').getBoundingClientRect();
      return messages.length === 1
        && Boolean(rect) && rect.width > 0 && rect.height > 0
        && rect.left >= 0 && rect.top >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight
        && rect.top >= stage.top && rect.bottom <= stage.bottom
        && [...blockers].every((element) => !overlaps(rect, element.getBoundingClientRect()));
    });
    const offlineHudFits = await page.evaluate(() => {
      return [document.documentElement, ...document.querySelectorAll('.app-hud, .hud-topline')]
        .every((element) => element.scrollWidth <= element.clientWidth + 1);
    });
    if (screenshotDirectory) await page.screenshot({ path: join(screenshotDirectory, `offline-${width}.png`) });
    await page.locator('[data-route="polya"]').click();
    await page.locator('.polya-field-plan').waitFor();
    const fieldsNoTask = await page.locator('.polya-operation-progress').count() === 0;
    const fieldMachinesButton = page.getByRole('button', { name: 'Техніка на полі (0)', exact: true });
    const fieldsMachineryDisabled = await fieldMachinesButton.count() === 1
      && await fieldMachinesButton.isDisabled();
    const fieldsFit = await page.evaluate(() => {
      return [document.documentElement, document.body,
        ...document.querySelectorAll('.app-hud, .polya-panel, .polya-tab-panel, .polya-field-map')]
        .every((element) => element.scrollWidth <= element.clientWidth + 1);
    });
    if (screenshotDirectory) await page.screenshot({ path: join(screenshotDirectory, `fields-${width}.png`) });
    const fieldRoutesFit = [];
    let fieldCommands = false;
    for (const route of ['roboty', 'istoriya']) {
      await page.locator(`[data-hash="#/polya/${route}"]`).click();
      await page.locator(`#polya-tab-${route}[aria-selected="true"]`).waitFor();
      fieldRoutesFit.push(await page.evaluate(() =>
        [document.documentElement, document.body, ...document.querySelectorAll('.polya-panel, .polya-tab-panel')]
          .every((element) => element.scrollWidth <= element.clientWidth + 1)));
      if (route === 'roboty') {
        const before = await page.evaluate(() => JSON.parse(localStorage.getItem('sadyba.save.v39')).state);
        const analysisButton = page.locator('[data-field-work="ANALYZE_SOIL"]');
        const analysisDisabled = await analysisButton.isDisabled();
        await analysisButton.evaluate((button) => button.click());
        const disabledUnchanged = await page.evaluate((ledger) =>
          JSON.stringify(JSON.parse(localStorage.getItem('sadyba.save.v39')).state.ledger) === ledger,
        JSON.stringify(before.ledger));
        await page.locator('[data-field-work="RENT_FIELD"]').click();
        await page.waitForFunction(() => JSON.parse(localStorage.getItem('sadyba.save.v39')).state.field.leased);
        const after = await page.evaluate(() => JSON.parse(localStorage.getItem('sadyba.save.v39')).state);
        const rentalEntries = after.ledger.filter((entry) => entry.description === 'Оренда поля на сезон');
        fieldCommands = analysisDisabled && disabledUnchanged && rentalEntries.length === 1
          && before.balance.UAH - after.balance.UAH === rentalEntries[0].amount;
      }
    }
    await page.locator('[data-route="mapa"]').click();
    await page.locator('.mapa-region').first().waitFor();
    const mapRegions = await page.locator('.mapa-region').count() === 27;
    await page.locator('.mapa-region').first().focus();
    await page.keyboard.press('Enter');
    const mapSelection = await page.locator('.mapa-region').first().getAttribute('aria-pressed') === 'true';
    const mapView = await page.locator('.mapa-svg').getAttribute('viewBox');
    await page.getByRole('button', { name: 'Збільшити' }).click();
    const mapZoom = await page.locator('.mapa-svg').getAttribute('viewBox') !== mapView;
    await page.getByRole('button', { name: 'Уся мапа' }).click();
    const mapFits = await page.evaluate(() =>
      [document.documentElement, document.body, ...document.querySelectorAll('#mapa-panel, .mapa-card')]
        .every((element) => element.scrollWidth <= element.clientWidth + 1));
    if (screenshotDirectory) await page.screenshot({ path: join(screenshotDirectory, `mapa-${width}.png`) });
    const checks = {
      ...startChecks,
      startSave,
      offlineSummary,
      hudOverflow: hudFits && offlineHudFits,
      overflow: !metrics.overflow,
      console: errors.length === 0,
      text: metrics.smallText.length === 0,
      targets: metrics.smallTargets.length === 0,
      contrast: metrics.lowContrast.length === 0,
      navigation: navigationVisible,
      canvas: sameCanvas && initialContexts > 0 && finalContexts === initialContexts,
      dialogs: settingsOpened && settingsFocused && settingsClosed && journalOpened && journalClosed,
      fieldsNoTask,
      fieldsMachineryDisabled,
      fieldsOverflow: fieldsFit,
      fieldRoutesOverflow: fieldRoutesFit.every(Boolean),
      fieldCommands,
      mapRegions,
      mapSelection,
      mapZoom,
      mapFits,
    };
    console.log(`\n${width}×${height}`);
    console.table(checks);
    if (errors.length) console.error('Console errors:', errors);
    if (metrics.smallText.length) console.error('Small text:', metrics.smallText);
    if (metrics.smallTargets.length) console.error('Small targets:', metrics.smallTargets);
    if (metrics.lowContrast.length) console.error('Low contrast:', metrics.lowContrast);
    if (Object.values(checks).some((passed) => !passed)) failed = true;
    await page.close();
  }
  const portraitPage = await browser.newPage({
    viewport: { width: 393, height: 852 },
    isMobile: true,
    hasTouch: true,
    reducedMotion: 'reduce',
  });
  await portraitPage.goto(url, { waitUntil: 'networkidle' });
  await portraitPage.waitForFunction(() => document.documentElement.dataset.rotate === 'needed');
  const rotateOverlay = await portraitPage.locator('[data-rotate-overlay]').evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return !element.hidden && rect.width === innerWidth && rect.height === innerHeight;
  });
  console.table({ '393×852': { rotateOverlay } });
  if (!rotateOverlay) failed = true;
  await portraitPage.close();
  if (failed) process.exitCode = 1;
} finally {
  await browser?.close();
  preview.kill();
}
