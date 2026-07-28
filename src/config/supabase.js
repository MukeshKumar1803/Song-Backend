import { createClient } from "@supabase/supabase-js";
import dotenv from "dotenv";
dotenv.config();

// Public client — used for auth operations (server-side: no auto-refresh)
export const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_ANON_KEY,
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  }
);

// Admin client — used for server-side operations (bypasses RLS, no auto-refresh)
export const supabaseAdmin = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY,
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  }
);