import { agentCreateSchema } from "@ai-realtor/shared";
import { audit } from "@/lib/audit";
import { jsonError, jsonOk, validationError } from "@/lib/http";
import { createAgent, listAgents } from "@/lib/services/agent-service";
import { requireUser, requireUserForRequest } from "@/lib/supabase-server";

export async function GET() {
  const auth = await requireUser();
  if (auth.response) return auth.response;

  const { data, error } = await listAgents(auth.sb);
  if (error) return jsonError("database_error", 500, error.message, "Failed to load agents.");
  return jsonOk({ agents: data ?? [] });
}

export async function POST(req: Request) {
  const auth = await requireUserForRequest(req);
  if (auth.response) return auth.response;

  const parsed = agentCreateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return validationError(parsed.error);

  const { data, error } = await createAgent(auth.sb, auth.user.id, parsed.data);
  if (error) return jsonError("database_error", 500, error.message, "Failed to create agent.");

  await audit("agent", data.id, "agent.created", {
    name: data.name,
    specialization: data.specialization,
    owner_id: auth.user.id,
  });

  return jsonOk({ agent: data }, 201);
}
