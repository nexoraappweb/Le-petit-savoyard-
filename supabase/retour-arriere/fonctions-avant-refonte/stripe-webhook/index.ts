// Edge Function « stripe-webhook » (CONSOL DÉPÔT)
// Reçoit les événements Stripe et met à jour orders.payment_status (paid / failed / refunded).
// Sécurité : la session est TOUJOURS relue auprès de Stripe avec la clé secrète avant d'agir (le contenu reçu n'est jamais cru
// sur parole). Si le secret STRIPE_WEBHOOK_SECRET (whsec_…) est défini, la signature Stripe est en plus vérifiée.
//
// Secrets : STRIPE_SECRET_KEY (obligatoire), STRIPE_WEBHOOK_SECRET (optionnel mais recommandé).
// Cette fonction est déployée SANS vérification JWT (Stripe n'envoie pas de jeton Supabase).
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const STRIPE_KEY = Deno.env.get("STRIPE_SECRET_KEY") ?? "";
const WHSEC = Deno.env.get("STRIPE_WEBHOOK_SECRET") ?? "";
const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SESSION_EVENTS = [
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "checkout.session.async_payment_failed",
  "checkout.session.expired",
];

async function stripeGet(path: string) {
  const res = await fetch("https://api.stripe.com/v1" + path, { headers: { Authorization: `Bearer ${STRIPE_KEY}` } });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error?.message ?? "stripe_error");
  return data;
}

async function validSignature(raw: string, header: string, secret: string): Promise<boolean> {
  const items = header.split(",").map((p) => p.trim().split("="));
  const t = items.find((i) => i[0] === "t")?.[1];
  const sigs = items.filter((i) => i[0] === "v1").map((i) => i[1]);
  if (!t || !sigs.length || Math.abs(Date.now() / 1000 - Number(t)) > 300) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${t}.${raw}`));
  const hex = [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return sigs.some((s) => s.length === hex.length && [...s].reduce((d, c, i) => d | (c.charCodeAt(0) ^ hex.charCodeAt(i)), 0) === 0);
}

const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return reply(405, { error: "methode_refusee" });
  if (!STRIPE_KEY) return reply(503, { error: "stripe_non_configure" });
  const raw = await req.text();
  if (WHSEC && !(await validSignature(raw, req.headers.get("stripe-signature") ?? "", WHSEC))) {
    return reply(400, { error: "signature_invalide" });
  }
  let evt;
  try { evt = JSON.parse(raw); } catch { return reply(400, { error: "json_invalide" }); }
  const type: string = evt?.type ?? "";
  const obj = evt?.data?.object ?? {};

  try {
    // Remboursement complet : on retrouve la commande via le PaymentIntent
    if (type === "charge.refunded") {
      if (!obj.refunded || !obj.payment_intent) return reply(200, { ignored: true });
      const pi = await stripeGet(`/payment_intents/${encodeURIComponent(obj.payment_intent)}`);
      const oid = pi?.metadata?.order_id;
      if (!UUID.test(oid ?? "")) return reply(200, { ignored: true });
      await sb.from("orders").update({ payment_status: "refunded" }).eq("id", oid).eq("payment_status", "paid");
      return reply(200, { ok: true });
    }

    if (!SESSION_EVENTS.includes(type) || !String(obj.id ?? "").startsWith("cs_")) return reply(200, { ignored: true });

    // On ne croit que la session relue chez Stripe
    const session = await stripeGet(`/checkout/sessions/${encodeURIComponent(obj.id)}`);
    const orderId: string = session?.metadata?.order_id ?? "";
    if (!UUID.test(orderId)) return reply(200, { ignored: true });
    const { data: order } = await sb.from("orders")
      .select("id,total_cents,payment_status,stripe_session_id").eq("id", orderId).maybeSingle();
    if (!order) return reply(200, { ignored: true });

    if (type === "checkout.session.completed" || type === "checkout.session.async_payment_succeeded") {
      if (session.payment_status !== "paid") return reply(200, { waiting: true }); // paiement asynchrone en attente
      if (session.currency !== "eur" || session.amount_total !== order.total_cents) {
        console.error("Montant incohérent", { order: order.id, stripe: session.amount_total, base: order.total_cents });
        return reply(200, { error: "montant_incoherent" });
      }
      await sb.from("orders").update({ payment_status: "paid", stripe_session_id: session.id })
        .eq("id", order.id).in("payment_status", ["pending", "failed"]);
      return reply(200, { ok: true });
    }

    // Échec ou expiration : seulement si c'est la dernière session ouverte pour cette commande
    if (order.payment_status === "pending" && order.stripe_session_id === session.id) {
      await sb.from("orders").update({ payment_status: "failed", status: "cancelled" })
        .eq("id", order.id).eq("payment_status", "pending");
    }
    return reply(200, { ok: true });
  } catch (e) {
    console.error("stripe-webhook", type, (e as Error).message);
    return reply(500, { error: "traitement_echoue" }); // Stripe réessaiera
  }
});
