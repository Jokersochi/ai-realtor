import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { requireAutomationSecret, requireSameOrigin } from "./http";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

export function isSupabaseConfigured(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_ANON_KEY && SUPABASE_SERVICE_ROLE_KEY);
}

export function isOwnerAuthConfigured(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
}

export async function userClient(): Promise<SupabaseClient> {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    throw new Error("Supabase Auth is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.");
  }

  const cookieStore = await cookies();
  return createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: {
      get: (name: string) => cookieStore.get(name)?.value,
      set: (name: string, value: string, options: CookieOptions) => {
        try {
          cookieStore.set({ name, value, ...options });
        } catch {
          // Server Components can read but not mutate cookies.
        }
      },
      remove: (name: string, options: CookieOptions) => {
        try {
          cookieStore.set({ name, value: "", ...options, maxAge: 0 });
        } catch {
          // Server Components can read but not mutate cookies.
        }
      },
    },
  }) as SupabaseClient;
}

export function serviceClient(): SupabaseClient {
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error("Supabase service role is not configured. Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.");
  }

  return createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });
}

export async function requireUser(): Promise<
  | { user: { id: string; email?: string }; sb: SupabaseClient; response?: undefined }
  | { response: NextResponse; user?: undefined; sb?: undefined }
> {
  if (!isOwnerAuthConfigured()) {
    return {
      response: NextResponse.json(
        {
          error: "auth_not_configured",
          message: "Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.",
          request_id: crypto.randomUUID(),
        },
        { status: 503 },
      ),
    };
  }

  const sb = await userClient();
  const { data, error } = await sb.auth.getUser();
  if (error || !data.user) {
    return {
      response: NextResponse.json(
        {
          error: "unauthorized",
          message: "Owner authentication is required.",
          request_id: crypto.randomUUID(),
        },
        { status: 401 },
      ),
    };
  }

  const ownerUserId = process.env.SUPABASE_OWNER_USER_ID;
  if (!ownerUserId && process.env.NODE_ENV === "production") {
    return {
      response: NextResponse.json(
        {
          error: "owner_not_configured",
          message: "Set SUPABASE_OWNER_USER_ID for the single-owner production pilot.",
          request_id: crypto.randomUUID(),
        },
        { status: 503 },
      ),
    };
  }

  if (ownerUserId && data.user.id !== ownerUserId) {
    return {
      response: NextResponse.json(
        {
          error: "forbidden_owner",
          message: "This user is not allowed to access the AI Realtor owner console.",
          request_id: crypto.randomUUID(),
        },
        { status: 403 },
      ),
    };
  }

  return {
    user: { id: data.user.id, email: data.user.email ?? undefined },
    sb,
  };
}

export async function requireUserForRequest(req: Request): Promise<
  | { user: { id: string; email?: string }; sb: SupabaseClient; response?: undefined }
  | { response: NextResponse; user?: undefined; sb?: undefined }
> {
  const originError = requireSameOrigin(req);
  if (originError) return { response: originError };
  return requireUser();
}

export async function requireUserOrAutomation(req: NextRequest): Promise<
  | { mode: "owner"; user: { id: string; email?: string }; sb: SupabaseClient; response?: undefined }
  | { mode: "automation"; user?: undefined; sb: SupabaseClient; response?: undefined }
  | { response: NextResponse; mode?: undefined; user?: undefined; sb?: undefined }
> {
  const hasAutomationHeader = req.headers.has("x-ai-realtor-secret");
  const allowLocalBypass = process.env.ALLOW_UNAUTH_WEBHOOKS === "true" && process.env.NODE_ENV !== "production";

  if (hasAutomationHeader || allowLocalBypass) {
    const secretError = requireAutomationSecret(req);
    if (secretError) return { response: secretError };
    return { mode: "automation", sb: serviceClient() };
  }

  const auth = await requireUser();
  if (auth.response) return { response: auth.response };
  const originError = requireSameOrigin(req);
  if (originError) return { response: originError };
  return { mode: "owner", user: auth.user, sb: auth.sb };
}
