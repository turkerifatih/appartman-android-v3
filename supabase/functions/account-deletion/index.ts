import { createHandler } from "./worker.mjs";
Deno.serve(createHandler({
 url:Deno.env.get("SUPABASE_URL")!,
 serviceKey:Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
 publishableKey:Deno.env.get("SUPABASE_ANON_KEY")!
}));
