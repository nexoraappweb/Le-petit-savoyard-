// Edge Function « stripe-webhook » — CONSOL DÉPÔT (refonte 2026-12)
// Reçoit les événements Stripe et met à jour la commande en base (payée, en attente, échouée, remboursée, litige).
// Sécurité :
// - Signature Stripe OBLIGATOIRE. Sans secret configuré : réponse 500 (Stripe réessaie pendant 3 jours, rien n'est perdu).
//   Signature absente ou invalide : réponse 400, rien n'est traité.
// - Mode live / test vérifié : un événement de test ne peut jamais confirmer une commande réelle (et inversement).
// - L'objet concerné est TOUJOURS relu chez Stripe avec la clé secrète du bon mode avant toute action.
// - Idempotence : chaque événement est journalisé (table stripe_events) ; un événement reçu deux fois n'est traité qu'une fois,
//   et les effets (stock, e-mails) sont eux-mêmes protégés contre les doublons en base.
//
// Déploiement : verify_jwt = false (Stripe n'envoie pas de jeton Supabase ; l'authentification est la signature).
// Secrets : STRIPE_SECRET_KEY + STRIPE_WEBHOOK_SECRET (live) ; STRIPE_TEST_SECRET_KEY + STRIPE_TEST_WEBHOOK_SECRET (test,
// ou secret enregistré automatiquement dans Vault par l'outil d'administration « Créer le webhook de test »).

const env = (k: string) => Deno.env.get(k) ?? "";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SESSION_EVENTS = new Set([
  "checkout.session.completed", "checkout.session.async_payment_succeeded",
  "checkout.session.async_payment_failed", "checkout.session.expired",
]);
type Json = Record<string, any>;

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
  if (!res.ok) throw new Error(`rpc ${fn} ${res.status} ${(data as Json)?.message ?? ""}`);
  return data;
}

async function stripeGet(key: string, path: string) {
  const res = await fetch((env("STRIPE_API_BASE") || "https://api.stripe.com") + "/v1" + path, {
    headers: { Authorization: `Bearer ${key}` },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`stripe ${res.status} ${data?.error?.message ?? ""}`);
  return data;
}

const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
export async function validSignature(raw: string, header: string, secret: string, nowSec = Date.now() / 1000): Promise<boolean> {
  if (!secret || !header) return false;
  const items = header.split(",").map((p) => p.trim().split("="));
  const t = items.find((i) => i[0] === "t")?.[1];
  const sigs = items.filter((i) => i[0] === "v1").map((i) => i[1] ?? "");
  if (!t || !/^\d+$/.test(t) || !sigs.length || Math.abs(nowSec - Number(t)) > 300) return false;
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = hex(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(`${t}.${raw}`)));
  return sigs.some((s) => safeEqual(s, mac));
}

const reply = (status: number, body: Json) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

async function kickEmails() {
  try {
    const tok = await rpc("svc_secret_get", { p_name: "cd_internal_token" }) as string | null;
    if (!tok) return;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    await fetch(`${env("SUPABASE_URL")}/functions/v1/email-worker`, {
      method: "POST", signal: ctrl.signal,
      headers: { "Content-Type": "application/json", "x-cd-internal": tok },
      body: JSON.stringify({ source: "webhook" }),
    }).catch(() => undefined).finally(() => clearTimeout(timer));
  } catch { /* la tâche planifiée prendra le relais */ }
}

function paymentMethodOf(pi: Json | null): string | null {
  const pm = pi?.payment_method;
  if (pm && typeof pm === "object") return pm.card?.wallet?.type ?? pm.type ?? null;
  return (pi?.payment_method_types?.[0] as string) ?? null;
}

