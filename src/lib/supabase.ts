import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/**
 * The app renders a setup screen instead of crashing when these are missing,
 * so a fresh clone is inspectable before you have a Supabase project.
 */
export const isSupabaseConfigured = Boolean(url && anonKey && !url.includes("YOUR-PROJECT"));

export const supabase = createClient(
  url ?? "https://placeholder.supabase.co",
  anonKey ?? "placeholder-anon-key",
  { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } },
);
