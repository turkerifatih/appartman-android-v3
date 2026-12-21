import "jsr:@supabase/functions-js/edge-runtime.d.ts";

// APPartman 3.3.1: address catalog integration has been retired.
// Address details are entered manually in the app.
Deno.serve((_req: Request) => new Response(
  JSON.stringify({ error: "Adres kataloğu kaldırılmıştır. Adres bilgilerini uygulama içinde manuel girin.", status: "disabled" }),
  { status: 410, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } },
));
