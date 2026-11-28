// Copies /shared into supabase/functions/_shared so the Edge Function bundle contains it.
// /shared stays the single source of truth; _shared is generated (gitignored).
import { cpSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("..", import.meta.url));
rmSync(`${root}supabase/functions/_shared`, { recursive: true, force: true });
cpSync(`${root}shared`, `${root}supabase/functions/_shared`, { recursive: true });
console.log("synced shared -> supabase/functions/_shared");
