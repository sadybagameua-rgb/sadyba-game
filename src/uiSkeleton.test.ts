import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Page } from 'playwright';
import { createServer, type ViteDevServer } from 'vite';
import { getFreePort } from './testUtils/freePort';
import { HOSPODARSTVO_TABS } from './ui/router';
import type { WorldStateV41 } from './core/types';
import { selectFieldCatalog } from './core/data/fieldCatalog/selectFieldCatalog';
import { selectStartParcelId } from './core/parcels';
import { assumptions } from './core/config';
import { GAME_MINUTES_PER_REAL_SECOND } from './ui/gameClock';

let server: ViteDevServer;
let browser: Browser;
let url: string;

async function inspectSkeleton(page: Page, mapMinimum: number | null): Promise<void> {
  const metrics = await page.evaluate(() => {
    const visible = (element: Element): boolean => {
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      return rect.width > 0 && rect.height > 0 && style.display !== 'none'
        && style.visibility !== 'hidden' && !element.closest('[hidden], [inert], .sr-only');
    };
    const panels = [...document.querySelectorAll('.panel-sheet, .adviser-bubble')].filter(visible);
    const step = document.querySelector('[data-map-next-step]');
    const toasts = [...document.querySelectorAll('.toast')].filter(visible);
    const controls = [...document.querySelectorAll('.mapa-controls, .region-toolbar, .region-controls, .region-minimap-bar')].filter(visible);
    const boxes = [...panels, ...(step && visible(step) ? [step] : []), ...toasts, ...controls]
      .map((element) => ({ name: element.getAttribute('data-sheet') ?? element.className, rect: element.getBoundingClientRect().toJSON() as { left: number; top: number; right: number; bottom: number }, fullPage: element.matches('.panel-sheet') && element.closest('.app-shell')?.getAttribute('data-route-section') !== 'mapa', toast: element.classList.contains('toast') }));
    const overlaps: string[] = [];
    for (let i = 0; i < boxes.length; i += 1) for (let j = i + 1; j < boxes.length; j += 1) {
      const a = boxes[i]!, b = boxes[j]!;
      if ((a.fullPage && b.toast) || (b.fullPage && a.toast)) continue;
      if (Math.min(a.rect.right, b.rect.right) - Math.max(a.rect.left, b.rect.left) > 1
        && Math.min(a.rect.bottom, b.rect.bottom) - Math.max(a.rect.top, b.rect.top) > 1) {
        overlaps.push(`${a.name} / ${b.name}`);
      }
    }
    const buttons = [...document.querySelectorAll<HTMLButtonElement>('button')].filter(visible).map((button) => {
      const rect = button.getBoundingClientRect();
      const walker = document.createTreeWalker(button, NodeFilter.SHOW_TEXT);
      let wraps = false;
      let node: Node | null;
      while ((node = walker.nextNode())) {
        if (!node.textContent?.trim() || !node.parentElement || !visible(node.parentElement)) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        const rows = new Set([...range.getClientRects()].filter((part) => part.width > 0).map((part) => Math.round(part.top)));
        wraps ||= rows.size > 1;
      }
      return { label: button.getAttribute('aria-label') ?? button.textContent, width: rect.width, height: rect.height,
        wraps, todoAction: Boolean(button.closest('.todo-actions')),
        parcel: Boolean(button.matches('[data-field-pick]')),
        clipped: button.scrollWidth > button.clientWidth + 1 || button.scrollHeight > button.clientHeight + 1 };
    });
    let mapHits = 0, samples = 0;
    for (let y = 10; y < innerHeight; y += 20) for (let x = 10; x < innerWidth; x += 20) {
      samples += 1;
      if (document.elementFromPoint(x, y)?.closest('.mapa-svg, .region-map')) mapHits += 1;
    }
    return {
      panels: panels.length, overlaps, buttons, boxes,
      mapRatio: mapHits / samples,
      scrollWidth: document.documentElement.scrollWidth,
      width: innerWidth, height: innerHeight,
      fontSize: getComputedStyle(document.body).fontSize,
      text: document.body.innerText,
      toastTexts: toasts.map((toast) => toast.textContent),
      toastPassThrough: toasts.every((toast) => getComputedStyle(toast).pointerEvents === 'none'),
    };
  });
  expect(metrics.panels).toBeLessThanOrEqual(1);
  expect(metrics.overlaps).toEqual([]);
  expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.width);
  expect(metrics.fontSize).toBe(metrics.width < 1024 ? '13px' : '14px');
  expect(metrics.text).not.toMatch(/\b(FIELD-\d+|[A-Z]{3,}_[A-Z_]+|SOW|TILL|HARVEST|\d{4}-\d{2}-\d{2})\b/);
  expect(metrics.toastTexts.length).toBeLessThanOrEqual(2);
  expect(metrics.toastPassThrough).toBe(true);
  expect(new Set(metrics.toastTexts).size).toBe(metrics.toastTexts.length);
  for (const button of metrics.buttons) {
    expect(button.width, button.label ?? '').toBeGreaterThanOrEqual(44);
    expect(button.height, button.label ?? '').toBeGreaterThanOrEqual(44);
    if (button.todoAction || button.parcel) expect(button.clipped, button.label ?? '').toBe(false);
    else expect(button.wraps, button.label ?? '').toBe(false);
  }
  for (const { rect, name } of metrics.boxes) {
    expect(rect.left, String(name)).toBeGreaterThanOrEqual(0);
    expect(rect.top, String(name)).toBeGreaterThanOrEqual(0);
    expect(rect.right, String(name)).toBeLessThanOrEqual(metrics.width);
    expect(rect.bottom, String(name)).toBeLessThanOrEqual(metrics.height);
  }
  if (mapMinimum !== null) expect(metrics.mapRatio).toBeGreaterThanOrEqual(mapMinimum);
}

