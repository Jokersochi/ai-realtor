import type { ListingPlatform } from '../constants/index.js';

/**
 * Результат попытки публикации на платформе.
 */
export type PublishResult =
  | {
      ok: true;
      platform: ListingPlatform;
      externalId: string;
      externalUrl: string;
      publishedAt: Date;
    }
  | {
      ok: false;
      platform: ListingPlatform;
      error: string;
      retryable: boolean;
      screenshotUrl?: string;
    };

/**
 * Входящее сообщение с платформы.
 */
export interface IncomingMessage {
  platform: ListingPlatform;
  externalThreadId: string;
  externalContactId: string;
  contactName?: string;
  contactPhone?: string;
  text: string;
  receivedAt: Date;
  attachments?: Array<{ url: string; type: string }>;
}

/**
 * Входные данные для агент-тула Anthropic.
 */
export interface ToolContext {
  agencyId: string;
  leadId: string;
  propertyId: string;
  conversationId: string;
  userId?: string;
}

/**
 * Результат вызова агент-тула (возвращается обратно в Claude tool_result).
 */
export interface ToolResult {
  ok: boolean;
  data?: unknown;
  error?: string;
}

/**
 * Элемент ответа RAG-поиска.
 */
export interface RagChunk {
  id: string;
  content: string;
  metadata: Record<string, string | number | boolean>;
  score: number;
}

/**
 * Ошибка API в формате RFC 7807.
 */
export interface ApiError {
  type: string;
  title: string;
  status: number;
  detail?: string;
  instance?: string;
  code?: string;
}
