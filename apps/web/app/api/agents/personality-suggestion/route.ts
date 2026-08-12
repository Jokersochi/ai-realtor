import { agentPersonalitySuggestionSchema } from "@ai-realtor/shared";
import { generateAgentPersonalityWithAdapter } from "@/lib/adapters/agent-personality";
import { validationError, jsonOk } from "@/lib/http";
import { requireUserForRequest } from "@/lib/supabase-server";

export async function POST(req: Request) {
  const auth = await requireUserForRequest(req);
  if (auth.response) return auth.response;

  const parsed = agentPersonalitySuggestionSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return validationError(parsed.error);

  const result = await generateAgentPersonalityWithAdapter(parsed.data);
  return jsonOk(result);
}
