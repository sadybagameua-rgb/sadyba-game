export function shouldRegisterServiceWorker(env: { prod: boolean; hasServiceWorker: boolean; webdriver: boolean; protocol: string; hostname: string }): boolean {
  return env.prod && env.hasServiceWorker && !env.webdriver
    && (env.protocol === 'https:' || env.hostname === 'localhost' || env.hostname === '127.0.0.1');
}

export function registerServiceWorker(): void {
  if (!shouldRegisterServiceWorker({
    prod: import.meta.env.PROD, hasServiceWorker: 'serviceWorker' in navigator, webdriver: navigator.webdriver,
    protocol: location.protocol, hostname: location.hostname,
  })) return;
  void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL })
    .catch((error: unknown) => console.warn('Не вдалося зареєструвати сервісний працівник:', error));
}
