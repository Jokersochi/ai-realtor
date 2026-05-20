import { NextRequest } from "next/server";
import { aiClassifyRequestSchema } from "@ai-realtor/shared";
import { classifyLeadWithAdapter } from "@/lib/adapters/openai";
import { getClientIp, jsonError, jsonOk, validationError } from "@/lib/http";
import { checkRateLimit } from "@/lib/rate-limit";
import { requireUserOrAutomation } from "@/lib/supabase-server";

export async function POST(req: NextRequest) {
  const rate = await checkRateLimit(`ai-classify:${getClientIp(req)}`, 60, 60_000);
  if (!rate.ok) return jsonError("rate_limited", 429, { retry_after: rate.retryAfter }, "Too many AI classify requests.");

  const auth = await requireUserOrAutomation(req);
  if (auth.response) return auth.response;

  const parsed = aiClassifyRequestSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return validationError(parsed.error);

  const result = await classifyLeadWithAdapter({
    message: parsed.data.message,
    hasPhone: parsed.data.has_phone,
    propertyContext: parsed.data.property_context,
  });

  return jsonOk(result);
}
