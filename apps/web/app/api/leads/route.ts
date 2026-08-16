import { NextRequest } from "next/server";
import { PILOT_PROPERTY_ID } from "@ai-realtor/shared";
import { correlationContext } from "@/lib/correlation";
import { jsonError, jsonOk } from "@/lib/http";
import { listLeads } from "@/lib/services/lead-service";
import { requireUserOrAutomation } from "@/lib/supabase-server";

export async function GET(req: NextRequest) {
  const correlation = correlationContext(req);
  const auth = await requireUserOrAutomation(req);
  if (auth.response) return auth.response;
  const propertyId =
    req.nextUrl.searchParams.get("property_id") ?? (auth.mode === "automation" ? PILOT_PROPERTY_ID : null);

  const { data, error } = await listLeads(auth.sb, propertyId);
  if (error) {
    return jsonError("database_error", 500, error.message, "Failed to load leads.", correlation.correlationId);
  }
  return jsonOk({ leads: data ?? [] }, 200, correlation.correlationId);
}
