// Tests d'intégration des fonctions Edge CONSOL DÉPÔT (Node 22, sans Deno) :
// vraie base PostgreSQL locale (migrations de la refonte appliquées) + faux PostgREST + faux Stripe + faux Resend.
// Lancement : node --test supabase/tests/functions/functions.test.mjs  (variables PGHOST/PGPORT, voir docs/TESTS.md)
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import pg from "pg";

const here = path.dirname(fileURLToPath(import.meta.url));
const FN = process.env.CD_FUNCTIONS_DIR ?? path.resolve(here, "../../functions");
const PG = { host: process.env.PGHOST ?? "/home/claude/pg", port: Number(process.env.PGPORT ?? 54329), user: "postgres", database: process.env.PGDATABASE ?? "cdtest" };
const pool = new pg.Pool(PG);
const q = async (sql, params = []) => (await pool.query(sql, params)).rows;

// ---------- Faux Deno ----------
const ENV = {};
const handlers = {};
let loading = "";
globalThis.Deno = { env: { get: (k) => ENV[k] }, serve: (h) => { handlers[loading] = h; } };
async function load(name) {
  loading = name;
  await import(pathToFileURL(path.join(FN, name, "index.ts")).href + "?t=" + Date.now());
  return handlers[name];
}

// ---------- Faux PostgREST (RPC uniquement, rôle service_role) ----------
const procCache = new Map();
async function procInfo(fn) {
  if (procCache.has(fn)) return procCache.get(fn);
  const rows = await q(`select p.proargnames, p.proargtypes::oid[]::regtype[]::text[] as types, p.pronargs, p.proretset,
    t.typtype, t.typname from pg_proc p join pg_namespace n on n.oid = p.pronamespace join pg_type t on t.oid = p.prorettype
    where n.nspname = 'public' and p.proname = $1`, [fn]);
  if (!rows.length) throw Object.assign(new Error(`function ${fn} not found`), { http: 404 });
  procCache.set(fn, rows[0]);
  return rows[0];
}
const rest = http.createServer(async (req, res) => {
  let body = "";
  for await (const c of req) body += c;
  const m = /^\/rest\/v1\/rpc\/([a-z_]+)$/.exec(req.url);
  const send = (s, d) => { res.writeHead(s, { "Content-Type": "application/json" }); res.end(d === undefined ? "" : JSON.stringify(d)); };
  if (!m || req.method !== "POST") return send(404, { message: "not found" });
  if (req.headers.authorization !== "Bearer service-role-local") return send(401, { message: "bad key" });
  const client = await pool.connect();
  try {
    const info = await procInfo(m[1]);
    const args = JSON.parse(body || "{}");
    const names = (info.proargnames ?? []).slice(0, info.pronargs);
    const used = names.filter((n) => n in args);
    const params = used.map((n) => { const v = args[n]; return v !== null && typeof v === "object" ? JSON.stringify(v) : v; });
    const call = `public.${m[1]}(${used.map((n, i) => `${n} => $${i + 1}::${info.types[names.indexOf(n)]}`).join(", ")})`;
    await client.query("begin");
    await client.query("set local role service_role");
    let out;
    if (info.proretset || info.typtype === "c") {
      const rows = (await client.query(`select to_jsonb(r) as j from ${call} r`, params)).rows.map((r) => r.j);
      out = info.proretset ? rows : rows[0] ?? null;
    } else {
      out = (await client.query(`select to_jsonb(${call}) as v`, params)).rows[0]?.v ?? null;
    }
    await client.query("commit");
    send(200, out);
  } catch (e) {
    await client.query("rollback").catch(() => {});
    send(e.http ?? 400, { message: e.message, code: e.code });
  } finally { client.release(); }
});

