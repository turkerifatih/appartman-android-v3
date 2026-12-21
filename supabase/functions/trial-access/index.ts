import "jsr:@supabase/functions-js/edge-runtime.d.ts";

// APPartman 3.3.1: seven-day trial access has been retired.
// Keep this endpoint as a compatibility response for old app builds.
Deno.serve((_req: Request) => new Response(
  JSON.stringify({ error: "Deneme süresi uygulaması kaldırılmıştır.", status: "disabled" }),
  { status: 410, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } },
));
