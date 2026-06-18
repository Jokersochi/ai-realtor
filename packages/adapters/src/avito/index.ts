import type { IncomingMessage, ListingPlatform, PublishResult } from '@ai-realtor/shared';
import type { BrowserContext, Page } from 'playwright';
import { createContext } from '../browser.js';
import {
  AdapterError,
  type FetchMessagesInput,
  type PlatformAdapter,
  type PlatformCredentials,
  type PublishInput,
  type SendMessageInput,
  type UpdateListingInput,
} from '../types.js';
import { buildAvitoFormPayload } from './forms.js';

/**
 * Avito-адаптер на Playwright.
 *
 * ВНИМАНИЕ: Avito активно борется с ботами. Этот адаптер — заготовка с правильной
 * структурой шагов; селекторы и anti-bot стратегии требуют калибровки на реальных
 * аккаунтах с резидентными прокси. Для Phase 0 MVP:
 *   1. Публикация через web-форму авторизованного пользователя.
 *   2. Чтение входящих сообщений через /messenger.
 *   3. Отправка ответов через ту же форму чата.
 *
 * Все шаги логируются, скриншоты сохраняются на каждом этапе для отладки.
 */
export class AvitoAdapter implements PlatformAdapter {
  readonly platform: ListingPlatform = 'avito';

  async publish(input: PublishInput): Promise<PublishResult> {
    const ctx = await createContext({ proxyUrl: input.proxyUrl, cookies: input.credentials.cookies });
    try {
      await this.login(ctx, input.credentials, input.onScreenshot);
      const page = await ctx.newPage();
      await page.goto('https://www.avito.ru/additem', { waitUntil: 'domcontentloaded', timeout: 45_000 });
      await this.screenshot(page, 'publish-additem-loaded', input.onScreenshot);

      const payload = buildAvitoFormPayload(input.property);
      await this.fillPublishForm(page, payload);
      await this.screenshot(page, 'publish-form-filled', input.onScreenshot);

      await page.getByRole('button', { name: /разместить|продолжить/i }).first().click({ timeout: 10_000 });
      await page.waitForURL(/\/items\/|\/publication\/success/i, { timeout: 60_000 });
      await this.screenshot(page, 'publish-success', input.onScreenshot);

      const url = page.url();
      const m = url.match(/items\/([a-zA-Z0-9_-]+)/);
      const externalId = m?.[1] ?? `avito_${Date.now()}`;

      return {
        ok: true,
        platform: this.platform,
        externalId,
        externalUrl: url,
        publishedAt: new Date(),
      };
    } catch (err) {
      const error = err as Error;
      return {
        ok: false,
        platform: this.platform,
        error: error.message,
        retryable: !error.message.toLowerCase().includes('заблок'),
      };
    } finally {
      await ctx.close();
    }
  }

  async update(input: UpdateListingInput): Promise<PublishResult> {
    const ctx = await createContext({ proxyUrl: input.proxyUrl, cookies: input.credentials.cookies });
    try {
      await this.login(ctx, input.credentials);
      const page = await ctx.newPage();
      await page.goto(`https://www.avito.ru/items/${input.externalId}/edit`, {
        waitUntil: 'domcontentloaded',
      });

      if (input.changes.priceKopecks != null) {
        const priceRub = Math.round(input.changes.priceKopecks / 100);
        const priceInput = page.locator('input[name="price"], input[data-marker="price"]');
        await priceInput.fill(String(priceRub));
      }
      if (input.changes.description) {
        const descArea = page.locator('textarea[name="description"]');
        await descArea.fill(input.changes.description);
      }
      if (input.changes.isActive === false) {
        await page.getByRole('button', { name: /снять с публикации|деактивировать/i }).click();
      } else {
        await page.getByRole('button', { name: /сохранить|обновить/i }).click();
      }

      return {
        ok: true,
        platform: this.platform,
        externalId: input.externalId,
        externalUrl: `https://www.avito.ru/items/${input.externalId}`,
        publishedAt: new Date(),
      };
    } catch (err) {
      return {
        ok: false,
        platform: this.platform,
        error: (err as Error).message,
        retryable: true,
      };
    } finally {
      await ctx.close();
    }
  }

  async archive(
    externalId: string,
    credentials: PlatformCredentials,
    opts?: { proxyUrl?: string },
  ): Promise<{ ok: boolean; error?: string }> {
    const result = await this.update({
      externalId,
      credentials,
      changes: { isActive: false },
      proxyUrl: opts?.proxyUrl,
    });
    return result.ok ? { ok: true } : { ok: false, error: result.error };
  }

