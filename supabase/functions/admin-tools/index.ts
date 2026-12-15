// Edge Function « admin-tools » — CONSOL DÉPÔT (refonte 2026-12)
// Outils de l'administration, réservés aux comptes présents dans la table admins (vérifié côté serveur) :
// - diagnostics       : état de la configuration (clés Stripe live/test, webhooks, fournisseur e-mail, base, tâches).
// - setup_test_webhook: crée le point de terminaison webhook Stripe en MODE TEST et range son secret dans Vault.
// - send_test_email   : met en file un e-mail de test vers l'adresse de l'administrateur connecté, puis lance l'envoi.
// - flush_emails      : lance immédiatement l'envoi des e-mails en attente.
// Aucun secret n'est jamais renvoyé au navigateur : seulement des états « configuré / absent » et des préfixes de clé.
//
// Déploiement : verify_jwt = true.

const env = (k: string) => Deno.env.get(k) ?? "";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Json = Record<string, any>;
const WEBHOOK_EVENTS = ["checkout.session.completed", "checkout.session.async_payment_succeeded",
  "checkout.session.async_payment_failed", "checkout.session.expired", "charge.refunded",
  "charge.dispute.created", "charge.dispute.closed"];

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

function enc(v: unknown, prefix = "", out: [string, string][] = []): [string, string][] {
  if (v === undefined || v === null) return out;
  if (Array.isArray(v)) v.forEach((x, i) => enc(x, `${prefix}[${i}]`, out));
  else if (typeof v === "object") for (const [k, x] of Object.entries(v as Json)) enc(x, prefix ? `${prefix}[${k}]` : k, out);
  else out.push([prefix, String(v)]);
  return out;
}
async function stripe(key: string, method: string, path: string, body?: unknown) {
  const res = await fetch((env("STRIPE_API_BASE") || "https://api.stripe.com") + "/v1" + path, {
    method, headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: body ? new URLSearchParams(enc(body)).toString() : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error?.message ?? `stripe_${res.status}`);
  return data;
}

function claims(req: Request): { sub?: string; email?: string } {
  const m = /^Bearer\s+(.+)$/i.exec(req.headers.get("authorization") ?? "");
  const part = m?.[1].split(".")[1];
  if (!part) return {};
  try {
    const b64 = part.replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4)));
  } catch { return {}; }
}

const keyKind = (k: string) => !k ? "absente" : /^sk_live_/.test(k) ? "secrète live" : /^rk_live_/.test(k) ? "restreinte live"
  : /^sk_test_/.test(k) ? "secrète TEST" : /^rk_test_/.test(k) ? "restreinte TEST"
  : `format inconnu (commence par « ${k.slice(0, 3)} », ${k.length} caractères)`;

async function webhookState(key: string, url: string) {
  if (!key) return { verifie: false };
  try {
    const list = await stripe(key, "GET", "/webhook_endpoints?limit=100");
    const mine = (list.data ?? []).filter((w: Json) => w.url === url);
    const ep = mine.find((w: Json) => w.status === "enabled");
    const missing = ep ? WEBHOOK_EVENTS.filter((e) => !(ep.enabled_events ?? []).includes(e) && !(ep.enabled_events ?? []).includes("*")) : WEBHOOK_EVENTS;
    return { verifie: true, existe: Boolean(ep), evenements_manquants: missing };
  } catch (e) { return { verifie: false, erreur: (e as Error).message.slice(0, 120) }; }
}

async function kickEmails() {
  const tok = await rpc("svc_secret_get", { p_name: "cd_internal_token" }) as string | null;
  if (!tok) return { error: "jeton_absent" };
  const res = await fetch(`${env("SUPABASE_URL")}/functions/v1/email-worker`, {
    method: "POST", headers: { "Content-Type": "application/json", "x-cd-internal": tok }, body: JSON.stringify({ source: "admin" }),
  });
  return await res.json().catch(() => ({ status: res.status }));
}

