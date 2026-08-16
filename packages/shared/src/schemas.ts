import { z } from "zod";
import { RULES, normalizePhone } from "./rules";
import { buildSlotEnd, hasRequiredSlotDuration, isAtLeastMinLeadTime, isWithinViewingWindow } from "./time";

const safeOpsToken = z.string().min(1).max(160).regex(/^[A-Za-z0-9 _.:/-]+$/);
const safeCorrelationToken = z.string().min(1).max(128).regex(/^[A-Za-z0-9._:/-]+$/);
const safeIdempotencyToken = z.string().min(1).max(512).regex(/^[A-Za-z0-9._:/-]+$/);

export const leadStatusSchema = z.enum([
  "new",
  "in_conversation",
  "awaiting_phone",
  "viewing_requested",
  "viewing_scheduled",
  "viewing_confirmed",
  "viewing_done",
  "paused",
  "escalated",
  "closed",
]);

export const leadTemperatureSchema = z.enum(["cold", "warm", "hot"]);
export const viewingStatusSchema = z.enum(["requested", "awaiting_confirmation", "confirmed", "completed", "cancelled", "no_show"]);
export const messageDirectionSchema = z.enum(["inbound", "outbound", "internal"]);
export const deadLetterStatusSchema = z.enum(["pending", "replaying", "resolved", "discarded"]);
export const n8nFailureClassSchema = z.enum(["network", "timeout", "rate_limit", "server", "client", "unknown"]);

export const propertyPassportSchema = z.object({
  type: z.literal("apartment").optional(),
  rooms: z.number().nullable(),
  area: z.number().nullable(),
  floor: z.number().nullable(),
  renovation: z.string().nullable(),
  documents: z.string().min(1),
  description: z.string().min(1),
});

const propertyBaseSchema = z.object({
  assigned_agent_id: z.string().uuid().nullable().optional(),
  title: z.string().min(3).max(160),
  address: z.string().min(3).max(300),
  price_listing: z.coerce.number().positive(),
  price_floor: z.coerce.number().min(RULES.price.floorRub),
  passport_json: propertyPassportSchema,
});

export const propertyCreateSchema = propertyBaseSchema.refine((value) => value.price_floor <= value.price_listing, {
  path: ["price_floor"],
  message: "price_floor must be less than or equal to price_listing",
});

export const propertyUpdateSchema = propertyBaseSchema.partial().refine(
  (value) =>
    value.price_floor === undefined ||
    value.price_listing === undefined ||
    value.price_floor <= value.price_listing,
  {
    path: ["price_floor"],
    message: "price_floor must be less than or equal to price_listing",
  },
);

export const leadInboundSchema = z.object({
  property_id: z.string().uuid().optional(),
  external_id: z.string().min(1).nullable().optional(),
  source: z.string().min(1).max(80),
  name: z.string().min(1).max(120).nullable().optional(),
  phone: z.string().nullable().optional().transform((value) => normalizePhone(value)),
  channel: z.string().min(1).max(80),
  message: z.string().min(1).max(4000),
  external_message_id: z.string().min(1).nullable().optional(),
});

export const aiClassificationResultSchema = z.object({
  temperature: leadTemperatureSchema,
  status: z.enum(["new", "in_conversation", "awaiting_phone", "viewing_requested", "escalated"]),
  should_escalate_to_owner: z.boolean(),
  reasons: z.array(z.string()).default([]),
});

export const aiClassifyRequestSchema = z.object({
  message: z.string().min(1).max(4000),
  has_phone: z.boolean().default(false),
  property_context: z.record(z.unknown()).optional(),
});

export const aiReplyRequestSchema = z.object({
  lead_id: z.string().uuid().optional(),
  message: z.string().min(1).max(4000),
  has_phone: z.boolean().default(false),
  property: propertyBaseSchema.optional(),
});

