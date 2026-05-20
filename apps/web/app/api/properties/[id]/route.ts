import { propertyUpdateSchema } from "@ai-realtor/shared";
import { audit } from "@/lib/audit";
import { jsonError, jsonOk, validationError } from "@/lib/http";
import { getProperty, updateProperty } from "@/lib/services/property-service";
import { requireUser, requireUserForRequest } from "@/lib/supabase-server";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: RouteContext) {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const { id } = await params;

  const { data, error } = await getProperty(auth.sb, id);
  if (error) return jsonError("database_error", 500, error.message, "Failed to load property.");
  if (!data) return jsonError("property_not_found", 404, undefined, "Property not found.");
  return jsonOk({ property: data });
}

export async function PATCH(req: Request, { params }: RouteContext) {
  const auth = await requireUserForRequest(req);
  if (auth.response) return auth.response;
  const { id } = await params;

  const parsed = propertyUpdateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return validationError(parsed.error);

  const { data, error } = await updateProperty(auth.sb, id, parsed.data);
  if (error) return jsonError("database_error", 500, error.message, "Failed to update property.");

  await audit("property", id, "property.updated", { fields: Object.keys(parsed.data), owner_id: auth.user.id });
  return jsonOk({ property: data });
}
