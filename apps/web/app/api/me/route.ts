import { jsonOk } from "@/lib/http";
import { requireUser } from "@/lib/supabase-server";

export async function GET() {
  const auth = await requireUser();
  if (auth.response) return auth.response;

  return jsonOk({
    user: auth.user,
  });
}