export async function handler(req: Request): Promise<Response> {
  if (req.method !== "POST") return reply(405, { error: "methode_refusee" });
  const raw = await req.text();
  const sigHeader = req.headers.get("stripe-signature") ?? "";

  // Secrets disponibles : live (secret Supabase) et test (secret Supabase ou Vault)
  const liveSecret = env("STRIPE_WEBHOOK_SECRET");
  let testSecret = env("STRIPE_TEST_WEBHOOK_SECRET");
  if (!testSecret) testSecret = String(await rpc("svc_secret_get", { p_name: "cd_stripe_test_whsec" }).catch(() => "") ?? "");
  if (!liveSecret && !testSecret) {
    console.error("stripe-webhook : aucun secret de signature configuré (STRIPE_WEBHOOK_SECRET)");
    return reply(500, { error: "webhook_non_configure" });
  }
  let mode: "live" | "test" | null = null;
  if (liveSecret && await validSignature(raw, sigHeader, liveSecret)) mode = "live";
  else if (testSecret && await validSignature(raw, sigHeader, testSecret)) mode = "test";
  if (!mode) return reply(400, { error: "signature_invalide" });

  let evt: Json;
  try { evt = JSON.parse(raw); } catch { return reply(400, { error: "json_invalide" }); }
  const type = String(evt?.type ?? "");
  const id = String(evt?.id ?? "");
  if (!/^evt_[A-Za-z0-9_]{1,250}$/.test(id)) return reply(400, { error: "evenement_invalide" });
  if (Boolean(evt.livemode) !== (mode === "live")) return reply(400, { error: "mode_incoherent" });

  const key = mode === "live" ? env("STRIPE_SECRET_KEY") : env("STRIPE_TEST_SECRET_KEY");
  if (!key) return reply(500, { error: "stripe_non_configure" }); // Stripe réessaiera plus tard

  let seen: string;
  try { seen = String(await rpc("svc_event_seen", { p_id: id, p_type: type, p_livemode: mode === "live" })); }
  catch (e) { console.error("stripe-webhook journal", (e as Error).message); return reply(500, { error: "base_indisponible" }); }
  if (seen === "processed" || seen === "ignored") return reply(200, { duplicate: true });

  const obj = evt?.data?.object ?? {};
  let orderId: string | null = null;
  let result = "ignored";
  try {
    if (SESSION_EVENTS.has(type) && String(obj.id ?? "").startsWith("cs_")) {
      const s = await stripeGet(key, `/checkout/sessions/${encodeURIComponent(obj.id)}?expand[]=payment_intent.payment_method`);
      orderId = UUID.test(s?.metadata?.order_id ?? "") ? s.metadata.order_id : null;
      if (orderId) {
        const pi = s.payment_intent && typeof s.payment_intent === "object" ? s.payment_intent : null;
        if (type === "checkout.session.completed" || type === "checkout.session.async_payment_succeeded") {
          if (s.payment_status === "paid") {
            result = String(await rpc("svc_payment_succeeded", {
              p_order: orderId, p_session: s.id, p_payment_intent: pi?.id ?? s.payment_intent ?? null,
              p_amount: s.amount_total, p_currency: s.currency, p_method: paymentMethodOf(pi), p_livemode: Boolean(s.livemode),
            }));
          } else if (s.payment_status === "unpaid") {
            result = String(await rpc("svc_payment_processing", { p_order: orderId, p_session: s.id }));
          }
        } else if (type === "checkout.session.async_payment_failed") {
          result = String(await rpc("svc_payment_failed", { p_order: orderId, p_session: s.id, p_reason: "paiement_refuse" }));
        } else if (type === "checkout.session.expired") {
          result = String(await rpc("svc_payment_failed", { p_order: orderId, p_session: s.id, p_reason: "session_expiree" }));
        }
      }
    } else if (type === "charge.refunded" && String(obj.id ?? "").startsWith("ch_")) {
      const ch = await stripeGet(key, `/charges/${encodeURIComponent(obj.id)}`);
      orderId = await orderFromPaymentIntent(key, ch.payment_intent);
      if (orderId) result = String(await rpc("svc_refund", { p_order: orderId, p_charge: ch.id, p_refunded_total: ch.amount_refunded }));
    } else if (type.startsWith("charge.dispute.") && String(obj.id ?? "").startsWith("dp_")) {
      const dp = await stripeGet(key, `/disputes/${encodeURIComponent(obj.id)}`);
      orderId = await orderFromPaymentIntent(key, dp.payment_intent);
      if (orderId) result = String(await rpc("svc_dispute", { p_order: orderId, p_dispute: dp.id, p_status: dp.status, p_amount: dp.amount }));
    }
    await rpc("svc_event_done", { p_id: id, p_status: result === "ignored" ? "ignored" : "processed", p_order: orderId, p_detail: result });
    if (result === "ok") {
      const task = kickEmails();
      // @ts-ignore EdgeRuntime existe dans Supabase Edge Functions
      if (typeof EdgeRuntime !== "undefined" && EdgeRuntime?.waitUntil) EdgeRuntime.waitUntil(task); else await task;
    }
    return reply(200, { ok: true, result });
  } catch (e) {
    console.error("stripe-webhook", type, (e as Error).message);
    await rpc("svc_event_done", { p_id: id, p_status: "error", p_order: orderId, p_detail: (e as Error).message }).catch(() => undefined);
    return reply(500, { error: "traitement_echoue" }); // Stripe réessaiera
  }
}

async function orderFromPaymentIntent(key: string, piRef: unknown): Promise<string | null> {
  const piId = typeof piRef === "string" ? piRef : (piRef as Json)?.id;
  if (!piId || !String(piId).startsWith("pi_")) return null;
  const pi = await stripeGet(key, `/payment_intents/${encodeURIComponent(piId)}`);
  const fromMeta = pi?.metadata?.order_id;
  if (UUID.test(fromMeta ?? "")) return fromMeta;
  const found = await rpc("svc_order_for_payment_intent", { p_pi: piId });
  return typeof found === "string" && UUID.test(found) ? found : null;
}

Deno.serve(handler);