// ---------- Faux Stripe ----------
const stripeLog = [];
const sessions = new Map();
const charges = new Map();
const paymentIntents = new Map();
const webhooks = [];
function form(body) {
  const out = {};
  for (const [k, v] of new URLSearchParams(body)) {
    const keys = k.replace(/\]/g, "").split("[");
    let o = out;
    keys.forEach((key, i) => { if (i === keys.length - 1) o[key] = v; else o = o[key] ??= (/^\d+$/.test(keys[i + 1]) ? [] : {}); });
  }
  return out;
}
const stripeSrv = http.createServer(async (req, res) => {
  let body = "";
  for await (const c of req) body += c;
  const key = (req.headers.authorization ?? "").replace("Bearer ", "");
  const live = /_live_/.test(key);
  const send = (s, d) => { res.writeHead(s, { "Content-Type": "application/json" }); res.end(JSON.stringify(d)); };
  const url = new URL(req.url, "http://x");
  const p = form(body);
  stripeLog.push({ method: req.method, path: url.pathname, key, idem: req.headers["idempotency-key"], params: p });
  if (req.method === "POST" && url.pathname === "/v1/coupons") return send(200, { id: "coupon_" + crypto.randomUUID().slice(0, 8) });
  if (req.method === "POST" && url.pathname === "/v1/checkout/sessions") {
    const id = "cs_" + (live ? "live" : "test") + "_" + crypto.randomUUID().replace(/-/g, "").slice(0, 16);
    const amount = (p.line_items ?? []).reduce((s, li) => s + Number(li.price_data?.unit_amount ?? 0) * Number(li.quantity), 0);
    const s = { id, url: "https://checkout.stripe.test/" + id, metadata: p.metadata, livemode: live, currency: "eur", amount_total: amount - Number(p._discount ?? 0), payment_status: "unpaid", params: p };
    sessions.set(id, s);
    return send(200, s);
  }
  let m;
  if (req.method === "GET" && (m = /^\/v1\/checkout\/sessions\/(.+)$/.exec(url.pathname))) {
    const s = sessions.get(decodeURIComponent(m[1]));
    return s ? send(200, { ...s, payment_intent: s.pi ? paymentIntents.get(s.pi) : null }) : send(404, { error: { message: "No such session" } });
  }
  if (req.method === "GET" && (m = /^\/v1\/charges\/(.+)$/.exec(url.pathname))) {
    const c = charges.get(m[1]); return c ? send(200, c) : send(404, { error: { message: "No such charge" } });
  }
  if (req.method === "GET" && (m = /^\/v1\/payment_intents\/(.+)$/.exec(url.pathname))) {
    const pi = paymentIntents.get(m[1]); return pi ? send(200, pi) : send(404, { error: { message: "No such pi" } });
  }
  if (url.pathname === "/v1/webhook_endpoints" && req.method === "GET") return send(200, { data: webhooks.filter((w) => w.live === live) });
  if (url.pathname === "/v1/webhook_endpoints" && req.method === "POST") {
    const w = { id: "we_" + crypto.randomUUID().slice(0, 8), url: p.url, enabled_events: p.enabled_events, status: "enabled", live, secret: "whsec_" + crypto.randomBytes(16).toString("hex") };
    webhooks.push(w); return send(200, w);
  }
  if (req.method === "DELETE" && (m = /^\/v1\/webhook_endpoints\/(.+)$/.exec(url.pathname))) {
    const i = webhooks.findIndex((w) => w.id === m[1]); if (i >= 0) webhooks.splice(i, 1); return send(200, { deleted: true });
  }
  send(404, { error: { message: "unknown " + url.pathname } });
});

// ---------- Faux Resend ----------
const mails = [];
let resendStatus = 200;
const resendSrv = http.createServer(async (req, res) => {
  let body = "";
  for await (const c of req) body += c;
  mails.push({ idem: req.headers["idempotency-key"], body: JSON.parse(body) });
  res.writeHead(resendStatus, { "Content-Type": "application/json" });
  res.end(JSON.stringify(resendStatus === 200 ? { id: "re_" + mails.length } : { message: "boom" }));
});

