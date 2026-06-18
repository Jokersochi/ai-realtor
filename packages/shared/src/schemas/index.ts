import { z } from 'zod';
import {
  LEAD_STAGES,
  LISTING_PLATFORMS,
  LISTING_STATUSES,
  MEMBERSHIP_ROLES,
  MESSAGE_ROLES,
  PROPERTY_TYPES,
  SUBSCRIPTION_PLANS,
  DOCUMENT_TYPES,
} from '../constants/index.js';

/* ---------- Базовые ---------- */

export const idSchema = z.string().uuid();
export const timestampSchema = z.string().datetime();
export const rubleAmountSchema = z
  .number()
  .int()
  .nonnegative()
  .describe('Сумма в копейках (чтобы избежать ошибок с плавающей точкой)');

export const phoneRuSchema = z
  .string()
  .regex(/^\+7\d{10}$/, 'Номер должен быть в формате +7XXXXXXXXXX');

/* ---------- Адрес ---------- */

export const addressSchema = z.object({
  fullText: z.string().min(5).max(500),
  city: z.string().min(1).max(100),
  district: z.string().max(100).optional(),
  street: z.string().max(200).optional(),
  house: z.string().max(20).optional(),
  apartment: z.string().max(20).optional(),
  postalCode: z.string().regex(/^\d{6}$/).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
});

/* ---------- Объект недвижимости ---------- */

export const propertyAttributesSchema = z.object({
  totalArea: z.number().positive().max(100_000).describe('Общая площадь, м²'),
  livingArea: z.number().positive().optional(),
  kitchenArea: z.number().positive().optional(),
  rooms: z.number().int().min(0).max(20).optional(),
  floor: z.number().int().min(-5).max(200).optional(),
  totalFloors: z.number().int().min(1).max(200).optional(),
  ceilingHeight: z.number().positive().max(10).optional(),
  buildYear: z.number().int().min(1700).max(2100).optional(),
  buildingType: z
    .enum(['panel', 'brick', 'monolith', 'block', 'wood', 'other'])
    .optional(),
  renovation: z.enum(['none', 'cosmetic', 'euro', 'designer']).optional(),
  balcony: z.boolean().optional(),
  parking: z.enum(['none', 'street', 'garage', 'underground']).optional(),
  hasElevator: z.boolean().optional(),
  cadastralNumber: z.string().max(30).optional(),
});

