import "jsr:@supabase/functions-js/edge-runtime.d.ts";

Deno.serve((_req: Request) => new Response(JSON.stringify({
  error: "E-posta doğrulama ve e-posta bağlantısı akışları APPartman tarafından kullanılmamaktadır.",
  status: "retired"
}), {
  status: 410,
  headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
}));