export const viewingCreateSchema = z.object({
  lead_id: z.string().uuid(),
  scheduled_at: z.string().datetime(),
  ends_at: z.string().datetime().optional(),
}).transform((value) => {
  const scheduled = new Date(value.scheduled_at);
  const ends = value.ends_at ? new Date(value.ends_at) : buildSlotEnd(scheduled);
  return {
    lead_id: value.lead_id,
    scheduled_at: scheduled.toISOString(),
    ends_at: ends.toISOString(),
  };
}).superRefine((value, context) => {
  const scheduled = new Date(value.scheduled_at);
  const ends = new Date(value.ends_at);
  if (!hasRequiredSlotDuration(scheduled, ends)) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["ends_at"],
      message: `Viewing slot must be exactly ${RULES.viewing.slotMinutes} minutes`,
    });
  }
  if (!isAtLeastMinLeadTime(scheduled)) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["scheduled_at"],
      message: `Viewing must be scheduled at least ${RULES.viewing.minLeadHours} hours ahead`,
    });
  }
  if (!isWithinViewingWindow(scheduled, ends)) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["scheduled_at"],
      message: `Viewing must fit ${RULES.viewing.windowStart}-${RULES.viewing.windowEnd}`,
    });
  }
});

export const leadPatchSchema = z.object({
  assigned_agent_id: z.string().uuid().nullable().optional(),
  name: z.string().min(1).max(120).nullable().optional(),
  phone: z.string().nullable().optional().transform((value) => (value === undefined ? undefined : normalizePhone(value))),
  temperature: leadTemperatureSchema.optional(),
  status: leadStatusSchema.optional(),
  escalated_to_owner: z.boolean().optional(),
  manual_confirmation_required: z.boolean().optional(),
});

export const ownerSummaryPayloadSchema = z.object({
  lead_id: z.string().uuid().optional(),
  property_id: z.string().uuid().optional(),
  client_message: z.string().min(1).max(2000),
  temperature: leadTemperatureSchema,
  status: leadStatusSchema,
  ai_actions: z.array(z.string()).max(8),
  owner_next_action: z.string().min(1).max(500),
  urgency: z.enum(["low", "medium", "high"]),
});

export const outboundMessageSendSchema = z.object({
  lead_id: z.string().uuid().optional(),
  channel: z.enum(["telegram", "whatsapp"]),
  recipient: z.string().min(1).max(120).optional(),
  message_text: z.string().min(1).max(4000),
});

export const viewingActionPayloadSchema = z.object({
  reason: z.string().max(500).optional(),
  no_show: z.boolean().optional(),
});

export const automationRunSchema = z.object({
  workflow_name: z.string().min(1).max(160),
  status: z.enum(["started", "success", "failed", "skipped"]).default("started"),
  payload_hash: z.string().nullable().optional(),
  payload_json: z.record(z.unknown()).default({}),
  error_message: z.string().nullable().optional(),
});

export const n8nFailureSchema = z.object({
  owner_id: z.string().uuid().nullable().optional(),
  environment: z.enum(["development", "test", "staging", "production"]),
  workflow_id: safeOpsToken,
  workflow_name: safeOpsToken,
  execution_id: safeOpsToken,
  failed_node: safeOpsToken,
  operation: safeOpsToken,
  target_path: z.string().min(5).max(300).regex(/^\/api\/[A-Za-z0-9._~!$&'()*+,;=:@%/-]+$/),
  correlation_id: safeCorrelationToken,
  app_request_id: z.string().uuid().nullable().optional(),
  idempotency_key: safeIdempotencyToken.nullable().optional(),
  failure_class: n8nFailureClassSchema,
  http_status: z.number().int().min(100).max(599).nullable().optional(),
  error_code: z.string().min(1).max(120).regex(/^[A-Za-z0-9._:-]+$/).nullable().optional(),
  error_message_redacted: z.string().max(500).nullable().optional(),
  attempt_count: z.number().int().min(1).max(3),
  replay_payload: z.record(z.unknown()),
});

export type PropertyCreate = z.infer<typeof propertyCreateSchema>;
export type PropertyUpdate = z.infer<typeof propertyUpdateSchema>;
export type LeadInbound = z.infer<typeof leadInboundSchema>;
export type ViewingCreate = z.infer<typeof viewingCreateSchema>;
export type LeadPatch = z.infer<typeof leadPatchSchema>;
export type OutboundMessageSend = z.infer<typeof outboundMessageSendSchema>;
export type N8nFailurePayload = z.infer<typeof n8nFailureSchema>;
export type DeadLetterStatus = z.infer<typeof deadLetterStatusSchema>;
