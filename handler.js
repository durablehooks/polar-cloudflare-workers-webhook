// Authenticate the original bytes before interpreting the signed payload.
import { Webhook } from "standardwebhooks";

export async function handle(request, env) {
  if (request.method !== "POST") return new Response(null, { status: 405 });
  const secret = env.POLAR_WEBHOOK_SECRET;
  if (!secret) return new Response(null, { status: 503 });
  const body = await request.text();
  let event;
  try {
    event = new Webhook(secret).verify(
      body,
      Object.fromEntries(request.headers),
    );
  } catch {
    return new Response(null, { status: 401 });
  }
  if (!event || typeof event !== "object")
    return new Response(null, { status: 400 });
  if (event.type !== "order.paid") return new Response(null, { status: 204 });
  const id = event.data?.id;
  const value = event.data?.product_id;
  if (typeof id !== "string" || !id || typeof value !== "string" || !value)
    return new Response(null, { status: 400 });

  // The unique business key makes concurrent retries safe in a single write.
  const result = await env.DB.prepare(
    "INSERT INTO entitlements (order_id, product_id) VALUES (?, ?) ON CONFLICT (order_id) DO NOTHING",
  )
    .bind(id, value)
    .run();
  const created = result.meta.changes === 1;
  return new Response(null, { status: created ? 201 : 200 });
}
