import type Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { LEAD_STAGES } from '@ai-realtor/shared';

/**
 * Описания инструментов для Claude в формате Anthropic SDK.
 * Каждый инструмент имеет zod-схему для рантайм-валидации аргументов.
 */

export const scheduleViewingArgs = z.object({
  date: z.string().describe('Дата просмотра в ISO-8601 (YYYY-MM-DDTHH:mm)'),
  confirmed_from_user: z.boolean().describe('Подтвердил ли пользователь явно'),
  notes: z.string().max(500).optional(),
});
export type ScheduleViewingArgs = z.infer<typeof scheduleViewingArgs>;

export const requestRealtorCallbackArgs = z.object({
  phone: z.string().regex(/^\+7\d{10}$/).optional(),
  when: z.enum(['now', 'today', 'tomorrow', 'custom']),
  custom_time: z.string().optional(),
  topic: z.string().max(300),
});
export type RequestRealtorCallbackArgs = z.infer<typeof requestRealtorCallbackArgs>;

export const updateLeadInfoArgs = z.object({
  budget_rub: z.number().int().positive().optional(),
  purpose: z.enum(['own_use', 'investment', 'for_kids', 'other']).optional(),
  payment: z.enum(['cash', 'mortgage', 'trade_in', 'mixed']).optional(),
  timeline: z.enum(['this_week', 'this_month', 'quarter', 'not_urgent']).optional(),
  stage: z.enum(LEAD_STAGES).optional(),
  notes: z.string().max(2000).optional(),
});
export type UpdateLeadInfoArgs = z.infer<typeof updateLeadInfoArgs>;

export const escalateToHumanArgs = z.object({
  reason: z.enum([
    'legal_question',
    'price_negotiation',
    'complaint',
    'off_topic_insistent',
    'high_value_lead',
    'unknown_fact',
    'user_requested',
  ]),
  summary: z.string().max(500),
});
export type EscalateToHumanArgs = z.infer<typeof escalateToHumanArgs>;

export const searchKnowledgeBaseArgs = z.object({
  query: z.string().min(3).max(500),
  top_k: z.number().int().min(1).max(10).default(5),
});
export type SearchKnowledgeBaseArgs = z.infer<typeof searchKnowledgeBaseArgs>;

export const AGENT_TOOLS: Anthropic.Messages.Tool[] = [
  {
    name: 'schedule_viewing',
    description:
      'Записать потенциального покупателя на живой просмотр объекта. Вызывать ТОЛЬКО если покупатель явно подтвердил дату и время.',
    input_schema: {
      type: 'object',
      properties: {
        date: { type: 'string', description: 'Дата и время в ISO-8601 (YYYY-MM-DDTHH:mm)' },
        confirmed_from_user: { type: 'boolean' },
        notes: { type: 'string' },
      },
      required: ['date', 'confirmed_from_user'],
    },
  },
  {
    name: 'request_realtor_callback',
    description: 'Запросить обратный звонок от риелтора. Используй, когда нужен живой контакт.',
    input_schema: {
      type: 'object',
      properties: {
        phone: { type: 'string', description: '+7XXXXXXXXXX если покупатель оставил' },
        when: { type: 'string', enum: ['now', 'today', 'tomorrow', 'custom'] },
        custom_time: { type: 'string' },
        topic: { type: 'string', description: 'Тема звонка (1 предложение)' },
      },
      required: ['when', 'topic'],
    },
  },
  {
    name: 'update_lead_info',
    description:
      'Обновить информацию о лиде в CRM: бюджет, цель покупки, способ оплаты, сроки, стадия воронки. Вызывай КАЖДЫЙ РАЗ, когда узнаёшь что-то новое.',
    input_schema: {
      type: 'object',
      properties: {
        budget_rub: { type: 'integer' },
        purpose: { type: 'string', enum: ['own_use', 'investment', 'for_kids', 'other'] },
        payment: { type: 'string', enum: ['cash', 'mortgage', 'trade_in', 'mixed'] },
        timeline: { type: 'string', enum: ['this_week', 'this_month', 'quarter', 'not_urgent'] },
        stage: { type: 'string', enum: [...LEAD_STAGES] },
        notes: { type: 'string' },
      },
    },
  },
  {
    name: 'escalate_to_human',
    description:
      'Передать диалог живому риелтору. Вызывай при юр. вопросах, жалобах, торге по цене, неизвестных фактах, просьбе пользователя.',
    input_schema: {
      type: 'object',
      properties: {
        reason: {
          type: 'string',
          enum: [
            'legal_question',
            'price_negotiation',
            'complaint',
            'off_topic_insistent',
            'high_value_lead',
            'unknown_fact',
            'user_requested',
          ],
        },
        summary: { type: 'string' },
      },
      required: ['reason', 'summary'],
    },
  },
  {
    name: 'search_knowledge_base',
    description:
      'Поиск по базе знаний об объекте и агентстве (FAQ, документы, история успешных диалогов). Используй ПЕРЕД ответом, если вопрос специфичный.',
    input_schema: {
      type: 'object',
      properties: {
        query: { type: 'string' },
        top_k: { type: 'integer', minimum: 1, maximum: 10, default: 5 },
      },
      required: ['query'],
    },
  },
];

export const TOOL_SCHEMAS = {
  schedule_viewing: scheduleViewingArgs,
  request_realtor_callback: requestRealtorCallbackArgs,
  update_lead_info: updateLeadInfoArgs,
  escalate_to_human: escalateToHumanArgs,
  search_knowledge_base: searchKnowledgeBaseArgs,
} as const;

export type ToolName = keyof typeof TOOL_SCHEMAS;