  async fetchMessages(input: FetchMessagesInput): Promise<IncomingMessage[]> {
    const ctx = await createContext({ proxyUrl: input.proxyUrl, cookies: input.credentials.cookies });
    try {
      await this.login(ctx, input.credentials);
      const page = await ctx.newPage();
      await page.goto('https://www.avito.ru/profile/messenger', { waitUntil: 'domcontentloaded' });

      // Avito использует внутренний XHR. Перехватываем ответ со списком чатов.
      const chatsResponse = await page.waitForResponse(
        (r) => r.url().includes('/api/') && r.url().includes('channels') && r.status() === 200,
        { timeout: 20_000 },
      );
      const chatsJson = (await chatsResponse.json()) as {
        channels?: Array<{
          id: string;
          last_message?: {
            created?: number;
            content?: { text?: string };
            author_id?: string;
          };
          users?: Array<{ id: string; name?: string }>;
          context?: { value?: { id?: string; title?: string } };
        }>;
      };

      const messages: IncomingMessage[] = [];
      const sinceTs = input.since ? input.since.getTime() / 1000 : 0;

      for (const ch of chatsJson.channels ?? []) {
        const lm = ch.last_message;
        if (!lm?.content?.text || !lm.created) continue;
        if (lm.created < sinceTs) continue;
        // Сообщение от покупателя — у нас (риелтора) другой author_id; полноценная
        // идентификация требует знать own user_id; в Phase 0 сохраняем все, фильтрация в БД.
        const contact = ch.users?.find((u) => u.id === lm.author_id);
        messages.push({
          platform: this.platform,
          externalThreadId: ch.id,
          externalContactId: contact?.id ?? lm.author_id ?? 'unknown',
          contactName: contact?.name,
          text: lm.content.text,
          receivedAt: new Date(lm.created * 1000),
        });
      }

      return messages;
    } finally {
      await ctx.close();
    }
  }

  async sendMessage(input: SendMessageInput): Promise<{ ok: boolean; error?: string }> {
    const ctx = await createContext({ proxyUrl: input.proxyUrl, cookies: input.credentials.cookies });
    try {
      await this.login(ctx, input.credentials);
      const page = await ctx.newPage();
      await page.goto(`https://www.avito.ru/profile/messenger/channel/${input.externalThreadId}`, {
        waitUntil: 'domcontentloaded',
      });
      const textarea = page.locator('textarea[data-marker="message-input/input"], textarea[placeholder*="Сообщение"]');
      await textarea.fill(input.text);
      await textarea.press('Enter');
      await page.waitForTimeout(1500);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: (err as Error).message };
    } finally {
      await ctx.close();
    }
  }

  async verifyCredentials(credentials: PlatformCredentials): Promise<{ ok: boolean; error?: string }> {
    const ctx = await createContext({ cookies: credentials.cookies });
    try {
      await this.login(ctx, credentials);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: (err as Error).message };
    } finally {
      await ctx.close();
    }
  }

  /* ------------------ private ------------------ */

  private async login(
    ctx: BrowserContext,
    creds: PlatformCredentials,
    onScreenshot?: (buf: Buffer, label: string) => Promise<void>,
  ): Promise<void> {
    const page = await ctx.newPage();
    await page.goto('https://www.avito.ru/profile', { waitUntil: 'domcontentloaded' });

    // Если уже залогинены по cookies — сразу выходим.
    if (!/\/login/.test(page.url())) return;

    await page.goto('https://www.avito.ru/login', { waitUntil: 'domcontentloaded' });
    await this.screenshot(page, 'login-page', onScreenshot);

    const loginField = page.locator('input[name="login"], input[data-marker="login/input"]');
    await loginField.fill(creds.login);
    const passwordField = page.locator('input[name="password"], input[type="password"]');
    await passwordField.fill(creds.password);

    await page.getByRole('button', { name: /войти/i }).click();

    try {
      await page.waitForURL((url) => !/login/.test(url.toString()), { timeout: 30_000 });
    } catch {
      await this.screenshot(page, 'login-failed', onScreenshot);
      throw new AdapterError('Не удалось авторизоваться в Avito (возможна капча/2FA)', this.platform, true);
    }
    await page.close();
  }

  private async fillPublishForm(
    page: Page,
    payload: ReturnType<typeof buildAvitoFormPayload>,
  ): Promise<void> {
    // Категория → Недвижимость → Продам → Квартира (пример для apartment)
    await page.getByText(payload.categoryPath[0]!).first().click();
    for (const step of payload.categoryPath.slice(1)) {
      await page.getByText(step).first().click();
    }

    await page.locator('input[name="title"]').fill(payload.title);
    await page.locator('textarea[name="description"]').fill(payload.description);
    await page.locator('input[name="price"]').fill(String(payload.priceRub));

    // Адрес (autocomplete)
    const addr = page.locator('input[name="address"], input[data-marker="address/input"]');
    await addr.fill(payload.addressText);
    await page.waitForTimeout(800);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');

    // Характеристики
    for (const [key, value] of Object.entries(payload.attributes)) {
      const loc = page.locator(`input[name="${key}"]`);
      if ((await loc.count()) > 0) await loc.first().fill(String(value));
    }

    // Фото — загрузка через input[type=file]
    if (payload.photoUrls.length > 0) {
      // В Phase 0 фото должны быть уже загружены на наш S3 и доступны по публичному URL,
      // но Avito требует именно upload. Реальная реализация — скачать файлы во временную
      // директорию и setInputFiles. Оставляем как TODO для первой пилотной сессии.
      console.warn('[avito.publish] photo upload is stubbed in Phase 0 — загрузите вручную в UI');
    }
  }

  private async screenshot(
    page: Page,
    label: string,
    onScreenshot?: (buf: Buffer, label: string) => Promise<void>,
  ): Promise<void> {
    if (!onScreenshot) return;
    try {
      const buf = await page.screenshot({ fullPage: false });
      await onScreenshot(buf, `avito-${label}`);
    } catch {
      /* noop */
    }
  }
}
