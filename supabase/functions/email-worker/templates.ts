// Modèles des e-mails transactionnels CONSOL DÉPÔT (HTML responsive + texte brut).
// Identité : bleu PlayStation #1269FF dominant, bleu nuit #101827, bleu glacé #DCE8FF, rouge #E52B36 réservé aux remises.
// Aucune donnée bancaire, aucun secret, aucun jeton interne n'est inséré. Le lien de suivi ne donne accès qu'à la commande.

type Json = Record<string, any>;
export type Rendered = { subject: string; html: string; text: string };

const C = { blue: "#1269FF", night: "#101827", ice: "#DCE8FF", red: "#E52B36", ink: "#0F172A", muted: "#475569", line: "#E2E8F0" };

export const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
export const eur = (cents: number) => (Number(cents || 0) / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR" }).replace(/ /g, " ");
const dateFr = (d: string | null | undefined) => d ? new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Paris" }) : "";

// Délais annoncés par la boutique (identiques au site : CGV art. 7 et page Livraison)
const PAYS_35 = ["Italie", "Espagne", "Portugal", "Belgique", "Luxembourg", "Allemagne"];
export function delai(pays: string | undefined) {
  if (!pays || pays === "France") return "48 à 72 h ouvrables en France";
  return PAYS_35.includes(pays) ? "3 à 5 jours ouvrables" : "5 à 7 jours ouvrables";
}

function shell(o: { preheader: string; title: string; intro: string; body: string; cta?: { label: string; url: string }; test?: boolean; shop: Json }) {
  const shop = o.shop;
  const banner = o.test
    ? `<tr><td style="background:${C.ice};color:${C.night};font:600 13px/1.4 Arial,Helvetica,sans-serif;padding:10px 24px;text-align:center">Commande de TEST : paiement en mode test Stripe, aucun article ne sera expédié.</td></tr>`
    : "";
  const cta = o.cta
    ? `<tr><td style="padding:8px 24px 24px"><table role="presentation" cellspacing="0" cellpadding="0"><tr><td style="border-radius:10px;background:${C.blue}"><a href="${esc(o.cta.url)}" style="display:inline-block;padding:14px 22px;font:700 15px Arial,Helvetica,sans-serif;color:#ffffff;text-decoration:none;border-radius:10px">${esc(o.cta.label)}</a></td></tr></table></td></tr>`
    : "";
  const legal = [shop.name, shop.legal_form, shop.address].filter(Boolean).map(esc).join(" · ");
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(o.title)}</title></head>
<body style="margin:0;padding:0;background:#EEF3FB">
<span style="display:none!important;visibility:hidden;opacity:0;color:transparent;height:0;width:0;overflow:hidden">${esc(o.preheader)}</span>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#EEF3FB"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid ${C.line}">
<tr><td style="background:${C.night};background-image:linear-gradient(135deg,${C.night} 0%,#0B2A6B 60%,${C.blue} 100%);padding:22px 24px">
<div style="font:800 22px/1 Arial,Helvetica,sans-serif;letter-spacing:.06em;color:#ffffff">CONSOL <span style="color:${C.ice}">DÉPÔT</span></div>
<div style="font:600 12px/1.4 Arial,Helvetica,sans-serif;color:${C.ice};margin-top:6px;letter-spacing:.08em;text-transform:uppercase">Boutique PlayStation</div></td></tr>
${banner}
<tr><td style="padding:28px 24px 8px"><h1 style="margin:0 0 12px;font:800 22px/1.25 Arial,Helvetica,sans-serif;color:${C.ink}">${esc(o.title)}</h1>
<p style="margin:0;font:400 15px/1.6 Arial,Helvetica,sans-serif;color:${C.muted}">${o.intro}</p></td></tr>
<tr><td style="padding:16px 24px 8px">${o.body}</td></tr>
${cta}
<tr><td style="padding:18px 24px;background:#F8FAFF;border-top:1px solid ${C.line};font:400 12px/1.6 Arial,Helvetica,sans-serif;color:${C.muted}">
Une question ? Répondez à cet e-mail${shop.email ? ` ou écrivez à <a href="mailto:${esc(shop.email)}" style="color:${C.blue}">${esc(shop.email)}</a>` : ""}.<br>
${legal}<br>Revendeur PlayStation indépendant, non affilié à Sony. Cet e-mail vous est envoyé suite à votre commande.</td></tr>
</table></td></tr></table></body></html>`;
}

function itemsTable(items: Json[], order: Json) {
  const rows = items.map((i) => `<tr><td style="padding:10px 0;border-bottom:1px solid ${C.line};font:400 14px/1.4 Arial,Helvetica,sans-serif;color:${C.ink}">${esc(i.name)}<br><span style="color:${C.muted};font-size:12px">${i.quantity} × ${eur(i.unit_price_cents)}</span></td>
<td align="right" style="padding:10px 0;border-bottom:1px solid ${C.line};font:700 14px Arial,Helvetica,sans-serif;color:${C.ink};white-space:nowrap">${eur(i.unit_price_cents * i.quantity)}</td></tr>`).join("");
  const line = (label: string, value: string, color = C.muted, weight = 400) =>
    `<tr><td style="padding:4px 0;font:${weight} 14px Arial,Helvetica,sans-serif;color:${color}">${label}</td><td align="right" style="padding:4px 0;font:${weight} 14px Arial,Helvetica,sans-serif;color:${color};white-space:nowrap">${value}</td></tr>`;
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0">${rows}
${line("Sous-total", eur(order.subtotal_cents))}
${order.discount_cents > 0 ? line(`Remise${order.promo_code ? " " + esc(order.promo_code) : ""}`, "−" + eur(order.discount_cents), C.red, 700) : ""}
${line("Livraison", order.shipping_cents > 0 ? eur(order.shipping_cents) : "Offerte")}
${line("Total TTC", eur(order.total_cents), C.ink, 800)}</table>`;
}

