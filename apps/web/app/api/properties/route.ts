import { propertyCreateSchema } from "@ai-realtor/shared";
import { audit } from "@/lib/audit";
import { jsonError, jsonOk, validationError } from "@/lib/http";
import { requireUser, requireUserForRequest } from "@/lib/supabase-server";
import { createProperty, listProperties } from "@/lib/services/property-service";

export async function GET() {
  const auth = await requireUser();
  if (auth.response) return auth.response;

  const { data, error } = await listProperties(auth.sb);
  if (error) return jsonError("database_error", 500, error.message, "Failed to load properties.");
  return jsonOk({ properties: data ?? [] });
}

export async function POST(req: Request) {
  const auth = await requireUserForRequest(req);
  if (auth.response) return auth.response;

  const parsed = propertyCreateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return validationError(parsed.error);

  const { data, error } = await createProperty(auth.sb, auth.user.id, parsed.data);
  if (error) return jsonError("database_error", 500, error.message, "Failed to create property.");

  await audit("property", data.id, "property.created", { title: data.title, owner_id: auth.user.id });
  return jsonOk({ property: data }, 201);
}