const listen = (srv) => new Promise((r) => srv.listen(0, "127.0.0.1", () => r(srv.address().port)));
const jwt = (payload) => "e30." + Buffer.from(JSON.stringify(payload)).toString("base64url") + ".sig";
const sign = (raw, secret, t = Math.floor(Date.now() / 1000)) =>
  `t=${t},v1=${crypto.createHmac("sha256", secret).update(`${t}.${raw}`).digest("hex")}`;
const call = (h, { method = "POST", body, headers = {} } = {}) =>
  h(new Request("https://fn.local/", { method, headers: { "Content-Type": "application/json", ...headers }, body: body === undefined ? undefined : (typeof body === "string" ? body : JSON.stringify(body)) }));

let checkout, webhook, worker, admin, ADMIN, ship;
before(async () => {
  const [pr, ps, pm] = await Promise.all([listen(rest), listen(stripeSrv), listen(resendSrv)]);
  Object.assign(ENV, {
    SUPABASE_URL: `http://127.0.0.1:${pr}`, SUPABASE_SERVICE_ROLE_KEY: "service-role-local",
    STRIPE_API_BASE: `http://127.0.0.1:${ps}`, RESEND_API_BASE: `http://127.0.0.1:${pm}`,
    STRIPE_SECRET_KEY: "sk_live_local", STRIPE_WEBHOOK_SECRET: "whsec_live_local",
    SITE_ORIGINS: "https://nexoraappweb.github.io",
  });
  checkout = await load("create-checkout");
  webhook = await load("stripe-webhook");
  worker = await load("email-worker");
  admin = await load("admin-tools");
  ADMIN = (await q("select user_id from public.admins limit 1"))[0].user_id;
  ship = { adresse: "1 rue du Test", code_postal: "75001", ville: "Paris", pays: "France", cgv_acceptees: { version: "2026-12-12" } };
});
after(async () => { rest.close(); stripeSrv.close(); resendSrv.close(); await pool.end(); });

async function newOrder(items, { promo = null, test = false, user = null, email = "client.fn@example.com" } = {}) {
  const c = await pool.connect();
  try {
    await c.query("begin");
    await c.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(user ? { sub: user, role: "authenticated" } : { role: "anon" })]);
    await c.query(`select set_config('request.headers', $1, true)`, [JSON.stringify({ "x-forwarded-for": "10.0.0." + Math.floor(Math.random() * 250) })]);
    await c.query(`set local role ${user ? "authenticated" : "anon"}`);
    const r = (await c.query(`select * from public.place_order($1::jsonb, $2, 'Client Fn', $3::jsonb, $4, $5)`, [JSON.stringify(items), email, JSON.stringify(ship), promo, test])).rows[0];
    await c.query("commit");
    return r;
  } catch (e) { await c.query("rollback"); throw e; } finally { c.release(); }
}
const SITE = "https://consoledepot.fr/";

test("create-checkout : commande invitée sans jeton refusée (v2)", async () => {
  const o = await newOrder([{ slug: "dualsense", qty: 1 }]);
  const r = await call(checkout, { body: { order_id: o.o_id, site_url: SITE, v: 2 }, headers: { authorization: "Bearer " + jwt({ role: "anon" }), origin: "https://nexoraappweb.github.io" } });
  assert.equal(r.status, 403);
});

