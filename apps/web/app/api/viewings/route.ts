import { NextRequest } from "next/server";
import { PILOT_PROPERTY_ID, viewingCreateSchema } from "@ai-realtor/shared";
import { audit } from "@/lib/audit";
import { jsonError, jsonOk, validationError } from "@/lib/http";
import { suggestViewingSlots } from "@/lib/schedule";
import { createViewing, listViewings } from "@/lib/services/viewing-service";
import { requireUserOrAutomation } from "@/lib/supabase-server";

export async function GET(req: NextRequest) {
  const auth = await requireUserOrAutomation(req);
  if (auth.response) return auth.response;

  const propertyId =
    req.nextUrl.searchParams.get("property_id") ?? (auth.mode === "automation" ? PILOT_PROPERTY_ID : null);
  const suggest = req.nextUrl.searchParams.get("suggest");

  if (suggest === "1") {
    if (!propertyId) return jsonError("property_id_required", 400);
    const slots = await suggestViewingSlots(propertyId, 3, auth.sb);
    return jsonOk({ slots });
  }

  const { data, error } = await listViewings(auth.sb, propertyId);
  if (error) return jsonError("database_error", 500, error.message, "Failed to load viewings.");
  return jsonOk({ viewings: data ?? [] });
}

export async function POST(req: NextRequest) {
  const auth = await requireUserOrAutomation(req);
  if (auth.response) return auth.response;

  const parsed = viewingCreateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return validationError(parsed.error);

  const { data, error } = await createViewing(auth.sb, parsed.data);
  if (error) return jsonError("viewing_create_failed", 422, error.message, "Failed to create viewing.");
  if (!data) return jsonError("viewing_create_failed", 422);

  await audit("viewing", data.id, "viewing.created", {
    lead_id: data.lead_id,
    scheduled_at: data.scheduled_at,
    owner_id: auth.mode === "owner" ? auth.user.id : null,
    actor: auth.mode,
  });

  return jsonOk({ viewing: data }, 201);
}