export const propertyPhotoSchema = z.object({
  url: z.string().url(),
  order: z.number().int().nonnegative(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  caption: z.string().max(200).optional(),
});

export const propertySchema = z.object({
  id: idSchema.optional(),
  agencyId: idSchema,
  type: z.enum(PROPERTY_TYPES),
  title: z.string().min(3).max(200),
  description: z.string().min(10).max(10_000),
  priceKopecks: rubleAmountSchema,
  currency: z.literal('RUB').default('RUB'),
  address: addressSchema,
  attributes: propertyAttributesSchema,
  photos: z.array(propertyPhotoSchema).max(50),
  isActive: z.boolean().default(true),
});

export const createPropertyInputSchema = propertySchema.omit({ id: true, agencyId: true });
export const updatePropertyInputSchema = createPropertyInputSchema.partial();

export type Property = z.infer<typeof propertySchema>;
export type CreatePropertyInput = z.infer<typeof createPropertyInputSchema>;
export type UpdatePropertyInput = z.infer<typeof updatePropertyInputSchema>;

/* ---------- Листинг на платформе ---------- */

export const listingSchema = z.object({
  id: idSchema.optional(),
  propertyId: idSchema,
  platform: z.enum(LISTING_PLATFORMS),
  status: z.enum(LISTING_STATUSES),
  externalId: z.string().max(200).nullable().optional(),
  externalUrl: z.string().url().nullable().optional(),
  publishedAt: timestampSchema.nullable().optional(),
  lastSyncedAt: timestampSchema.nullable().optional(),
  errorMessage: z.string().max(2_000).nullable().optional(),
  views: z.number().int().nonnegative().default(0),
  contacts: z.number().int().nonnegative().default(0),
});

export type Listing = z.infer<typeof listingSchema>;

/* ---------- Лид ---------- */

export const leadSchema = z.object({
  id: idSchema.optional(),
  agencyId: idSchema,
  propertyId: idSchema,
  listingId: idSchema.nullable().optional(),
  platform: z.enum(LISTING_PLATFORMS),
  stage: z.enum(LEAD_STAGES).default('new'),
  contactName: z.string().max(200).nullable().optional(),
  contactPhone: phoneRuSchema.nullable().optional(),
  contactEmail: z.string().email().nullable().optional(),
  externalContactId: z.string().max(200).nullable().optional(),
  score: z.number().int().min(0).max(100).default(0),
  budgetKopecks: rubleAmountSchema.nullable().optional(),
  aiPausedByUser: z.boolean().default(false),
  notes: z.string().max(5_000).nullable().optional(),
});

export type Lead = z.infer<typeof leadSchema>;

/* ---------- Диалог и сообщения ---------- */

export const messageSchema = z.object({
  id: idSchema.optional(),
  conversationId: idSchema,
  role: z.enum(MESSAGE_ROLES),
  content: z.string().max(20_000),
  tokensIn: z.number().int().nonnegative().default(0),
  tokensOut: z.number().int().nonnegative().default(0),
  costUsdMicros: z.number().int().nonnegative().default(0).describe('Стоимость в 1/1e6 USD'),
  toolCalls: z.array(z.unknown()).nullable().optional(),
  createdAt: timestampSchema.optional(),
});

export type Message = z.infer<typeof messageSchema>;

export const conversationSchema = z.object({
  id: idSchema.optional(),
  leadId: idSchema,
  platform: z.enum(LISTING_PLATFORMS),
  externalThreadId: z.string().max(200).nullable().optional(),
  lastActivityAt: timestampSchema.optional(),
});

export type Conversation = z.infer<typeof conversationSchema>;

/* ---------- Agency / User / Membership ---------- */

export const agencySchema = z.object({
  id: idSchema.optional(),
  name: z.string().min(2).max(200),
  slug: z
    .string()
    .min(2)
    .max(50)
    .regex(/^[a-z0-9-]+$/, 'Только строчные латинские буквы, цифры и дефисы'),
  inn: z.string().regex(/^\d{10}(\d{2})?$/).nullable().optional(),
  ogrn: z.string().regex(/^\d{13}(\d{2})?$/).nullable().optional(),
  legalAddress: z.string().max(500).nullable().optional(),
  contactPhone: phoneRuSchema.nullable().optional(),
  contactEmail: z.string().email().nullable().optional(),
  websiteUrl: z.string().url().nullable().optional(),
  logoUrl: z.string().url().nullable().optional(),
});

export type Agency = z.infer<typeof agencySchema>;

export const membershipSchema = z.object({
  id: idSchema.optional(),
  agencyId: idSchema,
  userId: idSchema,
  role: z.enum(MEMBERSHIP_ROLES),
  isActive: z.boolean().default(true),
});

export type Membership = z.infer<typeof membershipSchema>;

/* ---------- Подписка ---------- */

export const subscriptionSchema = z.object({
  id: idSchema.optional(),
  agencyId: idSchema,
  plan: z.enum(SUBSCRIPTION_PLANS),
  status: z.enum(['trialing', 'active', 'past_due', 'canceled', 'unpaid']),
  currentPeriodStart: timestampSchema,
  currentPeriodEnd: timestampSchema,
  trialEndsAt: timestampSchema.nullable().optional(),
  yukassaPaymentMethodId: z.string().max(200).nullable().optional(),
  cancelAtPeriodEnd: z.boolean().default(false),
  tokensUsedThisPeriod: z.number().int().nonnegative().default(0),
});

export type Subscription = z.infer<typeof subscriptionSchema>;

/* ---------- Документы ---------- */

export const documentSchema = z.object({
  id: idSchema.optional(),
  agencyId: idSchema,
  leadId: idSchema.nullable().optional(),
  propertyId: idSchema.nullable().optional(),
  type: z.enum(DOCUMENT_TYPES),
  title: z.string().max(500),
  pdfUrl: z.string().url(),
  data: z.record(z.unknown()),
  signedAt: timestampSchema.nullable().optional(),
  signatureProvider: z.enum(['sber_sign', 'kontur', 'krypto_pro', 'manual']).nullable().optional(),
});

export type Document = z.infer<typeof documentSchema>;

/* ---------- Onboarding форма ---------- */

export const onboardingSchema = z.object({
  agency: agencySchema.omit({ id: true }),
  ownerName: z.string().min(2).max(200),
  ownerPhone: phoneRuSchema,
  acceptedTerms: z.literal(true, {
    errorMap: () => ({ message: 'Необходимо принять условия использования' }),
  }),
  acceptedPrivacy: z.literal(true, {
    errorMap: () => ({ message: 'Необходимо согласие на обработку персональных данных (152-ФЗ)' }),
  }),
});

export type OnboardingInput = z.infer<typeof onboardingSchema>;

/* ---------- ЮKassa webhook ---------- */

export const yukassaWebhookSchema = z.object({
  type: z.literal('notification'),
  event: z.enum([
    'payment.succeeded',
    'payment.waiting_for_capture',
    'payment.canceled',
    'refund.succeeded',
  ]),
  object: z.object({
    id: z.string(),
    status: z.string(),
    amount: z.object({ value: z.string(), currency: z.string() }),
    paid: z.boolean().optional(),
    metadata: z.record(z.string()).optional(),
    payment_method: z
      .object({ id: z.string(), saved: z.boolean(), type: z.string() })
      .optional(),
  }),
});

export type YukassaWebhook = z.infer<typeof yukassaWebhookSchema>;