function itemsText(items: Json[], order: Json) {
  return items.map((i) => `- ${i.name} : ${i.quantity} × ${eur(i.unit_price_cents)} = ${eur(i.unit_price_cents * i.quantity)}`).join("\n")
    + `\nSous-total : ${eur(order.subtotal_cents)}`
    + (order.discount_cents > 0 ? `\nRemise${order.promo_code ? " " + order.promo_code : ""} : −${eur(order.discount_cents)}` : "")
    + `\nLivraison : ${order.shipping_cents > 0 ? eur(order.shipping_cents) : "offerte"}\nTotal TTC : ${eur(order.total_cents)}`;
}

function address(order: Json) {
  const a = order.shipping_address ?? {};
  return [order.customer_name, a.adresse, a.complement, [a.code_postal, a.ville].filter(Boolean).join(" "), a.pays].filter(Boolean);
}

function box(title: string, lines: string[]) {
  return `<div style="margin:18px 0 0;padding:14px 16px;border-radius:12px;background:#F5F8FF;border:1px solid ${C.line}">
<div style="font:700 12px Arial,Helvetica,sans-serif;letter-spacing:.06em;text-transform:uppercase;color:${C.blue};margin-bottom:6px">${esc(title)}</div>
<div style="font:400 14px/1.6 Arial,Helvetica,sans-serif;color:${C.ink}">${lines.map(esc).join("<br>")}</div></div>`;
}

const footerText = (shop: Json) =>
  `\n\n--\n${[shop.name, shop.address].filter(Boolean).join(" · ")}\n${shop.email ? "Contact : " + shop.email + "\n" : ""}Revendeur PlayStation indépendant, non affilié à Sony.`;