test("create-checkout : session créée avec montants de la base, jeton et moyens des réglages", async () => {
  const o = await newOrder([{ slug: "dualsense", qty: 2 }, { slug: "station", qty: 1 }], { promo: "CONSOL10" });
  const r = await call(checkout, { body: { order_id: o.o_id, site_url: SITE, v: 2, token: o.o_token }, headers: { authorization: "Bearer " + jwt({ role: "anon" }), origin: "https://nexoraappweb.github.io" } });
  const d = await r.json();
  assert.equal(r.status, 200, JSON.stringify(d));
  assert.equal(r.headers.get("access-control-allow-origin"), "https://nexoraappweb.github.io");
  const s = stripeLog.filter((x) => x.path === "/v1/checkout/sessions").at(-1);
  assert.equal(s.key, "sk_live_local");
  assert.deepEqual(s.params.allowed_payment_method_types, ["card", "klarna"]);
  assert.match(s.params.success_url, new RegExp(`#/commande/${o.o_number}\\?t=${o.o_token}`));
  assert.equal(s.params.metadata.order_id, o.o_id);
  assert.equal(s.params.metadata.mode, "live");
  const lines = s.params.line_items.reduce((t, li) => t + Number(li.price_data.unit_amount) * Number(li.quantity), 0);
  const db = (await q("select subtotal_cents, discount_cents, total_cents, stripe_session_id from public.orders where id = $1", [o.o_id]))[0];
  assert.equal(lines, db.subtotal_cents);
  assert.ok(s.params.discounts?.[0]?.coupon, "coupon de remise appliqué");
  assert.equal(db.stripe_session_id, d.id);
});

test("create-checkout : commande d'un compte payable seulement par ce compte", async () => {
  const o = await newOrder([{ slug: "dualsense", qty: 1 }], { user: ADMIN, email: "admin.fn@example.com" });
  const other = await call(checkout, { body: { order_id: o.o_id, site_url: SITE, v: 2, token: o.o_token }, headers: { authorization: "Bearer " + jwt({ sub: crypto.randomUUID(), role: "authenticated" }) } });
  assert.equal(other.status, 403);
  const own = await call(checkout, { body: { order_id: o.o_id, site_url: SITE, v: 2 }, headers: { authorization: "Bearer " + jwt({ sub: ADMIN, role: "authenticated" }) } });
  assert.equal(own.status, 200);
});

test("create-checkout : commande de test = admin + clé de test uniquement", async () => {
  const o = await newOrder([{ slug: "test-paiement-stripe", qty: 1 }], { user: ADMIN, test: true, email: "admin.fn@example.com" });
  const noKey = await call(checkout, { body: { order_id: o.o_id, site_url: SITE, v: 2 }, headers: { authorization: "Bearer " + jwt({ sub: ADMIN, role: "authenticated" }) } });
  assert.equal((await noKey.json()).error, "stripe_test_non_configure");
  ENV.STRIPE_TEST_SECRET_KEY = "sk_test_local";
  const ok = await call(checkout, { body: { order_id: o.o_id, site_url: SITE, v: 2 }, headers: { authorization: "Bearer " + jwt({ sub: ADMIN, role: "authenticated" }) } });
  assert.equal(ok.status, 200);
  const s = stripeLog.filter((x) => x.path === "/v1/checkout/sessions").at(-1);
  assert.equal(s.key, "sk_test_local");
  assert.equal(s.params.metadata.mode, "test");
  assert.equal(Number(s.params.line_items[0].price_data.unit_amount), 50);
});

test("create-checkout : ancienne version du site limitée aux commandes récentes ; origine inconnue refusée", async () => {
  const o = await newOrder([{ slug: "dualsense", qty: 1 }]);
  const bad = await call(checkout, { body: { order_id: o.o_id, site_url: "https://pirate.example/", v: 2, token: o.o_token } });
  assert.equal(bad.status, 400);
  const fresh = await call(checkout, { body: { order_id: o.o_id, site_url: SITE } });
  assert.equal(fresh.status, 200);
  await q("update public.orders set created_at = now() - interval '3 hours' where id = $1", [o.o_id]);
  const old = await call(checkout, { body: { order_id: o.o_id, site_url: SITE } });
  assert.equal((await old.json()).error, "lien_expire");
});

