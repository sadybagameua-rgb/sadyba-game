import { chromium, type Browser, type Page } from 'playwright';
import { createServer, type ViteDevServer } from 'vite';
import { getFreePort } from './freePort';

export async function startLivingWorldBrowser(): Promise<{ server: ViteDevServer; browser: Browser; url: string }> {
  const port = await getFreePort();
  const server = await createServer({ configFile: 'vite.config.ts', logLevel: 'silent',
    server: { host: '127.0.0.1', port, strictPort: true, hmr: false } });
  await server.listen();
  const address = server.httpServer?.address();
  if (!address || typeof address === 'string') throw new Error('VITE_ADDRESS_MISSING');
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
    headless: true, args: ['--no-sandbox'] });
  return { server, browser, url: `http://127.0.0.1:${address.port}/sadyba-game/` };
}
export async function seedLivingWorld(page: Page, save: string): Promise<void> {
  await page.addInitScript((value) => {
    if (!sessionStorage.getItem('living-world-seeded')) {
      localStorage.setItem('sadyba.save.v39', value);
      sessionStorage.setItem('living-world-seeded', '1');
    }
  }, save);
}
