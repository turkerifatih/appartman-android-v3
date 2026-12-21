import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
};

function reply(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: cors });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);

  try {
    const { user_id } = await req.json();
    if (typeof user_id !== "string" ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(user_id)) {
      return reply({ error: "Geçersiz hesap kimliği." }, 400);
    }

    const url = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !serviceKey) return reply({ error: "Sunucu yapılandırması eksik." }, 500);

    const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await admin.auth.admin.getUserById(user_id);
    if (error || !data?.user) return reply({ error: "Hesap bulunamadı." }, 404);

    const user = data.user;
    const createdAt = new Date(user.created_at).getTime();
    if (!Number.isFinite(createdAt)) return reply({ error: "Hesap oluşturulma zamanı okunamadı." }, 500);

    const expiresAt = createdAt + 7 * 24 * 60 * 60 * 1000;
    const serverNow = Date.now();
    const verified = Boolean(user.email_confirmed_at);
    const status = verified ? "verified" : (serverNow < expiresAt ? "trial" : "expired");

    return reply({
      status,
      allowed: status === "trial",
      verified,
      created_at: new Date(createdAt).toISOString(),
      expires_at: new Date(expiresAt).toISOString(),
      server_now: new Date(serverNow).toISOString(),
      remaining_seconds: status === "trial" ? Math.max(0, Math.floor((expiresAt - serverNow) / 1000)) : 0,
      policy_days: 7,
    });
  } catch (_error) {
    return reply({ error: "Deneme erişimi kontrol edilemedi." }, 400);
  }
});