// Edge Function « email-worker » — CONSOL DÉPÔT (refonte 2026-12)
// Envoie les e-mails transactionnels en attente dans la table email_outbox (une ligne = un e-mail, clé de déduplication
// unique). Appelée par la tâche planifiée pg_cron (chaque minute s'il y a des e-mails dus) et par stripe-webhook.
// - Authentification : en-tête x-cd-internal (jeton interne stocké dans Supabase Vault). Aucun accès public.
// - Fournisseur : Resend (RESEND_API_KEY) ou Brevo (BREVO_API_KEY). Sans fournisseur configuré, les e-mails restent
//   en attente sans consommer de tentative ; ils partiront automatiquement dès que la clé sera ajoutée.
// - Échecs : nouvelles tentatives espacées (1 min, 5 min, 30 min, 2 h, 6 h), puis statut « failed » + alerte administrateur.
// - Journal : seuls le statut, le fournisseur, l'identifiant d'envoi et l'erreur sont conservés (pas de copie du contenu).
//
// Déploiement : verify_jwt = false. Secrets : RESEND_API_KEY ou BREVO_API_KEY, EMAIL_FROM (ex. « CONSOL DÉPÔT
// <commandes@votre-domaine.fr> »), EMAIL_REPLY_TO (facultatif, sinon e-mail de contact des réglages).
import { render } from "./templates.ts";

const env = (k: string) => Deno.env.get(k) ?? "";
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

const json = (status: number, body: Json) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function parseFrom(from: string) {
  const m = /^\s*(.*?)\s*<([^>]+)>\s*$/.exec(from);
  return m ? { name: m[1].replace(/^"|"$/g, ""), email: m[2] } : { name: "CONSOL DÉPÔT", email: from.trim() };
}

type SendResult = { ok: true; provider: string; id: string } | { ok: false; provider: string | null; error: string; later?: boolean };

export async function send(msg: { to: string; subject: string; html: string; text: string; replyTo?: string; idem: string }): Promise<SendResult> {
  const from = env("EMAIL_FROM");
  if (env("RESEND_API_KEY")) {
    if (!from) return { ok: false, provider: "resend", error: "fournisseur_non_configure: EMAIL_FROM manquant", later: true };
    const res = await fetch((env("RESEND_API_BASE") || "https://api.resend.com") + "/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${env("RESEND_API_KEY")}`, "Content-Type": "application/json", "Idempotency-Key": msg.idem.slice(0, 256) },
      body: JSON.stringify({ from, to: [msg.to], subject: msg.subject, html: msg.html, text: msg.text, ...(msg.replyTo ? { reply_to: msg.replyTo } : {}) }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.id) return { ok: true, provider: "resend", id: String(data.id) };
    const error = `resend ${res.status} ${data?.message ?? data?.name ?? ""}`.trim();
    return { ok: false, provider: "resend", error, later: res.status === 401 || res.status === 403 };
  }
  if (env("BREVO_API_KEY")) {
    if (!from) return { ok: false, provider: "brevo", error: "fournisseur_non_configure: EMAIL_FROM manquant", later: true };
    const res = await fetch((env("BREVO_API_BASE") || "https://api.brevo.com") + "/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": env("BREVO_API_KEY"), "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ sender: parseFrom(from), to: [{ email: msg.to }], subject: msg.subject, htmlContent: msg.html, textContent: msg.text,
        ...(msg.replyTo ? { replyTo: { email: msg.replyTo } } : {}), headers: { "X-CD-Dedupe": msg.idem.slice(0, 200) } }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.messageId) return { ok: true, provider: "brevo", id: String(data.messageId) };
    return { ok: false, provider: "brevo", error: `brevo ${res.status} ${data?.message ?? ""}`.trim(), later: res.status === 401 || res.status === 403 };
  }
  return { ok: false, provider: null, error: "fournisseur_non_configure", later: true };
}

function trackUrl(settings: Json, order: Json): string | undefined {
  const base = String(settings?.site_url || env("SITE_URL") || "").trim();
  if (!/^https:\/\//.test(base) || !order?.number || !order?.track_token) return undefined;
  return `${base.replace(/#.*$/, "").replace(/\/?$/, "/")}#/commande/${encodeURIComponent(order.number)}?t=${order.track_token}`;
}

export async function handler(req: Request): Promise<Response> {
  if (req.method !== "POST") return json(405, { error: "methode_refusee" });
  const tok = req.headers.get("x-cd-internal") ?? "";
  const ok = tok.length === 64 && await rpc("svc_internal_token_ok", { p_token: tok }).catch(() => false);
  if (!ok) return json(401, { error: "non_autorise" });

  const started = Date.now();
  const report = { sent: 0, retry: 0, waiting: 0, failed: 0 };
  for (let round = 0; round < 5 && Date.now() - started < 45000; round++) {
    const batch = await rpc("svc_email_claim", { p_limit: 10 }) as Json[];
    if (!batch?.length) break;
    for (const e of batch) {
      try {
        let ctx: Json = { payload: e.payload };
        if (e.order_id) {
          const c = await rpc("svc_email_context", { p_order: e.order_id }) as Json;
          ctx = { ...ctx, order: c.order, items: c.items, settings: c.settings };
        } else {
          ctx.settings = await rpc("svc_settings", {});
        }
        if (e.order_id && !ctx.order) {
          await rpc("svc_email_result", { p_id: e.id, p_ok: false, p_provider: null, p_provider_id: null, p_error: "commande_supprimee", p_retry_later: false });
          report.failed++;
          continue;
        }
        const r = render(e.kind, { ...ctx, trackUrl: ctx.order ? trackUrl(ctx.settings, ctx.order) : undefined });
        const replyTo = env("EMAIL_REPLY_TO") || ctx.settings?.company?.email || undefined;
        const res = await send({ to: e.to_email, ...r, replyTo, idem: e.dedupe_key });
        await rpc("svc_email_result", {
          p_id: e.id, p_ok: res.ok, p_provider: res.provider, p_provider_id: res.ok ? res.id : null,
          p_error: res.ok ? null : res.error, p_retry_later: res.ok ? false : Boolean(res.later),
        });
        if (res.ok) report.sent++; else if (res.later) report.waiting++; else report.retry++;
        if (res.ok) await sleep(550); // limite de débit des fournisseurs (2 envois / seconde)
      } catch (err) {
        console.error("email-worker", e.id, (err as Error).message);
        await rpc("svc_email_result", { p_id: e.id, p_ok: false, p_provider: null, p_provider_id: null, p_error: (err as Error).message.slice(0, 250), p_retry_later: false }).catch(() => undefined);
        report.retry++;
      }
    }
    if (report.waiting > 0 && report.sent === 0) break; // fournisseur non configuré : inutile d'insister
  }
  return json(200, report);
}

Deno.serve(handler);
