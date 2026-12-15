// Edge Function « create-checkout » (CONSOL DÉPÔT)
// Crée une session Stripe Checkout pour une commande DÉJÀ enregistrée par la fonction SQL create_order.
// Les montants viennent exclusivement de la base (orders / order_items) : le navigateur n'envoie que l'id de la commande.
// Moyens de paiement : carte bancaire (CB, Visa, Mastercard, Apple Pay), Klarna et PayPal (dès qu'il est activé dans Stripe).
//
// Secrets requis : STRIPE_SECRET_KEY (clé secrète ou restreinte « rk_live_… » avec droits Checkout Sessions + Coupons en écriture).
// Secret optionnel : SITE_ORIGINS (origines autorisées pour les URL de retour, séparées par des virgules).
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const STRIPE_KEY = Deno.env.get("STRIPE_SECRET_KEY") ?? "";
const ORIGINS = (Deno.env.get("SITE_ORIGINS") ?? "https://nexoraappweb.github.io")
  .split(",").map((s) => s.trim().replace(/\/$/, "")).filter(Boolean);
const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

let newApi: boolean | null = null; // version d'API du compte : null = inconnue, true = 2026-09-30 ou plus récente

function enc(v: unknown, prefix = "", out: [string, string][] = []): [string, string][] {
  if (v === undefined || v === null) return out;
  if (Array.isArray(v)) v.forEach((x, i) => enc(x, `${prefix}[${i}]`, out));
  else if (typeof v === "object") for (const [k, x] of Object.entries(v as object)) enc(x, prefix ? `${prefix}[${k}]` : k, out);
  else out.push([prefix, String(v)]);
  return out;
}

async function stripe(method: string, path: string, body?: unknown, idem?: string) {
  const res = await fetch("https://api.stripe.com/v1" + path, {
    method,
    headers: {
      Authorization: `Bearer ${STRIPE_KEY}`,
      "Content-Type": "application/x-www-form-urlencoded",
      ...(idem ? { "Idempotency-Key": idem } : {}),
    },
    body: body ? new URLSearchParams(enc(body)).toString() : undefined,
  });
  const data = await res.json();
  if (!res.ok) throw Object.assign(new Error(data?.error?.message ?? "stripe_error"), { status: res.status });
  return data;
}