async function dismissAdviser(page: Page): Promise<void> {
  const close = page.locator('[data-adviser-seen]');
  if (await close.count()) await close.click();
}

describe('сталий каркас інтерфейсу', () => {
  beforeAll(async () => {
    server = await createServer({
      configFile: 'vite.config.ts', logLevel: 'silent',
      server: { host: '127.0.0.1', port: await getFreePort(), strictPort: true, hmr: false },
    });
    await server.listen();
    const address = server.httpServer?.address();
    if (!address || typeof address === 'string') throw new Error('VITE_ADDRESS_MISSING');
    url = `http://127.0.0.1:${address.port}/sadyba-game/`;
    browser = await chromium.launch({
      executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
      headless: true, args: ['--no-sandbox'],
    });
  }, 60_000);
  afterAll(async () => { await browser?.close(); await server?.close(); });

  it.each([
    { width: 852, height: 393, touch: true, mapMinimum: .5 },
    { width: 667, height: 375, touch: true, mapMinimum: .45 },
    { width: 1280, height: 800, touch: false, mapMinimum: .6 },
  ])('проходить увесь шлях при $width×$height', async ({ width, height, touch, mapMinimum }) => {
    const page = await browser.newPage({ viewport: { width, height }, isMobile: touch, hasTouch: touch, reducedMotion: 'reduce' });
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    try {
      await page.clock.install();
      await page.goto(url);
      await page.locator('[data-start-screen]').waitFor();
      await inspectSkeleton(page, null);
      await page.locator('[data-start-oblast="UA-32"]').click();
      await page.locator('[data-action="start-game"]').click();
      await page.locator('.mapa-svg').waitFor();
      await inspectSkeleton(page, mapMinimum);
      await dismissAdviser(page);
      await page.locator('[data-country-region="UA-32"]').focus();
      await page.keyboard.press('Enter');
      await page.locator('[data-region-screen="UA-32"]').waitFor();
      await inspectSkeleton(page, mapMinimum);
      const state = await page.evaluate(() => {
        const save = localStorage.getItem('sadyba.save.v41');
        if (!save) throw new Error('SAVE_MISSING');
        return JSON.parse(save).state as WorldStateV41;
      });
      const parcelId = selectStartParcelId(selectFieldCatalog(state), 'UA-32');
      if (!parcelId) throw new Error('START_PARCEL_MISSING');
      await page.locator(`[data-open-region-plot="${parcelId}"]`).focus();
      await page.keyboard.press('Enter');
      await page.locator('.plot-screen').waitFor();
      expect(await page.locator('.region-map').count()).toBe(0);
      await inspectSkeleton(page, null);
      const rent = page.locator('[data-plot-primary]');
      await rent.scrollIntoViewIfNeeded();
      expect(await rent.evaluate((button) => {
        const rect = button.getBoundingClientRect();
        const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
        return hit === button || button.contains(hit);
      })).toBe(true);
      await rent.click();
      await inspectSkeleton(page, null);
      await page.locator('[data-plot-back]').click();
      await page.locator('[data-region-screen="UA-32"]').waitFor();
      await page.locator('[data-region-back]').first().click();
      await page.locator('.mapa-svg').waitFor();
      await dismissAdviser(page);
      await page.locator('[data-map-step-toggle]').click();
      await page.locator('[data-todo-action="field:FIELD-01"]').first().click();
      await page.clock.fastForward((assumptions.soilSamplingDurationGameMinutes + 15) / GAME_MINUTES_PER_REAL_SECOND * 1000);
      await expect.poll(async () => page.evaluate(() => {
        const save = localStorage.getItem('sadyba.save.v41');
        return save ? (JSON.parse(save).state as WorldStateV41).fields[0]?.soilAnalyzed : false;
      })).toBe(true);
      await page.locator('[data-todo-crop][data-todo-field="FIELD-01"]').selectOption('C-08');
      await expect.poll(async () => page.evaluate(() => {
        const save = localStorage.getItem('sadyba.save.v41');
        return save ? (JSON.parse(save).state as WorldStateV41).fields[0]?.plannedCropId : null;
      })).toBe('C-08');
      await inspectSkeleton(page, mapMinimum);
      await page.locator('[data-map-control="yard"]').click();
      await page.locator('#hospodarstvo-sheet').waitFor();
      for (const tab of HOSPODARSTVO_TABS) {
        await page.locator(`[data-sadyba-tab="${tab.id}"]`).click();
        await inspectSkeleton(page, mapMinimum);
      }
      await page.locator('[data-sheet-close="hospodarstvo"]').click();
      for (const section of ['polya', 'tekhnika', 'pratsivnyky', 'bazar']) {
        if (section === 'bazar' && touch) {
          await page.locator('[data-nav-more]').click();
          await inspectSkeleton(page, null);
          await page.locator('#more-sheet [data-route="bazar"]').click();
        } else await page.locator(`.app-nav [data-route="${section}"]`).click();
        await page.locator(`#${section}-sheet`).waitFor();
        await page.locator('#section-panel[aria-busy="true"]').waitFor({ state: 'detached' });
        await inspectSkeleton(page, null);
      }
      if (touch) {
        await page.locator('[data-nav-more]').click();
        await inspectSkeleton(page, null);
        await page.locator('#more-sheet [data-action="open-settings"]').click();
      } else await page.locator('.app-nav [data-action="open-settings"]').click();
      await page.locator('#settings-sheet').waitFor();
      await inspectSkeleton(page, null);
      expect(await page.locator('#settings-sheet input[type="checkbox"]').count()).toBe(0);
      await page.getByRole('switch', { name: 'Поради агронома' }).click();
      await inspectSkeleton(page, null);
      await page.locator('[data-sheet-close="settings"]').click();
      if (touch) {
        await page.locator('[data-nav-more]').click();
        await page.locator('#more-sheet [data-action="open-journal"]').click();
      } else await page.locator('.app-nav [data-action="open-journal"]').click();
      await page.locator('#journal-sheet').waitFor();
      await inspectSkeleton(page, null);
      expect(errors).toEqual([]);
    } finally { await page.close(); }
  }, 120_000);
});
