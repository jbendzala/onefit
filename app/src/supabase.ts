import "react-native-url-polyfill/auto";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient } from "@supabase/supabase-js";

/** Public values (safe to ship): project URL + publishable key. Set in app/.env. */
export const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? "";
export const SUPABASE_KEY = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { storage: AsyncStorage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false },
});

/**
 * Every tester gets an anonymous account on first launch (no sign-up form). Their meals
 * are tied to it by RLS. Later we can let them link an email to keep data across devices.
 */
export async function accessToken(): Promise<string> {
  if (!SUPABASE_URL || !SUPABASE_KEY) throw new Error("Chybí EXPO_PUBLIC_SUPABASE_URL / _PUBLISHABLE_KEY v app/.env");
  const { data } = await supabase.auth.getSession();
  if (data.session) return data.session.access_token;
  const { data: signed, error } = await supabase.auth.signInAnonymously();
  if (error || !signed.session) throw new Error(`Přihlášení selhalo: ${error?.message ?? "bez session"}`);
  return signed.session.access_token;
}