test("stripe-webhook : sans secret = 500 (Stripe réessaiera), signature invalide = 400", async () => {
  const keep = ENV.STRIPE_WEBHOOK_SECRET;
  delete ENV.STRIPE_WEBHOOK_SECRET;
  const hadTest = ENV.STRIPE_TEST_SECRET_KEY;
  const r1 = await call(webhook, { body: "{}", headers: { "stripe-signature": "t=1,v1=00" } });
  assert.equal(r1.status, 500);
  ENV.STRIPE_WEBHOOK_SECRET = keep;
  const raw = JSON.stringify({ id: "evt_bad", type: "checkout.session.completed", livemode: true, data: { object: { id: "cs_x" } } });
  const r2 = await call(webhook, { body: raw, headers: { "stripe-signature": sign(raw, "whsec_autre") } });
  assert.equal(r2.status, 400);
  const r3 = await call(webhook, { body: raw, headers: { "stripe-signature": sign(raw, keep, Math.floor(Date.now() / 1000) - 3600) } });
  assert.equal(r3.status, 400, "signature trop ancienne refusée (rejeu)");
  ENV.STRIPE_TEST_SECRET_KEY = hadTest;
});

test("stripe-webhook : paiement confirmé, rejoué deux fois sans doublon", async () => {
  const o = await newOrder([{ slug: "station", qty: 1 }]);
  const co = await call(checkout, { body: { order_id: o.o_id, site_url: SITE, v: 2, token: o.o_token } });
  const sid = (await co.json()).id;
  const sess = sessions.get(sid);
  paymentIntents.set("pi_live_1", { id: "pi_live_1", metadata: { order_id: o.o_id }, payment_method: { type: "card", card: { wallet: { type: "apple_pay" } } } });
  Object.assign(sess, { payment_status: "paid", pi: "pi_live_1", amount_total: Number((await q("select total_cents from public.orders where id=$1", [o.o_id]))[0].total_cents) });
  const raw = JSON.stringify({ id: "evt_paid_1", type: "checkout.session.completed", livemode: true, data: { object: { id: sid } } });
  const r = await call(webhook, { body: raw, headers: { "stripe-signature": sign(raw, ENV.STRIPE_WEBHOOK_SECRET) } });
  assert.equal(r.status, 200, await r.clone().text());
  const again = await call(webhook, { body: raw, headers: { "stripe-signature": sign(raw, ENV.STRIPE_WEBHOOK_SECRET) } });
  assert.equal((await again.json()).duplicate, true);
  const db = (await q("select payment_status, payment_method, stock_applied from public.orders where id=$1", [o.o_id]))[0];
  assert.deepEqual([db.payment_status, db.payment_method, db.stock_applied], ["paid", "apple_pay", true]);
  assert.equal(Number((await q("select count(*) n from public.email_outbox where order_id=$1 and kind='order_paid'", [o.o_id]))[0].n), 1);
  assert.equal((await q("select status from public.stripe_events where id='evt_paid_1'"))[0].status, "processed");
});

test("stripe-webhook : événement de test signé avec le secret de test ne confirme pas une commande réelle", async () => {
  ENV.STRIPE_TEST_SECRET_KEY = "sk_test_local";
  ENV.STRIPE_TEST_WEBHOOK_SECRET = "whsec_test_local";
  const o = await newOrder([{ slug: "station", qty: 1 }]);
  const id = "cs_test_forge";
  sessions.set(id, { id, metadata: { order_id: o.o_id }, livemode: false, currency: "eur", payment_status: "paid", amount_total: 2999 });
  const raw = JSON.stringify({ id: "evt_forge_1", type: "checkout.session.completed", livemode: false, data: { object: { id } } });
  const r = await call(webhook, { body: raw, headers: { "stripe-signature": sign(raw, "whsec_test_local") } });
  assert.equal((await r.json()).result, "mode_incoherent");
  assert.equal((await q("select payment_status from public.orders where id=$1", [o.o_id]))[0].payment_status, "pending");
  const lying = JSON.stringify({ id: "evt_forge_2", type: "checkout.session.completed", livemode: true, data: { object: { id } } });
  const r2 = await call(webhook, { body: lying, headers: { "stripe-signature": sign(lying, "whsec_test_local") } });
  assert.equal(r2.status, 400, "un événement signé avec le secret de test ne peut pas se dire live");
});