export async function handler(req: Request): Promise<Response> {
  const origin = req.headers.get("origin") ?? "";
  const allowed = (env("SITE_ORIGINS") || "https://nexoraappweb.github.io").split(",").map((s) => s.trim().replace(/\/$/, "")).filter(Boolean);
  try { const u = new URL(String((await rpc("svc_settings", {}) as Json)?.site_url ?? "")); allowed.push(u.origin); } catch { /* réglage absent */ }
  const cors = {
    "Access-Control-Allow-Origin": allowed.includes(origin) ? origin : allowed[0],
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS", "Vary": "Origin",
  };
  const out = (status: number, body: Json) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return out(405, { error: "methode_refusee" });

  const who = claims(req);
  if (!who.sub || !UUID.test(who.sub) || !(await rpc("svc_is_admin", { p_user: who.sub }).catch(() => false))) {
    return out(403, { error: "acces_refuse" });
  }
  let body: Json = {};
  try { body = await req.json(); } catch { /* corps vide */ }
  const hookUrl = `${env("SUPABASE_URL")}/functions/v1/stripe-webhook`;

  try {
    switch (body.action) {
      case "diagnostics": {
        const live = env("STRIPE_SECRET_KEY"), test = env("STRIPE_TEST_SECRET_KEY");
        const testWh = env("STRIPE_TEST_WEBHOOK_SECRET") || await rpc("svc_secret_get", { p_name: "cd_stripe_test_whsec" }).catch(() => null);
        return out(200, {
          stripe_live: { cle: keyKind(live), secret_webhook: Boolean(env("STRIPE_WEBHOOK_SECRET")), webhook: await webhookState(live, hookUrl) },
          stripe_test: { cle: keyKind(test), secret_webhook: Boolean(testWh), webhook: await webhookState(test, hookUrl) },
          secrets_lus: {
            STRIPE_SECRET_KEY: live.length, STRIPE_TEST_SECRET_KEY: test.length,
            STRIPE_WEBHOOK_SECRET: env("STRIPE_WEBHOOK_SECRET").length,
            STRIPE_TEST_WEBHOOK_SECRET: env("STRIPE_TEST_WEBHOOK_SECRET").length,
            SITE_ORIGINS: env("SITE_ORIGINS").length,
            RESEND_API_KEY: env("RESEND_API_KEY").length, BREVO_API_KEY: env("BREVO_API_KEY").length,
            EMAIL_FROM: env("EMAIL_FROM").length,
          },
          email: {
            fournisseur: env("RESEND_API_KEY") ? "Resend" : env("BREVO_API_KEY") ? "Brevo" : "aucun",
            expediteur: env("EMAIL_FROM") || null,
          },
          origines_autorisees: (env("SITE_ORIGINS") || "https://nexoraappweb.github.io").split(",").map((s) => s.trim()),
          base: await rpc("svc_admin_health", {}),
        });
      }
      case "setup_test_webhook": {
        const test = env("STRIPE_TEST_SECRET_KEY");
        // Message précis : « clé absente » et « clé au mauvais format » n'ont pas le même remède,
        // et sans distinction le propriétaire cherche au mauvais endroit. On n'expose que le
        // préfixe de type (sk_, pk_, rk_) et la longueur : aucune matière secrète ne sort d'ici.
        if (!test) {
          return out(409, { error: "cle_test_absente", detail:
            "La fonction ne lit aucune valeur pour STRIPE_TEST_SECRET_KEY. Trois causes possibles : " +
            "le secret n'existe pas ; son nom diffère (il doit s'écrire exactement STRIPE_TEST_SECRET_KEY, " +
            "en majuscules avec des tirets bas) ; ou il a été ajouté sur un autre projet Supabase." });
        }
        if (!/^(sk|rk)_test_/.test(test)) {
          return out(409, { error: "cle_test_format", detail:
            `Le secret existe bien (${test.length} caractères) mais il ne commence pas par sk_test_ ni rk_test_. ` +
            `Il commence par « ${test.slice(0, 3)} ». Rappel : la clé publiable (pk_test_) et la clé live ` +
            `(sk_live_) ne conviennent pas ici — il faut la clé SECRÈTE du mode TEST, dans Stripe > ` +
            `Développeurs > Clés d'API, en ayant basculé l'interrupteur « Mode test ». ` +
            `Vérifie aussi qu'aucun espace ni guillemet ne traîne autour de la valeur.` });
        }
        const list = await stripe(test, "GET", "/webhook_endpoints?limit=100");
        for (const w of (list.data ?? []).filter((w: Json) => w.url === hookUrl)) await stripe(test, "DELETE", `/webhook_endpoints/${w.id}`);
        const ep = await stripe(test, "POST", "/webhook_endpoints", {
          url: hookUrl, enabled_events: WEBHOOK_EVENTS, description: "CONSOL DEPOT - TEST (créé depuis l'administration)",
        });
        if (!ep?.secret) return out(502, { error: "secret_absent" });
        await rpc("svc_secret_set", { p_name: "cd_stripe_test_whsec", p_value: ep.secret, p_description: "Secret du webhook Stripe de TEST" });
        return out(200, { ok: true, endpoint: ep.id });
      }
      case "send_test_email": {
        const to = String(body.to || who.email || "");
        await rpc("svc_enqueue_test_email", { p_to: to });
        return out(200, { ok: true, to, envoi: await kickEmails() });
      }
      case "flush_emails":
        return out(200, { ok: true, envoi: await kickEmails() });
      default:
        return out(400, { error: "action_inconnue" });
    }
  } catch (e) {
    console.error("admin-tools", body.action, (e as Error).message);
    return out(500, { error: "outil_indisponible", detail: (e as Error).message.slice(0, 200) });
  }
}

Deno.serve(handler);
