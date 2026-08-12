export type LeadStatus =
  | "new"
  | "in_conversation"
  | "awaiting_phone"
  | "viewing_requested"
  | "viewing_scheduled"
  | "viewing_confirmed"
  | "viewing_done"
  | "paused"
  | "escalated"
  | "closed";

export type LeadTemperature = "cold" | "warm" | "hot";

export type ViewingStatus =
  | "requested"
  | "awaiting_confirmation"
  | "confirmed"
  | "completed"
  | "cancelled"
  | "no_show";

export type MessageDirection = "inbound" | "outbound" | "internal";
export type DeliveryStatus = "pending" | "sent" | "failed" | "not_configured";
export type AutomationStatus = "started" | "success" | "failed" | "skipped";

export type PropertyPassport = {
  type?: "apartment";
  rooms: number | null;
  area: number | null;
  floor: number | null;
  renovation: string | null;
  documents: string;
  description: string;
};

export type Property = {
  id: string;
  owner_id: string | null;
  assigned_agent_id: string | null;
  title: string;
  address: string;
  price_listing: number;
  price_floor: number;
  passport_json: PropertyPassport;
  created_at: string;
  updated_at: string;
};

export type Lead = {
  id: string;
  property_id: string;
  assigned_agent_id: string | null;
  external_id: string | null;
  source: string;
  name: string | null;
  phone: string | null;
  channel: string;
  first_message: string | null;
  temperature: LeadTemperature;
  status: LeadStatus;
  escalated_to_owner: boolean;
  no_show_count: number;
  manual_confirmation_required: boolean;
  last_message_at: string | null;
  created_at: string;
  updated_at: string;
};

export type LeadMessage = {
  id: string;
  lead_id: string;
  external_message_id: string | null;
  direction: MessageDirection;
  channel: string;
  message_text: string;
  ai_generated: boolean;
  metadata_json: Record<string, unknown>;
  created_at: string;
};

export type Viewing = {
  id: string;
  lead_id: string;
  property_id: string;
  scheduled_at: string;
  ends_at: string;
  status: ViewingStatus;
  confirmation_status: string;
  no_show_flag: boolean;
  confirmed_at: string | null;
  cancelled_at: string | null;
  completed_at: string | null;
  reminder_2h_sent_at: string | null;
  reminder_30m_sent_at: string | null;
  created_at: string;
  updated_at: string;
};

export type AuditLog = {
  id: string;
  entity_type: string;
  entity_id: string;
  action_type: string;
  payload: Record<string, unknown>;
  created_at: string;
};

export type OutboundMessage = {
  id: string;
  lead_id: string | null;
  channel: string;
  recipient: string | null;
  message_text: string;
  status: DeliveryStatus;
  provider: string;
  provider_message_id: string | null;
  error_message: string | null;
  metadata_json: Record<string, unknown>;
  created_at: string;
  sent_at: string | null;
};

export type AutomationRun = {
  id: string;
  workflow_name: string;
  status: AutomationStatus;
  payload_hash: string | null;
  payload_json: Record<string, unknown>;
  error_message: string | null;
  started_at: string;
  finished_at: string | null;
};

export type AiClassificationResult = {
  temperature: LeadTemperature;
  status: Extract<
    LeadStatus,
    "new" | "in_conversation" | "awaiting_phone" | "viewing_requested" | "escalated"
  >;
  should_escalate_to_owner: boolean;
  reasons: string[];
};

export type OwnerSummaryPayload = {
  lead_id?: string;
  property_id?: string;
  client_message: string;
  temperature: LeadTemperature;
  status: LeadStatus;
  ai_actions: string[];
  owner_next_action: string;
  urgency: "low" | "medium" | "high";
};

export type DashboardMetrics = {
  new_leads: number;
  hot_leads: number;
  scheduled_viewings: number;
  confirmed_viewings: number;
  no_show_count: number;
  conversion_hints: string[];
  recommendations: string[];
};

export type SenderResult =
  | { ok: true; provider: "telegram" | "whatsapp"; message_id?: string }
  | { ok: false; provider: "telegram" | "whatsapp"; code: "not_configured" | "send_failed"; message: string };

export type IntegrationHealth = {
  supabase: "ok" | "not_configured" | "error";
  seed: "ok" | "missing" | "unknown";
  openai: "configured" | "not_configured";
  telegram: "configured" | "not_configured";
  whatsapp: "configured" | "not_configured";
  n8n: "configured" | "not_configured";
};

export type ApiErrorResponse = {
  error: string;
  message: string;
  details?: unknown;
  request_id: string;
};

export type ApiSuccessResponse<T> = {
  data: T;
  request_id: string;
};

export type ViewingActionPayload = {
  reason?: string;
  no_show?: boolean;
};