test("stripe-webhook : session expirée puis remboursement partiel", async () => {
  const o = await newOrder([{ slug: "dualsense", qty: 1 }], { promo: "CONSOL10" });
  const co = await call(checkout, { body: { order_id: o.o_id, site_url: SITE, v: 2, token: o.o_token } });
  const sid = (await co.json()).id;
  const raw = JSON.stringify({ id: "evt_exp_1", type: "checkout.session.expired", livemode: true, data: { object: { id: sid } } });
  await call(webhook, { body: raw, headers: { "stripe-signature": sign(raw, ENV.STRIPE_WEBHOOK_SECRET) } });
  const db = (await q("select status::text, payment_status, promo_released from public.orders where id=$1", [o.o_id]))[0];
  assert.deepEqual([db.status, db.payment_status, db.promo_released], ["cancelled", "failed", true]);
  // paiement puis remboursement partiel
  const o2 = await newOrder([{ slug: "dualsense", qty: 1 }]);
  const total = Number((await q("select total_cents from public.orders where id=$1", [o2.o_id]))[0].total_cents);
  await q("select public.svc_payment_succeeded($1, 'cs_y', 'pi_live_2', $2, 'eur', 'card', true)", [o2.o_id, total]);
  paymentIntents.set("pi_live_2", { id: "pi_live_2", metadata: { order_id: o2.o_id } });
  charges.set("ch_live_2", { id: "ch_live_2", payment_intent: "pi_live_2", amount_refunded: 1000 });
  const rr = JSON.stringify({ id: "evt_ref_1", type: "charge.refunded", livemode: true, data: { object: { id: "ch_live_2" } } });
  await call(webhook, { body: rr, headers: { "stripe-signature": sign(rr, ENV.STRIPE_WEBHOOK_SECRET) } });
  const d2 = (await q("select payment_status, refunded_cents from public.orders where id=$1", [o2.o_id]))[0];
  assert.deepEqual([d2.payment_status, d2.refunded_cents], ["partially_refunded", 1000]);
});