Deno.serve(async (req) => {
  const origin = req.headers.get("origin") ?? "";
  const cors = {
    "Access-Control-Allow-Origin": ORIGINS.includes(origin) ? origin : ORIGINS[0],
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
  const out = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return out(405, { error: "methode_refusee" });
  if (!STRIPE_KEY) return out(503, { error: "stripe_non_configure" });

  let body: { order_id?: string; site_url?: string };
  try { body = await req.json(); } catch { return out(400, { error: "requete_invalide" }); }

  const orderId = String(body.order_id ?? "");
  if (!UUID.test(orderId)) return out(400, { error: "commande_invalide" });

  // URL de retour : uniquement les sites autorisés
  let base = "";
  try {
    const u = new URL(String(body.site_url ?? ""));
    if (!ORIGINS.includes(u.origin) || !/^\/[A-Za-z0-9._~\-\/]*$/.test(u.pathname)) throw new Error("origine");
    base = u.origin + u.pathname;
  } catch { return out(400, { error: "site_invalide" }); }

  const { data: order } = await sb.from("orders")
    .select("id,number,email,status,payment_status,subtotal_cents,discount_cents,shipping_cents,total_cents,promo_code,created_at")
    .eq("id", orderId).maybeSingle();
  if (!order) return out(404, { error: "commande_introuvable" });
  if (order.payment_status === "paid") return out(409, { error: "deja_payee" });
  if (order.payment_status !== "pending" || order.status === "cancelled") return out(409, { error: "commande_non_payable" });
  if (Date.now() - Date.parse(order.created_at) > 48 * 3600 * 1000) return out(410, { error: "commande_expiree" });
  if (order.total_cents < 50) return out(400, { error: "montant_trop_faible" });

  const [{ data: items }, { data: catalog }] = await Promise.all([
    sb.from("order_items").select("name,unit_price_cents,quantity").eq("order_id", orderId),
    sb.from("stripe_catalog").select("name,price_cents,stripe_product_id,stripe_price_id"),
  ]);
  if (!items?.length) return out(409, { error: "commande_vide" });
  const byName = new Map((catalog ?? []).map((c) => [c.name.trim(), c]));

  let sum = 0;
  const line_items: unknown[] = items.map((it) => {
    sum += it.unit_price_cents * it.quantity;
    const c = byName.get(String(it.name).trim());
    if (c && c.price_cents === it.unit_price_cents) return { price: c.stripe_price_id, quantity: it.quantity };
    return {
      price_data: {
        currency: "eur", unit_amount: it.unit_price_cents, tax_behavior: "inclusive",
        ...(c ? { product: c.stripe_product_id } : { product_data: { name: String(it.name).slice(0, 250) } }),
      },
      quantity: it.quantity,
    };
  });
  if (order.shipping_cents > 0) {
    sum += order.shipping_cents;
    line_items.push({
      price_data: { currency: "eur", unit_amount: order.shipping_cents, tax_behavior: "inclusive", product_data: { name: "Livraison" } },
      quantity: 1,
    });
  }
  // Garde-fou : le total envoyé à Stripe doit être exactement celui calculé par la base
  if (sum - order.discount_cents !== order.total_cents) return out(409, { error: "total_incoherent" });

  try {
    const bucket = Math.floor(Date.now() / 600000);
    let discounts: unknown[] | undefined;
    if (order.discount_cents > 0) {
      const coupon = await stripe("POST", "/coupons", {
        amount_off: order.discount_cents, currency: "eur", duration: "once", max_redemptions: 1,
        name: String(order.promo_code ?? "Remise").slice(0, 40),
      }, `cp-${order.id}-${bucket}`);
      discounts = [{ coupon: coupon.id }];
    }
    const params = {
      mode: "payment",
      line_items,
      discounts,
      customer_email: order.email,
      client_reference_id: order.number,
      locale: "fr",
      submit_type: "pay",
      billing_address_collection: "auto",
      success_url: `${base}#/suivi/${order.number}?paiement=ok`,
      cancel_url: `${base}#/panier?paiement=annule`,
      expires_at: Math.floor(Date.now() / 1000) + 31 * 60,
      metadata: { order_id: order.id, order_number: order.number },
      payment_intent_data: {
        description: `Commande ${order.number} - CONSOL DEPOT`,
        metadata: { order_id: order.id, order_number: order.number },
      },
    };
    // Depuis l'API Stripe 2026-09-30, « payment_method_types » est remplacé par « allowed_payment_method_types »
    // (filtre : un moyen non activé sur le compte, comme PayPal avant son activation, est simplement ignoré).
    // On essaie la nouvelle forme, puis l'ancienne si le compte est encore sur une version plus ancienne.
    const make = async (types: string[]) => {
      const attempt = (key: string) =>
        stripe("POST", "/checkout/sessions", { ...params, [key]: types }, `cs-${order.id}-${key}-${types.join("+")}-${bucket}`);
      if (newApi !== false) {
        try { const s = await attempt("allowed_payment_method_types"); newApi = true; return s; }
        catch (e) {
          const err = e as Error & { status?: number };
          if (err.status === 400 && /allowed_payment_method_types/i.test(err.message) && /unknown|unrecognized/i.test(err.message)) newApi = false;
          else throw e;
        }
      }
      return attempt("payment_method_types");
    };

    // Du plus complet au plus simple : si un moyen n'est pas activé sur le compte (ancienne API), on retire celui qui est refusé.
    // Apple Pay passe par « card ». Klarna est proposé par Stripe seulement si le panier et le pays du client le permettent.
    const SETS = [["card", "paypal", "klarna"], ["card", "klarna"], ["card", "paypal"], ["card"]];
    let session, lastErr: unknown;
    for (const types of SETS) {
      try { session = await make(types); break; }
      catch (e) {
        lastErr = e;
        const err = e as Error & { status?: number };
        if (!(err.status === 400 && /paypal|klarna/i.test(err.message))) throw e;
        console.warn("Moyen de paiement non disponible, on réessaie sans lui :", err.message);
      }
    }
    if (!session) throw lastErr;

    await sb.from("orders").update({ stripe_session_id: session.id }).eq("id", order.id);
    return out(200, { url: session.url, id: session.id });
  } catch (e) {
    console.error("create-checkout", (e as Error).message);
    return out(502, { error: "stripe_indisponible" });
  }
});
