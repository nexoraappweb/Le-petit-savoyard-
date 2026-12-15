-- CONSOL DÉPÔT — Refonte 2026-12 — Étape 7 : contenus publiés (retrait des textes de démonstration, cohérence de l'offre).
-- Chaque remplacement ne s'applique QUE si le texte actuel est exactement le texte de démonstration connu :
-- un texte déjà réécrit dans l'administration n'est jamais écrasé. Sauvegarde préalable dans site_content (lecture admin).

-- 0. Sauvegarde du contenu publié avant modification
insert into public.site_content (key, value)
select 'backup-2026-12-13-avant-contenus', value from public.site_content where key = 'content'
on conflict (key) do nothing;

-- 1. Textes de démonstration -> textes définitifs (ou vides quand l'élément doit disparaître)
update public.site_content c set value = jsonb_set(c.value, '{texts}', (
  select jsonb_object_agg(k, case
    when k = 'Panier paiement' and v = 'Paiement simulé : aucune carte n’est demandée.' then 'Paiement sécurisé par Stripe. Nous ne voyons ni ne conservons tes données bancaires.'
    when k = 'Panier confirmation' and v = 'Commande simulée' then 'Commande enregistrée'
    when k = 'Avis mention' and v ~* 'd[ée]monstration' then ''
    when k = 'Avis liste' and v ~* 'avis fictif' then ''
    when k = 'FAQ liste' and v ~* 'd[ée]monstration' then ''
    when k = 'Réassurance liste' and v like '%Paiement simulé : aucune carte demandée%'
      then replace(v, 'Paiement simulé : aucune carte demandée', 'Paiement sécurisé par Stripe')
    when k = 'Page CGV' and v like '%par carte bancaire (CB, Visa, Mastercard), par PayPal, par Apple Pay (sur les appareils compatibles) ou par les autres moyens proposés à l’étape « Paiement »%'
      then replace(v, 'par carte bancaire (CB, Visa, Mastercard), par PayPal, par Apple Pay (sur les appareils compatibles) ou par les autres moyens proposés à l’étape « Paiement »',
                      'par carte bancaire (CB, Visa, Mastercard), par Apple Pay (sur les appareils compatibles), par Klarna (selon éligibilité) ou par les autres moyens effectivement proposés sur la page de paiement sécurisée')
    else v end)
  from jsonb_each_text(c.value->'texts') t(k, v)))
where c.key = 'content' and jsonb_typeof(c.value->'texts') = 'object';

-- 2. Avis de démonstration retirés (les avis réels viennent désormais de la table reviews, après achat vérifié et modération)
update public.site_content c set value = jsonb_set(c.value, '{lists,Avis}', coalesce((
  select jsonb_agg(a) from jsonb_array_elements(c.value#>'{lists,Avis}') a
  where not (a->>0 in ('Lucas M.', 'Inès R.', 'Karim B.')
             and (a->>1 like 'Commande passée en deux minutes%' or a->>1 like 'J’hésitais entre le Bundle Duo%' or a->>1 like 'Bon rapport qualité-prix sur la station%'))), '[]'::jsonb))
where c.key = 'content' and jsonb_typeof(c.value#>'{lists,Avis}') = 'array';

-- 3. Code CONSOL10 : la date de fin réelle côté serveur = celle annoncée sur le site (« Offre fin » : 31/12/2026 23:59, Paris)
update public.promotions set ends_at = '2026-12-31 23:59:59 Europe/Paris'::timestamptz
 where code = 'CONSOL10' and ends_at is null
   and exists (select 1 from public.site_content where key = 'content' and value#>>'{texts,Offre fin}' = '2026-12-31 23:59');
