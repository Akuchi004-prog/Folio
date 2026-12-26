import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || "";
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() || "";
// Configuration is deliberately optional for the completely offline guest library.
export const cloud =
  /^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url) &&
  key.startsWith("sb_publishable_")
    ? createClient(url, key, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
        },
      })
    : null;
