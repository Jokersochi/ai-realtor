import { NextRequest } from "next/server";
import { audit } from "@/lib/audit";
import { jsonError, jsonOk } from "@/lib/http";
import { confirmViewing } from "@/lib/services/viewing-service";
import { requireUserOrAutomation } from "@/lib/supabase-server";

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, { params }: RouteContext) {
  const auth = await requireUserOrAutomation(req);
  if (auth.response) return auth.response;
  const { id } = await params;

  const { data, error } = await confirmViewing(auth.sb, id);
  if (error) return jsonError("database_error", 500, error.message, "Failed to confirm viewing.");

  await audit("viewing", id, "viewing.confirmed", {
    lead_id: data.lead_id,
    owner_id: auth.mode === "owner" ? auth.user.id : null,
    actor: auth.mode,
  });
  return jsonOk({ viewing: data });
}