export function render(kind: string, ctx: { order?: Json; items?: Json[]; settings?: Json; payload?: Json; trackUrl?: string }): Rendered {
  const shop: Json = { name: "CONSOL DÉPÔT", ...(ctx.settings?.company ?? {}) };
  const o = ctx.order ?? {};
  const items = ctx.items ?? [];
  const p = ctx.payload ?? {};
  const t = o.is_test ? "[TEST] " : "";
  const num = esc(o.number);
  const url = ctx.trackUrl ?? "";

  switch (kind) {
    case "order_paid": {
      const intro = `Bonjour ${esc(String(o.customer_name ?? "").split(" ")[0])},<br>nous avons bien reçu le paiement de votre commande <b>${num}</b> du ${esc(dateFr(o.created_at))}. Elle est confirmée et part en préparation.`;
      const body = itemsTable(items, o) + box("Livraison", [...address(o), `Délai annoncé : ${delai(o.shipping_address?.pays)}, à compter de l'expédition.`])
        + box("Paiement", [`Payé le ${dateFr(o.paid_at ?? o.created_at)}${o.payment_method ? " (" + String(o.payment_method).replace("_", " ") + ")" : ""}`, `Montant : ${eur(o.total_cents)} TTC`]);
      return {
        subject: `${t}Commande ${o.number} confirmée : merci pour votre achat`,
        html: shell({ preheader: `Paiement reçu : commande ${o.number} confirmée.`, title: "Merci, votre commande est confirmée", intro, body, cta: url ? { label: "Suivre ma commande", url } : undefined, test: o.is_test, shop }),
        text: `${t}Merci, votre commande est confirmée\n\nNous avons bien reçu le paiement de votre commande ${o.number} du ${dateFr(o.created_at)}.\n\n${itemsText(items, o)}\n\nLivraison : ${address(o).join(", ")}\nDélai annoncé : ${delai(o.shipping_address?.pays)}, à compter de l'expédition.\n${url ? "\nSuivre ma commande : " + url : ""}${footerText(shop)}`,
      };
    }
    case "payment_pending": {
      const intro = `Votre commande <b>${num}</b> est enregistrée, mais <b>elle n'est pas encore confirmée</b> : votre moyen de paiement demande une validation supplémentaire.`;
      const body = `<p style="margin:0 0 12px;font:400 15px/1.6 Arial,Helvetica,sans-serif;color:${C.ink}">Nous vous écrirons dès que le paiement sera confirmé. Aucun article n'est préparé avant cette confirmation.</p>` + itemsTable(items, o);
      return {
        subject: `${t}Commande ${o.number} : paiement en cours de vérification`,
        html: shell({ preheader: "Paiement en attente de validation : commande pas encore confirmée.", title: "Paiement en cours de vérification", intro, body, cta: url ? { label: "Voir l'état de ma commande", url } : undefined, test: o.is_test, shop }),
        text: `${t}Paiement en cours de vérification\n\nVotre commande ${o.number} est enregistrée mais n'est pas encore confirmée : votre moyen de paiement demande une validation. Nous vous écrirons dès que le paiement sera confirmé. Aucun article n'est préparé avant cette confirmation.\n\n${itemsText(items, o)}\n${url ? "\nÉtat de la commande : " + url : ""}${footerText(shop)}`,
      };
    }
    case "payment_failed": {
      const reason = p.reason === "session_expiree" ? "le délai de paiement a expiré" : "le paiement n'a pas été accepté";
      const intro = `Le paiement de votre commande <b>${num}</b> n'a pas abouti (${esc(reason)}). La commande n'est pas validée et ne sera pas expédiée.`;
      const body = `<p style="margin:0 0 12px;font:400 15px/1.6 Arial,Helvetica,sans-serif;color:${C.ink}">Si un montant apparaît en attente sur votre compte, il sera libéré automatiquement par votre banque. Vous pouvez reprendre le paiement depuis le lien ci-dessous pendant 48 heures après la commande, si les articles sont toujours disponibles.</p>` + itemsTable(items, o);
      return {
        subject: `${t}Commande ${o.number} : paiement non abouti`,
        html: shell({ preheader: "Le paiement n'a pas abouti : votre commande n'est pas validée.", title: "Paiement non abouti", intro, body, cta: url ? { label: "Reprendre ma commande", url } : undefined, test: o.is_test, shop }),
        text: `${t}Paiement non abouti\n\nLe paiement de votre commande ${o.number} n'a pas abouti (${reason}). La commande n'est pas validée et ne sera pas expédiée. Si un montant apparaît en attente sur votre compte, il sera libéré automatiquement par votre banque.\n\n${itemsText(items, o)}\n${url ? "\nReprendre ma commande (48 h) : " + url : ""}${footerText(shop)}`,
      };
    }
    case "order_shipped": {
      const lines = [o.carrier ? `Transporteur : ${o.carrier}` : "", o.tracking_number ? `Numéro de suivi : ${o.tracking_number}` : "", `Délai annoncé : ${delai(o.shipping_address?.pays)}`].filter(Boolean);
      const intro = `Bonne nouvelle : votre commande <b>${num}</b> a été expédiée.`;
      const body = box("Expédition", lines) + box("Adresse de livraison", address(o)) + `<div style="height:12px"></div>` + itemsTable(items, o);
      const cta = o.tracking_url ? { label: "Suivre mon colis", url: o.tracking_url } : (url ? { label: "Suivre ma commande", url } : undefined);
      return {
        subject: `${t}Votre commande ${o.number} est en route`,
        html: shell({ preheader: `Commande ${o.number} expédiée${o.carrier ? " avec " + o.carrier : ""}.`, title: "Votre commande est en route", intro, body, cta, test: o.is_test, shop }),
        text: `${t}Votre commande est en route\n\nVotre commande ${o.number} a été expédiée.\n${lines.join("\n")}\n${o.tracking_url ? "Suivre le colis : " + o.tracking_url + "\n" : ""}\nAdresse : ${address(o).join(", ")}\n\n${itemsText(items, o)}\n${url ? "\nSuivre ma commande : " + url : ""}${footerText(shop)}`,
      };
    }
    case "order_refunded": {
      const full = Boolean(p.full);
      const intro = `Nous avons effectué un remboursement de <b>${eur(p.amount_cents)}</b> pour votre commande <b>${num}</b>, sur le moyen de paiement utilisé lors de l'achat.`;
      const body = box("Remboursement", [`Montant de ce remboursement : ${eur(p.amount_cents)}`, `Total remboursé sur la commande : ${eur(p.refunded_total_cents)} sur ${eur(o.total_cents)}`, full ? "La commande est intégralement remboursée." : "Remboursement partiel."])
        + `<p style="margin:14px 0 0;font:400 14px/1.6 Arial,Helvetica,sans-serif;color:${C.muted}">Le délai d'apparition sur votre relevé dépend de votre banque (en général 5 à 10 jours ouvrés).</p>`;
      return {
        subject: `${t}Remboursement de votre commande ${o.number}`,
        html: shell({ preheader: `Remboursement de ${eur(p.amount_cents)} effectué.`, title: full ? "Votre commande est remboursée" : "Remboursement partiel effectué", intro, body, cta: url ? { label: "Voir ma commande", url } : undefined, test: o.is_test, shop }),
        text: `${t}Remboursement de votre commande ${o.number}\n\nMontant de ce remboursement : ${eur(p.amount_cents)}\nTotal remboursé : ${eur(p.refunded_total_cents)} sur ${eur(o.total_cents)}\n${full ? "La commande est intégralement remboursée." : "Remboursement partiel."}\nLe délai d'apparition dépend de votre banque (en général 5 à 10 jours ouvrés).${url ? "\n\nVoir ma commande : " + url : ""}${footerText(shop)}`,
      };
    }
    case "withdrawal_ack": {
      // Accusé de réception de la rétractation (C. consom. art. L. 221-21) : date, heure et contenu de la demande
      const at = p.recue_le ? new Date(p.recue_le) : new Date();
      const quand = `${at.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Paris" })} à ${at.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" })} (heure de Paris)`;
      const portee = p.portee === "partiel" ? `une partie de la commande : ${String(p.details ?? "")}` : "l'ensemble de la commande";
      const lignes = [`Commande : ${o.number} du ${dateFr(o.created_at)}`, `Demande reçue le ${quand}`, `Nom indiqué : ${String(p.nom ?? "")}`, `Rétractation portant sur ${portee}`, `Accusé de réception envoyé à : ${String(p.email ?? "")}`, `Référence de la demande : ${String(p.withdrawal_id ?? "")}`];
      const intro = `Nous avons bien reçu votre déclaration de rétractation pour la commande <b>${num}</b>, le ${esc(quand)}.`;
      const suite = `<p style="margin:14px 0 0;font:400 14px/1.6 Arial,Helvetica,sans-serif;color:${C.ink}">Prochaines étapes : nous vous envoyons par e-mail l'adresse de retour (et, le cas échéant, une étiquette prépayée) ; les frais de retour sont à notre charge. Renvoyez les produits au plus tard 14 jours après votre demande. Le remboursement intervient au plus tard 14 jours après réception de votre décision, sur le moyen de paiement utilisé ; il peut être différé jusqu'à la récupération des produits ou la réception d'une preuve de leur expédition.</p>`;
      return {
        subject: `${t}Accusé de réception : rétractation de la commande ${o.number}`,
        html: shell({ preheader: `Rétractation reçue le ${quand}.`, title: "Votre rétractation est enregistrée", intro, body: box("Contenu de votre demande", lignes) + suite + `<div style="height:12px"></div>` + itemsTable(items, o), cta: url ? { label: "Voir ma commande", url } : undefined, test: o.is_test, shop }),
        text: `${t}Accusé de réception de votre rétractation\n\nNous avons bien reçu votre déclaration de rétractation pour la commande ${o.number}, le ${quand}.\n\n${lignes.join("\n")}\n\nProchaines étapes : nous vous envoyons par e-mail l'adresse de retour (et, le cas échéant, une étiquette prépayée) ; les frais de retour sont à notre charge. Renvoyez les produits au plus tard 14 jours après votre demande. Le remboursement intervient au plus tard 14 jours après réception de votre décision, sur le moyen de paiement utilisé ; il peut être différé jusqu'à la récupération des produits ou la réception d'une preuve de leur expédition.\n\n${itemsText(items, o)}${url ? "\n\nVoir ma commande : " + url : ""}${footerText(shop)}`,
      };
    }
    case "test": {
      return {
        subject: "[TEST] E-mail de test CONSOL DÉPÔT",
        html: shell({ preheader: "E-mail de test de la boutique.", title: "E-mail de test", intro: "Cet e-mail confirme que l'envoi des e-mails transactionnels fonctionne (fournisseur, expéditeur et mise en page).", body: "", shop }),
        text: `E-mail de test CONSOL DÉPÔT\n\nCet e-mail confirme que l'envoi des e-mails transactionnels fonctionne.${footerText(shop)}`,
      };
    }
    default: { // admin_alert
      const labels: Json = { retractation: "Demande de rétractation (à traiter sous 14 jours)", contact: "Nouveau message de contact", email_echec: "Échec d'envoi d'un e-mail client", litige: "Litige (contestation de paiement)", montant_incoherent: "Montant de paiement incohérent", incoherence_mode: "Paiement test/live incohérent" };
      const title = labels[p.type] ?? "Alerte boutique";
      const lines = Object.entries(p).filter(([k]) => k !== "type").map(([k, v]) => `${k} : ${typeof v === "object" ? JSON.stringify(v) : v}`);
      return {
        subject: `[CONSOL DÉPÔT] ${title}`,
        html: shell({ preheader: title, title, intro: "Alerte automatique de la boutique (administration).", body: box("Détails", lines), shop }),
        text: `${title}\n\n${lines.join("\n")}${footerText(shop)}`,
      };
    }
  }
}