test("email-worker : jeton obligatoire, attente sans fournisseur, envoi idempotent avec fournisseur", async () => {
  const deny = await call(worker, { body: {} });
  assert.equal(deny.status, 401);
  const tok = (await q("select decrypted_secret from vault.decrypted_secrets where name='cd_internal_token'"))[0].decrypted_secret;
  delete ENV.RESEND_API_KEY;
  const r1 = await (await call(worker, { body: {}, headers: { "x-cd-internal": tok } })).json();
  assert.ok(r1.waiting >= 1, JSON.stringify(r1));
  const pend = (await q("select count(*) n from public.email_outbox where status='pending' and last_error like 'fournisseur_non_configure%'"))[0].n;
  assert.ok(Number(pend) >= 1);
  // fournisseur configuré
  Object.assign(ENV, { RESEND_API_KEY: "re_local", EMAIL_FROM: "CONSOL DÉPÔT <commandes@exemple.fr>" });
  await q("update public.email_outbox set next_attempt_at = now() where status = 'pending'");
  const r2 = await (await call(worker, { body: {}, headers: { "x-cd-internal": tok } })).json();
  assert.ok(r2.sent >= 1, JSON.stringify(r2));
  const paid = mails.find((m) => /confirmée/.test(m.body.subject));
  assert.ok(paid, "e-mail de confirmation envoyé");
  assert.match(paid.idem, /^paid:/);
  assert.match(paid.body.html, /#\/commande\/NY-\d{6}\?t=[0-9a-f-]{36}/);
  assert.ok(paid.body.text.includes("Total TTC"));
  assert.doesNotMatch(paid.body.html, /service-role|sk_live|whsec/);
  // échec fournisseur : nouvelle tentative programmée
  resendStatus = 500;
  const o = await newOrder([{ slug: "station", qty: 1 }]);
  const total = Number((await q("select total_cents from public.orders where id=$1", [o.o_id]))[0].total_cents);
  await q("select public.svc_payment_succeeded($1, 'cs_z', 'pi_z', $2, 'eur', 'card', true)", [o.o_id, total]);
  await call(worker, { body: {}, headers: { "x-cd-internal": tok } });
  const row = (await q("select status, attempts, next_attempt_at > now() as later from public.email_outbox where order_id=$1", [o.o_id]))[0];
  assert.deepEqual([row.status, row.attempts, row.later], ["pending", 1, true]);
  resendStatus = 200;
});

test("admin-tools : réservé aux admins ; création du webhook de test et vérification avec le secret stocké", async () => {
  const no = await call(admin, { body: { action: "diagnostics" }, headers: { authorization: "Bearer " + jwt({ sub: crypto.randomUUID() }) } });
  assert.equal(no.status, 403);
  const diag = await (await call(admin, { body: { action: "diagnostics" }, headers: { authorization: "Bearer " + jwt({ sub: ADMIN }) } })).json();
  assert.equal(diag.stripe_live.cle, "secrète live");
  assert.ok(diag.base && "commandes" in diag.base);
  delete ENV.STRIPE_TEST_WEBHOOK_SECRET;
  ENV.STRIPE_TEST_SECRET_KEY = "sk_test_local";
  const setup = await (await call(admin, { body: { action: "setup_test_webhook" }, headers: { authorization: "Bearer " + jwt({ sub: ADMIN }) } })).json();
  assert.equal(setup.ok, true, JSON.stringify(setup));
  const stored = (await q("select decrypted_secret from vault.decrypted_secrets where name='cd_stripe_test_whsec'"))[0].decrypted_secret;
  const ep = webhooks.find((w) => !w.live);
  assert.equal(stored, ep.secret);
  // un événement de test signé avec ce secret est accepté (commande de test)
  const o = await newOrder([{ slug: "test-paiement-stripe", qty: 1 }], { user: ADMIN, test: true, email: "admin.fn@example.com" });
  const sid = "cs_test_ok";
  sessions.set(sid, { id: sid, metadata: { order_id: o.o_id }, livemode: false, currency: "eur", payment_status: "paid", amount_total: 50 });
  const raw = JSON.stringify({ id: "evt_test_ok", type: "checkout.session.completed", livemode: false, data: { object: { id: sid } } });
  const r = await (await call(webhook, { body: raw, headers: { "stripe-signature": sign(raw, stored) } })).json();
  assert.equal(r.result, "ok");
  const db = (await q("select payment_status, is_test, stock_applied from public.orders where id=$1", [o.o_id]))[0];
  assert.deepEqual([db.payment_status, db.is_test, db.stock_applied], ["paid", true, false]);
});

test("email-worker : accusé de réception de rétractation (date, heure, contenu, texte échappé)", async () => {
  const { render } = await import(pathToFileURL(path.join(FN, "email-worker/templates.ts")).href);
  const r = render("withdrawal_ack", {
    order: { number: "NY-000123", created_at: "2026-12-10T10:00:00Z", is_test: false, total_cents: 7900, subtotal_cents: 7900, discount_cents: 0, shipping_cents: 0 },
    items: [{ name: "Manette DualSense", quantity: 1, unit_price_cents: 7900 }],
    settings: { company: { name: "CONSOL DÉPÔT" } },
    payload: { recue_le: "2026-12-14T15:42:10Z", nom: "Camille <script>", portee: "partiel", details: "La manette & le câble", email: "camille@example.com", withdrawal_id: "w1" },
  });
  assert.match(r.subject, /Accusé de réception : rétractation de la commande NY-000123/);
  assert.match(r.text, /14 décembre 2026 à 16:42 \(heure de Paris\)/);
  assert.match(r.text, /une partie de la commande : La manette & le câble/);
  assert.ok(r.html.includes("Camille &lt;script&gt;") && !r.html.includes("<script>"));
});
