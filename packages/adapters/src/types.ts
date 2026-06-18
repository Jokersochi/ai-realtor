import type { IncomingMessage, ListingPlatform, Property, PublishResult } from '@ai-realtor/shared';

export interface PlatformCredentials {
  login: string;
  password: string;
  totpSecret?: string;
  cookies?: string;
}

export interface PublishInput {
  property: Property;
  credentials: PlatformCredentials;
  proxyUrl?: string;
  onScreenshot?: (buf: Buffer, label: string) => Promise<void>;
}

export interface UpdateListingInput {
  externalId: string;
  credentials: PlatformCredentials;
  changes: Partial<{
    priceKopecks: number;
    description: string;
    photos: string[];
    isActive: boolean;
  }>;
  proxyUrl?: string;
}

export interface FetchMessagesInput {
  credentials: PlatformCredentials;
  since?: Date;
  proxyUrl?: string;
}

export interface SendMessageInput {
  externalThreadId: string;
  text: string;
  credentials: PlatformCredentials;
  proxyUrl?: string;
}

/**
 * Единый интерфейс для всех площадок.
 * Реализации: AvitoAdapter, CianAdapter, DomklikAdapter, YandexRealtyAdapter.
 */
export interface PlatformAdapter {
  readonly platform: ListingPlatform;

  /** Опубликовать новое объявление. */
  publish(input: PublishInput): Promise<PublishResult>;

  /** Обновить существующее. */
  update(input: UpdateListingInput): Promise<PublishResult>;

  /** Архивировать / снять с публикации. */
  archive(
    externalId: string,
    credentials: PlatformCredentials,
    opts?: { proxyUrl?: string },
  ): Promise<{ ok: boolean; error?: string }>;

  /** Получить новые сообщения (входящие лиды). */
  fetchMessages(input: FetchMessagesInput): Promise<IncomingMessage[]>;

  /** Отправить ответ покупателю. */
  sendMessage(input: SendMessageInput): Promise<{ ok: boolean; error?: string }>;

  /** Проверить валидность кредов (вызывается при добавлении). */
  verifyCredentials(credentials: PlatformCredentials): Promise<{ ok: boolean; error?: string }>;
}

export class AdapterError extends Error {
  constructor(
    message: string,
    public readonly platform: ListingPlatform,
    public readonly retryable: boolean = false,
    public readonly cause?: unknown,
  ) {
    super(message);
    this.name = 'AdapterError';
  }
}
