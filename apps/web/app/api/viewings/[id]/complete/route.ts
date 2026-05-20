import { NextRequest } from "next/server";
import { viewingActionPayloadSchema } from "@ai-realtor/shared";
import { audit } from "@/lib/audit";
import { jsonError, jsonOk, validationError } from "@/lib/http";
import { completeViewing } from "@/lib/services/viewing-service";
import { requireUserOrAutomation } from "@/lib/supabase-server";

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, { params }: RouteContext) {
  const auth = await requireUserOrAutomation(req);
  if (auth.response) return auth.response;
  const { id } = await params;

  const parsed = viewingActionPayloadSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return validationError(parsed.error);

  const isNoShow = parsed.data.no_show === true;
  const result = await completeViewing(auth.sb, id, isNoShow);
  if (result.error) return jsonError("database_error", 500, result.error.message, "Failed to complete viewing.");

  await audit("viewing", id, isNoShow ? "viewing.no_show" : "viewing.completed", {
    lead_id: result.data.lead_id,
    no_show_count: result.no_show_count,
    owner_id: auth.mode === "owner" ? auth.user.id : null,
    actor: auth.mode,
  });

  return jsonOk({ viewing: result.data, no_show_count: result.no_show_count });
}
