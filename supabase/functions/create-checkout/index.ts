// Edge Function « create-checkout » — CONSOL DÉPÔT (refonte 2026-12)
// Crée une session Stripe Checkout pour une commande DÉJÀ enregistrée en base (place_order / create_order).
// - Montants, devise et lignes viennent exclusivement de la base : le navigateur n'envoie que l'identifiant de commande.
// - Commande d'un compte client : seul ce compte (ou un administrateur) peut la payer.
// - Commande invitée : le jeton secret de la commande est exigé (nouveau site). L'ancien site (sans jeton) reste
//   accepté uniquement dans les 2 heures qui suivent la création, le temps de la transition.
// - Commande de TEST (produit « TEST PAIEMENT STRIPE » à 0,50 €) : administrateur uniquement, clé Stripe de TEST
//   uniquement (STRIPE_TEST_SECRET_KEY). Une commande réelle n'utilise jamais la clé de test, et inversement.
// - Moyens de paiement : liste « payment_methods » des réglages (admin), filtrée par Stripe selon l'éligibilité réelle.
//
// Déploiement : verify_jwt = true (la passerelle Supabase vérifie la signature du jeton avant d'appeler la fonction).
// Secrets : STRIPE_SECRET_KEY (live), STRIPE_TEST_SECRET_KEY (test, facultatif), SITE_ORIGINS (facultatif).
// SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY sont fournis automatiquement par Supabase.

const env = (k: string) => Deno.env.get(k) ?? "";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ALLOWED_METHODS = new Set(["card", "klarna", "paypal", "link", "bancontact", "eps", "ideal", "sepa_debit",
  "amazon_pay", "revolut_pay", "mb_way", "satispay", "twint", "blik", "p24", "alma"]);
let newApi: boolean | null = null; // version d'API Stripe du compte : true = allowed_payment_method_types disponible

type Json = Record<string, unknown>;

function enc(v: unknown, prefix = "", out: [string, string][] = []): [string, string][] {
  if (v === undefined || v === null) return out;
  if (Array.isArray(v)) v.forEach((x, i) => enc(x, `${prefix}[${i}]`, out));
  else if (typeof v === "object") for (const [k, x] of Object.entries(v as Json)) enc(x, prefix ? `${prefix}[${k}]` : k, out);
  else out.push([prefix, String(v)]);
  return out;
}

async function stripe(key: string, method: string, path: string, body?: unknown, idem?: string) {
  const res = await fetch((env("STRIPE_API_BASE") || "https://api.stripe.com") + "/v1" + path, {
    method,
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/x-www-form-urlencoded",
      ...(idem ? { "Idempotency-Key": idem } : {}),
    },
    body: body ? new URLSearchParams(enc(body)).toString() : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data?.error?.message ?? "stripe_error"), { status: res.status });
  return data;
}

