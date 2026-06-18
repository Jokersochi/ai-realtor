/**
 * Платформы публикации объявлений в РФ/СНГ.
 */
export const LISTING_PLATFORMS = ['avito', 'cian', 'domklik', 'yandex_realty'] as const;
export type ListingPlatform = (typeof LISTING_PLATFORMS)[number];

export const PLATFORM_DISPLAY_NAMES: Record<ListingPlatform, string> = {
  avito: 'Авито',
  cian: 'ЦИАН',
  domklik: 'ДомКлик',
  yandex_realty: 'Яндекс.Недвижимость',
};

/**
 * Стадии воронки продаж.
 */
export const LEAD_STAGES = [
  'new',
  'qualifying',
  'viewing_scheduled',
  'negotiating',
  'deposit_paid',
  'contract_signed',
  'closed_won',
  'closed_lost',
] as const;
export type LeadStage = (typeof LEAD_STAGES)[number];

export const LEAD_STAGE_LABELS: Record<LeadStage, string> = {
  new: 'Новый',
  qualifying: 'Квалификация',
  viewing_scheduled: 'Просмотр назначен',
  negotiating: 'Торг',
  deposit_paid: 'Аванс внесён',
  contract_signed: 'Договор подписан',
  closed_won: 'Сделка закрыта',
  closed_lost: 'Отказ',
};

/**
 * Роли пользователей в агентстве.
 */
export const MEMBERSHIP_ROLES = ['owner', 'admin', 'agent', 'assistant'] as const;
export type MembershipRole = (typeof MEMBERSHIP_ROLES)[number];

export const MEMBERSHIP_ROLE_LABELS: Record<MembershipRole, string> = {
  owner: 'Владелец',
  admin: 'Администратор',
  agent: 'Агент',
  assistant: 'Ассистент',
};

/**
 * Тарифные планы подписки (ЮKassa).
 */
export const SUBSCRIPTION_PLANS = ['starter', 'pro', 'agency', 'enterprise'] as const;
export type SubscriptionPlan = (typeof SUBSCRIPTION_PLANS)[number];

export const SUBSCRIPTION_PLAN_DETAILS: Record<
  SubscriptionPlan,
  {
    name: string;
    priceRub: number;
    propertiesLimit: number;
    aiTokensLimit: number;
    seats: number;
    platforms: ListingPlatform[];
  }
> = {
  starter: {
    name: 'Стартер',
    priceRub: 2_990,
    propertiesLimit: 5,
    aiTokensLimit: 500_000,
    seats: 1,
    platforms: ['avito'],
  },
  pro: {
    name: 'Профи',
    priceRub: 9_990,
    propertiesLimit: 30,
    aiTokensLimit: 3_000_000,
    seats: 3,
    platforms: ['avito', 'cian', 'domklik'],
  },
  agency: {
    name: 'Агентство',
    priceRub: 29_990,
    propertiesLimit: 200,
    aiTokensLimit: 15_000_000,
    seats: 15,
    platforms: ['avito', 'cian', 'domklik', 'yandex_realty'],
  },
  enterprise: {
    name: 'Корпоративный',
    priceRub: 0, // договорной
    propertiesLimit: Number.POSITIVE_INFINITY,
    aiTokensLimit: Number.POSITIVE_INFINITY,
    seats: Number.POSITIVE_INFINITY,
    platforms: ['avito', 'cian', 'domklik', 'yandex_realty'],
  },
};

/**
 * Типы недвижимости.
 */
export const PROPERTY_TYPES = [
  'apartment',
  'room',
  'house',
  'townhouse',
  'land',
  'commercial',
  'garage',
] as const;
export type PropertyType = (typeof PROPERTY_TYPES)[number];

export const PROPERTY_TYPE_LABELS: Record<PropertyType, string> = {
  apartment: 'Квартира',
  room: 'Комната',
  house: 'Дом',
  townhouse: 'Таунхаус',
  land: 'Участок',
  commercial: 'Коммерческое помещение',
  garage: 'Гараж',
};

/**
 * Статусы публикации объявления на платформе.
 */
export const LISTING_STATUSES = [
  'draft',
  'queued',
  'publishing',
  'active',
  'paused',
  'rejected',
  'expired',
  'archived',
] as const;
export type ListingStatus = (typeof LISTING_STATUSES)[number];

/**
 * Типы сообщений в диалоге.
 */
export const MESSAGE_ROLES = ['user', 'assistant', 'system', 'agent'] as const;
export type MessageRole = (typeof MESSAGE_ROLES)[number];

/**
 * Типы документов.
 */
export const DOCUMENT_TYPES = [
  'preliminary_contract',
  'purchase_agreement',
  'deposit_invoice',
  'act_of_acceptance',
  'power_of_attorney',
] as const;
export type DocumentType = (typeof DOCUMENT_TYPES)[number];

export const DOCUMENT_TYPE_LABELS: Record<DocumentType, string> = {
  preliminary_contract: 'Предварительный договор',
  purchase_agreement: 'Договор купли-продажи',
  deposit_invoice: 'Счёт на аванс',
  act_of_acceptance: 'Акт приёма-передачи',
  power_of_attorney: 'Доверенность',
};

/**
 * BullMQ очереди.
 */
export const QUEUE_NAMES = {
  publish: 'publish',
  dialog: 'dialog',
  leads: 'leads',
  docs: 'docs',
  email: 'email',
  embeddings: 'embeddings',
} as const;

/**
 * AI-модели. Версии обновляются по мере релизов Anthropic.
 */
export const AI_MODELS = {
  primary: 'claude-opus-4-5-20250929',
  fast: 'claude-haiku-4-5-20251001',
  vision: 'claude-opus-4-5-20250929',
} as const;

export const LLM_LIMITS = {
  maxTokensPerReply: 1024,
  maxContextTokens: 200_000,
  toolUseMaxIterations: 8,
} as const;
