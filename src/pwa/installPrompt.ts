export type InstallState = 'available' | 'installed' | 'ios-manual' | 'unavailable';
interface InstallEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}
let pending: InstallEvent | null = null;
let installed = false;

export function installStateFrom(input: { promptAvailable: boolean; standalone: boolean; userAgent: string }): InstallState {
  if (input.standalone) return 'installed';
  if (input.promptAvailable) return 'available';
  if (/iPhone|iPad|iPod/i.test(input.userAgent) && /Safari/i.test(input.userAgent)) return 'ios-manual';
  return 'unavailable';
}
export function installHintText(state: InstallState): string {
  return {
    available: 'Додайте гру на головний екран, щоб запускати її як застосунок.',
    installed: 'Застосунок уже встановлено.',
    'ios-manual': 'У Safari: «Поділитися» → «На початковий екран».',
    unavailable: 'Відкрийте меню браузера й виберіть «Встановити застосунок» або «Додати на головний екран».',
  }[state];
}
export function initInstallPrompt(): void {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    pending = event as InstallEvent;
    window.dispatchEvent(new Event('sadyba-install-change'));
  });
  window.addEventListener('appinstalled', () => {
    pending = null;
    installed = true;
    window.dispatchEvent(new Event('sadyba-install-change'));
  });
}
export function getInstallState(): InstallState {
  return installStateFrom({
    promptAvailable: pending !== null,
    standalone: installed || window.matchMedia('(display-mode: standalone)').matches
      || (navigator as Navigator & { standalone?: boolean }).standalone === true,
    userAgent: navigator.userAgent,
  });
}
export async function promptInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  if (!pending) return 'unavailable';
  const event = pending;
  pending = null;
  await event.prompt();
  return (await event.userChoice).outcome;
}