async function rpc(fn: string, args: Json) {
  const key = env("SUPABASE_SERVICE_ROLE_KEY");
  const res = await fetch(`${env("SUPABASE_URL")}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify(args),
  });
  const text = await res.text();
  let data: unknown = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) throw Object.assign(new Error((data as Json)?.message as string ?? `rpc_${fn}`), { status: res.status });
  return data;
}

// Jeton déjà vérifié par la passerelle (verify_jwt = true) : on lit seulement son contenu
function claims(req: Request): { sub?: string; role?: string } {
  const m = /^Bearer\s+(.+)$/i.exec(req.headers.get("authorization") ?? "");
  const part = m?.[1].split(".")[1];
  if (!part) return {};
  try {
    const b64 = part.replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4)));
  } catch { return {}; }
}

function originsFrom(settings: Json): string[] {
  const list = `${env("SITE_ORIGINS") || "https://nexoraappweb.github.io"},https://consoledepot.fr,https://www.consoledepot.fr`.split(",").map((s) => s.trim().replace(/\/$/, "")).filter(Boolean);
  try { const u = new URL(String(settings?.site_url ?? "")); if (u.protocol === "https:") list.push(u.origin); } catch { /* réglage absent */ }
  return [...new Set(list)];
}

export async function handler(req: Request): Promise<Response> {
  const origin = req.headers.get("origin") ?? "";
  let allowed = originsFrom({});
  const cors = () => ({
    "Access-Control-Allow-Origin": allowed.includes(origin) ? origin : allowed[0],
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  });
  const out = (status: number, body: Json) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors(), "Content-Type": "application/json" } });

  if (req.method === "OPTIONS") {
    try { allowed = originsFrom(await rpc("svc_settings", {}) as Json); } catch { /* origines par défaut */ }
    return new Response("ok", { headers: cors() });
  }
  if (req.method !== "POST") return out(405, { error: "methode_refusee" });

  let body: { order_id?: string; order_number?: string; site_url?: string; token?: string; v?: number };
  try { body = await req.json(); } catch { return out(400, { error: "requete_invalide" }); }
  const v2 = Number(body.v ?? 0) >= 2;
  let orderId = String(body.order_id ?? "");
  // Reprise d'un paiement depuis le lien de suivi : la commande est retrouvée par son numéro + son jeton secret
  if (!orderId && v2 && /^(NY|TEST)-\d{6}$/i.test(String(body.order_number ?? "")) && UUID.test(String(body.token ?? ""))) {
    orderId = String(await rpc("svc_order_id_for", { p_number: body.order_number, p_token: body.token }).catch(() => "") ?? "");
    if (!UUID.test(orderId)) return out(404, { error: "commande_introuvable" });
  }
  if (!UUID.test(orderId)) return out(400, { error: "commande_invalide" });

  let ctx: { order: Json; items: Json[]; catalog: Json[]; settings: Json } | null;
  try { ctx = await rpc("svc_checkout_load", { p_order: orderId }) as typeof ctx; }
  catch (e) { console.error("create-checkout: lecture", (e as Error).message); return out(503, { error: "service_indisponible" }); }
  if (!ctx) return out(404, { error: "commande_introuvable" });
  allowed = originsFrom(ctx.settings);
  const o = ctx.order as {
    id: string; number: string; email: string; user_id: string | null; status: string; payment_status: string;
    discount_cents: number; shipping_cents: number; total_cents: number; promo_code: string | null; is_test: boolean;
    track_token: string; age_seconds: number;
  };

  // URL de retour : uniquement vers une origine autorisée
  let base = "";
  try {
    const u = new URL(String(body.site_url ?? ""));
    if (!allowed.includes(u.origin) || !/^\/[A-Za-z0-9._~\-\/]*$/.test(u.pathname)) throw new Error("origine");
    base = u.origin + u.pathname;
  } catch { return out(400, { error: "site_invalide" }); }

  // Droits sur la commande
  const who = claims(req);
  const isAdmin = who.sub && UUID.test(who.sub) ? Boolean(await rpc("svc_is_admin", { p_user: who.sub }).catch(() => false)) : false;
  if (o.user_id) {
    if (who.sub !== o.user_id && !isAdmin) return out(403, { error: "acces_refuse" });
  } else if (v2) {
    if (String(body.token ?? "") !== o.track_token) return out(403, { error: "acces_refuse" });
  } else if (o.age_seconds > 2 * 3600) {
    return out(403, { error: "lien_expire" });
  }
  if (o.is_test && !isAdmin) return out(403, { error: "acces_refuse" });

  // Clé Stripe : test pour les commandes de test, live pour les autres — jamais l'inverse
  const key = o.is_test ? env("STRIPE_TEST_SECRET_KEY") : env("STRIPE_SECRET_KEY");
  if (!key) return out(503, { error: o.is_test ? "stripe_test_non_configure" : "stripe_non_configure" });
  if (o.is_test && !/^(sk|rk)_test_/.test(key)) return out(503, { error: "cle_test_invalide" });
  if (!o.is_test && /^(sk|rk)_test_/.test(key)) console.warn("create-checkout : STRIPE_SECRET_KEY est une clé de TEST");

  // Commande payable ?
  if (o.payment_status === "paid" || o.payment_status === "refunded" || o.payment_status === "partially_refunded") return out(409, { error: "deja_payee" });
  if (o.age_seconds > 48 * 3600) return out(410, { error: "commande_expiree" });
  if (o.payment_status === "failed" && v2) {
    const r = await rpc("svc_reopen_for_payment", { p_order: o.id }).catch(() => "erreur");
    if (r !== "ok") return out(409, { error: r === "promo_expiree" ? "promo_expiree" : "commande_non_payable" });
  } else if (o.payment_status !== "pending" || o.status === "cancelled") {
    return out(409, { error: "commande_non_payable" });
  }
  if (o.total_cents < 50) return out(400, { error: "montant_trop_faible" });
  if (!ctx.items?.length) return out(409, { error: "commande_vide" });

  // Lignes Stripe (prix catalogue Stripe réutilisé si identique, sinon prix ponctuel)
  const bySite = new Map(ctx.catalog.map((c) => [String(c.site_id), c]));
  const byName = new Map(ctx.catalog.map((c) => [String(c.name).trim(), c]));
  let sum = 0;
  const line_items: unknown[] = ctx.items.map((it) => {
    const unit = Number(it.unit_price_cents), qty = Number(it.quantity);
    sum += unit * qty;
    const c = o.is_test ? undefined : (bySite.get(String(it.site_id ?? "")) ?? byName.get(String(it.name).trim()));
    if (c && Number(c.price_cents) === unit) return { price: c.stripe_price_id, quantity: qty };
    return {
      price_data: {
        currency: "eur", unit_amount: unit, tax_behavior: "inclusive",
        ...(c ? { product: c.stripe_product_id } : { product_data: { name: String(it.name).slice(0, 250) } }),
      },
      quantity: qty,
    };
  });
  if (o.shipping_cents > 0) {
    sum += o.shipping_cents;
    line_items.push({ price_data: { currency: "eur", unit_amount: o.shipping_cents, tax_behavior: "inclusive", product_data: { name: "Livraison" } }, quantity: 1 });
  }
  if (sum - o.discount_cents !== o.total_cents) return out(409, { error: "total_incoherent" });

  const methods = (Array.isArray(ctx.settings?.payment_methods) ? ctx.settings.payment_methods as string[] : ["card", "klarna"])
    .map(String).filter((m) => ALLOWED_METHODS.has(m));
  if (!methods.includes("card")) methods.unshift("card");

  const success = v2 ? `${base}#/commande/${o.number}?t=${o.track_token}&retour=stripe` : `${base}#/suivi/${o.number}?paiement=ok`;
  const cancel = v2 ? `${base}#/panier?paiement=annule&commande=${o.number}` : `${base}#/panier?paiement=annule`;

  try {
    const bucket = Math.floor(Date.now() / 600000);
    let discounts: unknown[] | undefined;
    if (o.discount_cents > 0) {
      const coupon = await stripe(key, "POST", "/coupons", {
        amount_off: o.discount_cents, currency: "eur", duration: "once", max_redemptions: 1,
        name: String(o.promo_code ?? "Remise").slice(0, 40),
      }, `cp-${o.id}-${bucket}`);
      discounts = [{ coupon: coupon.id }];
    }
    const params = {
      mode: "payment",
      line_items,
      discounts,
      customer_email: o.email,
      client_reference_id: o.number,
      locale: "fr",
      submit_type: "pay",
      billing_address_collection: "auto",
      success_url: success,
      cancel_url: cancel,
      expires_at: Math.floor(Date.now() / 1000) + 31 * 60,
      metadata: { order_id: o.id, order_number: o.number, mode: o.is_test ? "test" : "live" },
      payment_intent_data: {
        description: `Commande ${o.number} - CONSOL DEPOT`,
        metadata: { order_id: o.id, order_number: o.number, mode: o.is_test ? "test" : "live" },
      },
    };
    const make = async (types: string[]) => {
      const attempt = (field: string) =>
        stripe(key, "POST", "/checkout/sessions", { ...params, [field]: types }, `cs-${o.id}-${field}-${types.join("+")}-${bucket}`);
      if (newApi !== false) {
        try { const s = await attempt("allowed_payment_method_types"); newApi = true; return s; }
        catch (e) {
          const err = e as Error & { status?: number };
          if (err.status === 400 && /allowed_payment_method_types/i.test(err.message) && /unknown|unrecognized|invalid/i.test(err.message)) newApi = false;
          else throw e;
        }
      }
      return attempt("payment_method_types");
    };
    // Ancienne API : un moyen non activé est refusé par Stripe -> on le retire et on recommence
    let types = [...methods];
    let session: { id: string; url: string } | undefined;
    for (let i = 0; i < 6 && !session; i++) {
      try { session = await make(types); }
      catch (e) {
        const err = e as Error & { status?: number };
        const bad = types.find((t) => t !== "card" && err.status === 400 && new RegExp(t, "i").test(err.message));
        if (!bad) throw e;
        console.warn("Moyen de paiement indisponible, retiré :", bad);
        types = types.filter((t) => t !== bad);
      }
    }
    if (!session) throw new Error("session_impossible");
    await rpc("svc_checkout_set_session", { p_order: o.id, p_session: session.id });
    return out(200, { url: session.url, id: session.id, test: o.is_test });
  } catch (e) {
    console.error("create-checkout", (e as Error).message);
    return out(502, { error: "stripe_indisponible" });
  }
}

Deno.serve(handler);
