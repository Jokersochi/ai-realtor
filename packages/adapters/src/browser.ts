import { chromium, type Browser, type BrowserContext } from 'playwright';

/**
 * Фабрика Chromium-контекстов для скрейперов.
 *
 * В Phase 0 используется базовый playwright. В Phase 1 заменим на playwright-extra
 * с stealth-плагином, рекапчей-солвером и пулом резидентных прокси.
 *
 * Принципы anti-bot:
 * - userAgent — Chrome 129 на Windows 10, совпадает с viewport 1440x900.
 * - Прокси передаётся per-context (sticky для сессии).
 * - locale ru-RU, timezone Europe/Moscow.
 * - Куки кэшируются между запусками (передаются в credentials.cookies).
 */

export interface LaunchOptions {
  proxyUrl?: string;
  userAgent?: string;
  headless?: boolean;
  cookies?: string;
  storageStatePath?: string;
}

const DEFAULT_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36';

let sharedBrowser: Browser | null = null;

async function getBrowser(headless: boolean): Promise<Browser> {
  if (!sharedBrowser || !sharedBrowser.isConnected()) {
    sharedBrowser = await chromium.launch({
      headless,
      args: [
        '--disable-blink-features=AutomationControlled',
        '--no-sandbox',
        '--disable-dev-shm-usage',
        '--disable-features=IsolateOrigins,site-per-process',
      ],
    });
  }
  return sharedBrowser;
}

export async function createContext(opts: LaunchOptions = {}): Promise<BrowserContext> {
  const browser = await getBrowser(opts.headless ?? true);

  const proxyConfig = opts.proxyUrl ? { server: opts.proxyUrl } : undefined;

  const context = await browser.newContext({
    userAgent: opts.userAgent ?? DEFAULT_UA,
    viewport: { width: 1440, height: 900 },
    locale: 'ru-RU',
    timezoneId: 'Europe/Moscow',
    proxy: proxyConfig,
    storageState: opts.storageStatePath,
    extraHTTPHeaders: {
      'Accept-Language': 'ru-RU,ru;q=0.9,en;q=0.8',
    },
  });

  // Маскируем webdriver и chrome.runtime
  await context.addInitScript(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
    // @ts-expect-error — window.chrome stub
    window.chrome = { runtime: {} };
    const originalQuery = window.navigator.permissions.query.bind(window.navigator.permissions);
    window.navigator.permissions.query = (parameters: PermissionDescriptor) =>
      parameters.name === 'notifications'
        ? Promise.resolve({ state: Notification.permission } as PermissionStatus)
        : originalQuery(parameters);
  });

  if (opts.cookies) {
    try {
      const parsed = JSON.parse(opts.cookies) as Parameters<BrowserContext['addCookies']>[0];
      await context.addCookies(parsed);
    } catch (err) {
      console.warn('[browser] invalid cookies payload, skipping:', (err as Error).message);
    }
  }

  return context;
}

export async function closeSharedBrowser(): Promise<void> {
  if (sharedBrowser) {
    await sharedBrowser.close();
    sharedBrowser = null;
  }
}
