import { PILOT_PROPERTY_ID, type IntegrationHealth } from "@ai-realtor/shared";
import { jsonOk } from "@/lib/http";
import { isSupabaseConfigured, serviceClient } from "@/lib/supabase-server";

export async function GET() {
  const health: IntegrationHealth = {
    supabase: isSupabaseConfigured() ? "ok" : "not_configured",
    seed: "unknown",
    openai: process.env.OPENAI_API_KEY ? "configured" : "not_configured",
    telegram: process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_OWNER_CHAT_ID ? "configured" : "not_configured",
    whatsapp: process.env.WHATSAPP_PROVIDER && process.env.WHATSAPP_PROVIDER !== "stub" ? "configured" : "not_configured",
    n8n: process.env.N8N_BASE_URL && process.env.N8N_WEBHOOK_SECRET ? "configured" : "not_configured",
  };

  if (isSupabaseConfigured()) {
    try {
      const { data } = await serviceClient()
        .from("properties")
        .select("id")
        .eq("id", PILOT_PROPERTY_ID)
        .maybeSingle();
      health.seed = data ? "ok" : "missing";
    } catch {
      health.supabase = "error";
      health.seed = "unknown";
    }
  }

  return jsonOk({ health });
}
