import { serviceClient } from "./supabase-server";

export async function audit(
  entityType: string,
  entityId: string,
  actionType: string,
  payload: Record<string, unknown> = {},
): Promise<void> {
  try {
    await serviceClient().from("audit_logs").insert({
      entity_type: entityType,
      entity_id: entityId,
      action_type: actionType,
      payload,
    });
  } catch (error) {
    console.error("[audit] failed", error);
  }
}
