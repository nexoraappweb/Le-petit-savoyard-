-- CONSOL DÉPÔT — Tests de la refonte : RLS, commandes, paiements, e-mails, anti-abus.
-- À exécuter DANS UNE TRANSACTION, après les migrations. Le bloc se termine volontairement par une exception qui
-- contient le rapport JSON : toute la transaction est annulée, aucune donnée de test ne reste en base.
-- Note : les numéros de commande consommés par les tests (séquence) ne sont pas réutilisés : simples trous de numérotation.

create function pg_temp.try_sql(p_role text, p_claims text, p_sql text) returns text
language plpgsql as $f$
declare v_err text;
begin
  perform set_config('request.jwt.claims', p_claims, true);
  execute format('set local role %I', p_role);
  begin
    execute p_sql;
    v_err := 'OK';
  exception when others then v_err := sqlerrm;
  end;
  execute 'reset role';
  return v_err;
end $f$;

do $tests$
declare
  res jsonb := '[]'::jsonb;
  v_admin uuid; v_user uuid := gen_random_uuid();
  v_n int; v_m int; v_ok boolean; v_err text; v_txt text; v jsonb;
  o1 record; ot record; op record; orf record; orw record;
  v_stock_before int; v_stock_after int; v_used_before int; v_used_after int;
  anon_claims constant text := '{"role":"anon"}';
  ship constant jsonb := '{"adresse":"1 rue du Test","code_postal":"75001","ville":"Paris","pays":"France","cgv_acceptees":{"version":"2026-12-12"}}';
  admin_claims text; user_claims text;
begin
  select user_id into v_admin from public.admins order by created_at limit 1;
  admin_claims := jsonb_build_object('sub', v_admin, 'role', 'authenticated')::text;
  user_claims := jsonb_build_object('sub', v_user, 'role', 'authenticated')::text;
  perform set_config('request.headers', '{"x-forwarded-for":"203.0.113.10"}', true);

  -- T01 : commande anonyme, total recalculé en base à partir du catalogue publié
  perform set_config('request.jwt.claims', anon_claims, true);
  execute 'set local role anon';
  select * into o1 from public.place_order('[{"slug":"dualsense","qty":1},{"slug":"station","qty":2}]'::jsonb,
                                           'client.test@example.com', 'Client Test', ship, 'CONSOL10', false);
  execute 'reset role';
  select round(((select (p->>'price')::numeric from public.site_content s, jsonb_array_elements(s.value->'products') p
                  where s.key = 'content' and p->>'id' = 'dualsense')
              + 2 * (select (p->>'price')::numeric from public.site_content s, jsonb_array_elements(s.value->'products') p
                  where s.key = 'content' and p->>'id' = 'station')) * 100)::int into v_n;
  v_m := v_n - v_n * 10 / 100;  -- CONSOL10 = -10 %
  res := res || jsonb_build_object('test', 'T01 commande anonyme : prix et remise calculés en base', 'ok',
    o1.o_number like 'NY-%' and o1.o_token is not null and o1.o_total_cents = v_m,
    'detail', format('%s total=%s attendu=%s', o1.o_number, o1.o_total_cents, v_m));

  -- T02 à T06 : refus attendus
  v_err := pg_temp.try_sql('anon', anon_claims,
    $q$select public.place_order('[{"slug":"test-paiement-stripe","qty":1}]'::jsonb, 'x@example.com', 'X', '{"adresse":"a","code_postal":"1","ville":"v","pays":"France","cgv_acceptees":{"version":"v"}}'::jsonb, null, true)$q$);
  res := res || jsonb_build_object('test', 'T02 commande de test interdite au public', 'ok', v_err = 'acces_refuse', 'detail', v_err);

  v_err := pg_temp.try_sql('anon', anon_claims,
    $q$select public.place_order('[{"slug":"test-paiement-stripe","qty":1}]'::jsonb, 'x@example.com', 'X', '{"adresse":"a","code_postal":"1","ville":"v","pays":"France","cgv_acceptees":{"version":"v"}}'::jsonb, null, false)$q$);
  res := res || jsonb_build_object('test', 'T03 produit de test introuvable dans le parcours public', 'ok', v_err = 'produit_introuvable', 'detail', v_err);

  v_err := pg_temp.try_sql('anon', anon_claims,
    $q$select public.place_order('[{"slug":"dualsense","qty":1}]'::jsonb, 'x@example.com', 'X', '{"adresse":"a","code_postal":"1","ville":"v","pays":"France"}'::jsonb, null, false)$q$);
  res := res || jsonb_build_object('test', 'T04 acceptation des CGV obligatoire', 'ok', v_err = 'cgv_requises', 'detail', v_err);

  v_err := pg_temp.try_sql('anon', anon_claims,
    $q$select public.place_order('[{"slug":"dualsense","qty":1}]'::jsonb, 'x@example.com', 'X', '{"adresse":"a","code_postal":"1","ville":"v","pays":"États-Unis","cgv_acceptees":{"version":"v"}}'::jsonb, null, false)$q$);
  res := res || jsonb_build_object('test', 'T05 pays hors zone refusé', 'ok', v_err = 'pays_non_livre', 'detail', v_err);

  v_err := pg_temp.try_sql('anon', anon_claims,
    $q$select public.place_order('[{"slug":"ps5-pro","qty":10},{"slug":"ps5-pro","qty":10}]'::jsonb, 'x@example.com', 'X', '{"adresse":"a","code_postal":"1","ville":"v","pays":"France","cgv_acceptees":{"version":"v"}}'::jsonb, null, false)$q$);
  res := res || jsonb_build_object('test', 'T06 lignes en double cumulées pour le contrôle du stock', 'ok', v_err = 'stock_insuffisant', 'detail', v_err);

  v_err := pg_temp.try_sql('anon', anon_claims,
    $q$select public.place_order('[{"slug":"dualsense","qty":"1; drop table orders"}]'::jsonb, 'x@example.com', 'X', '{"adresse":"a","code_postal":"1","ville":"v","pays":"France","cgv_acceptees":{"version":"v"}}'::jsonb, null, false)$q$);
  res := res || jsonb_build_object('test', 'T06b quantité non numérique refusée', 'ok', v_err = 'quantite_invalide', 'detail', v_err);

  -- T07 : administrateur : commande de test isolée (TEST-, 0,50 €, marquée is_test)
  perform set_config('request.jwt.claims', admin_claims, true);
  execute 'set local role authenticated';
  select * into ot from public.place_order('[{"slug":"test-paiement-stripe","qty":1}]'::jsonb, 'admin.test@example.com', 'Admin Test', ship, null, true);
  execute 'reset role';
  res := res || jsonb_build_object('test', 'T07 paiement test 0,50 € réservé à l''admin et isolé', 'ok',
    ot.o_number like 'TEST-%' and ot.o_total_cents = 50 and (select is_test from public.orders where id = ot.o_id), 'detail', ot.o_number);

  -- T08 : lecture publique du contenu : sauvegardes invisibles, réglages visibles
  perform set_config('request.jwt.claims', anon_claims, true);
  execute 'set local role anon';
  select count(*) filter (where key like 'backup%'), count(*) filter (where key in ('content', 'settings')) into v_n, v_m from public.site_content;
  execute 'reset role';
  res := res || jsonb_build_object('test', 'T08 sauvegardes non lisibles par le public', 'ok', v_n = 0 and v_m = 2, 'detail', format('backups=%s publics=%s', v_n, v_m));

  -- T09 : personne ne peut s'attribuer le rôle administrateur
  v_err := pg_temp.try_sql('authenticated', user_claims, format('insert into public.admins(user_id) values (%L)', v_user));
  res := res || jsonb_build_object('test', 'T09 un compte ne peut pas devenir administrateur', 'ok', v_err <> 'OK', 'detail', v_err);
  v_err := pg_temp.try_sql('anon', anon_claims, format('insert into public.admins(user_id) values (%L)', v_user));
  res := res || jsonb_build_object('test', 'T09b un visiteur ne peut pas devenir administrateur', 'ok', v_err <> 'OK', 'detail', v_err);

  -- T10 : écriture directe interdite (commandes, contenu, promotions)
  v_err := pg_temp.try_sql('anon', anon_claims, $q$update public.site_content set value = '{}' where key = 'content'$q$);
  select count(*) into v_n from public.site_content where key = 'content' and value = '{}'::jsonb;
  res := res || jsonb_build_object('test', 'T10 contenu non modifiable par un visiteur', 'ok', v_n = 0, 'detail', v_err);
  v_err := pg_temp.try_sql('authenticated', user_claims, format('update public.orders set payment_status = %L where id = %L', 'paid', o1.o_id));
  select payment_status into v_txt from public.orders where id = o1.o_id;
  res := res || jsonb_build_object('test', 'T10b un client ne peut pas marquer une commande payée', 'ok', v_txt = 'pending', 'detail', v_err || ' / ' || v_txt);
  v_err := pg_temp.try_sql('anon', anon_claims, $q$update public.promotions set percent_off = 100$q$);
  select count(*) into v_n from public.promotions where percent_off = 100;
  res := res || jsonb_build_object('test', 'T10c promotions non modifiables', 'ok', v_n = 0, 'detail', v_err);

  -- T11 : file d'e-mails et journal Stripe invisibles pour le public et les clients
  v_err := pg_temp.try_sql('anon', anon_claims, 'select count(*) from public.email_outbox');
  res := res || jsonb_build_object('test', 'T11 file d''e-mails inaccessible au public', 'ok', v_err <> 'OK', 'detail', v_err);
  perform set_config('request.jwt.claims', user_claims, true);
  execute 'set local role authenticated';
  select count(*) into v_n from public.email_outbox;
  select count(*) into v_m from public.orders;
  execute 'reset role';
  res := res || jsonb_build_object('test', 'T11b un client ne voit ni la file d''e-mails ni les commandes des autres', 'ok', v_n = 0 and v_m = 0,
                                   'detail', format('emails=%s commandes=%s', v_n, v_m));

  -- T12 : suivi par jeton
  perform set_config('request.jwt.claims', anon_claims, true);
  execute 'set local role anon';
  v := public.order_status_public(o1.o_number, o1.o_token);
  v_txt := coalesce(public.order_status_public(o1.o_number, gen_random_uuid())::text, 'null');
  execute 'reset role';
  res := res || jsonb_build_object('test', 'T12 suivi : bon jeton = détails, mauvais jeton = rien', 'ok',
    v->>'payment_status' = 'pending' and v_txt = 'null' and v ? 'items' and not (v ? 'email'), 'detail', v->>'number');

  -- T13 : paiement confirmé (webhook) : statut, stock, e-mail, idempotence
  select (p->>'stock')::int into v_stock_before from public.site_content s, jsonb_array_elements(s.value->'products') p
   where s.key = 'content' and p->>'id' = 'station';
  v_txt := public.svc_payment_succeeded(o1.o_id, 'cs_test_x', 'pi_test_x', o1.o_total_cents, 'eur', 'card', true);
  select (p->>'stock')::int into v_stock_after from public.site_content s, jsonb_array_elements(s.value->'products') p
   where s.key = 'content' and p->>'id' = 'station';
  v_err := public.svc_payment_succeeded(o1.o_id, 'cs_test_x', 'pi_test_x', o1.o_total_cents, 'eur', 'card', true);
  select count(*) into v_n from public.email_outbox where order_id = o1.o_id and kind = 'order_paid';
  res := res || jsonb_build_object('test', 'T13 paiement confirmé : payé, stock décrémenté une fois, un seul e-mail', 'ok',
    v_txt = 'ok' and v_err = 'deja_payee' and v_n = 1 and v_stock_after = greatest(0, v_stock_before - 2)
    and (select payment_status from public.orders where id = o1.o_id) = 'paid',
    'detail', format('1er=%s 2e=%s emails=%s stock %s->%s', v_txt, v_err, v_n, v_stock_before, v_stock_after));

  -- T14 : montant incohérent refusé (et alerte admin)
  perform set_config('request.jwt.claims', anon_claims, true);
  execute 'set local role anon';
  select * into op from public.place_order('[{"slug":"dualsense","qty":1}]'::jsonb, 'client2@example.com', 'Client Deux', ship, null, false);
  execute 'reset role';
  v_txt := public.svc_payment_succeeded(op.o_id, 'cs_test_y', 'pi_test_y', op.o_total_cents - 100, 'eur', 'card', true);
  res := res || jsonb_build_object('test', 'T14 montant différent de la commande refusé', 'ok',
    v_txt = 'montant_incoherent' and (select payment_status from public.orders where id = op.o_id) = 'pending', 'detail', v_txt);

  -- T14b : mode incohérent (événement test sur une commande réelle)
  v_txt := public.svc_payment_succeeded(op.o_id, 'cs_test_y', 'pi_test_y', op.o_total_cents, 'eur', 'card', false);
  res := res || jsonb_build_object('test', 'T14b paiement de test refusé sur une commande réelle', 'ok', v_txt = 'mode_incoherent', 'detail', v_txt);

  -- T15 : échec de paiement : annulation, code promo libéré, e-mail d'échec
  select used_count into v_used_before from public.promotions where code = 'CONSOL10';
  perform set_config('request.jwt.claims', anon_claims, true);
  execute 'set local role anon';
  select * into orf from public.place_order('[{"slug":"dualsense","qty":1}]'::jsonb, 'client3@example.com', 'Client Trois', ship, 'CONSOL10', false);
  execute 'reset role';
  update public.orders set stripe_session_id = 'cs_test_z' where id = orf.o_id;
  v_txt := public.svc_payment_failed(orf.o_id, 'cs_test_z', 'expired');
  select used_count into v_used_after from public.promotions where code = 'CONSOL10';
  select count(*) into v_n from public.email_outbox where order_id = orf.o_id and kind = 'payment_failed';
  res := res || jsonb_build_object('test', 'T15 échec : commande annulée, code promo libéré, e-mail', 'ok',
    v_txt = 'ok' and v_used_after = v_used_before and v_n = 1
    and (select status::text || '/' || payment_status from public.orders where id = orf.o_id) = 'cancelled/failed',
    'detail', format('promo %s->%s emails=%s', v_used_before, v_used_after, v_n));

  -- T15b : une ancienne session expirée n'annule pas la commande en cours
  update public.orders set payment_status = 'pending', status = 'confirmed', stripe_session_id = 'cs_new' where id = orf.o_id;
  v_txt := public.svc_payment_failed(orf.o_id, 'cs_old', 'expired');
  res := res || jsonb_build_object('test', 'T15b session périmée ignorée', 'ok', v_txt = 'ancienne_session', 'detail', v_txt);

  -- T16 : remboursements partiel puis total, sans doublon d'e-mail
  v_txt := public.svc_refund(o1.o_id, 'ch_x', 1000);
  v_err := public.svc_refund(o1.o_id, 'ch_x', 1000);
  v := to_jsonb(public.svc_refund(o1.o_id, 'ch_x', o1.o_total_cents));
  select count(*) into v_n from public.email_outbox where order_id = o1.o_id and kind = 'order_refunded';
  res := res || jsonb_build_object('test', 'T16 remboursements : partiel, rejoué, total', 'ok',
    v_txt = 'ok' and v_err = 'deja_traite' and v #>> '{}' = 'ok' and v_n = 2
    and (select payment_status from public.orders where id = o1.o_id) = 'refunded', 'detail', format('emails=%s', v_n));

  -- T17 : expédition par l'admin : e-mail d'expédition automatique (une seule fois)
  perform set_config('request.jwt.claims', anon_claims, true);
  execute 'set local role anon';
  select * into op from public.place_order('[{"slug":"dualsense","qty":1}]'::jsonb, 'client4@example.com', 'Client Quatre', ship, null, false);
  execute 'reset role';
  perform public.svc_payment_succeeded(op.o_id, 'cs_s', 'pi_s', op.o_total_cents, 'eur', 'card', true);
  v_err := pg_temp.try_sql('authenticated', admin_claims,
    format('select public.admin_set_tracking(%L, %L, %L, %L, true)', op.o_number, 'Colissimo', '6A12345678901', 'https://www.laposte.fr/outils/suivre-vos-envois?code=6A12345678901'));
  v_m := 0;
  update public.orders set status = 'out_for_delivery' where id = op.o_id;
  update public.orders set status = 'shipped' where id = op.o_id;
  select count(*) into v_n from public.email_outbox where order_id = op.o_id and kind = 'order_shipped';
  res := res || jsonb_build_object('test', 'T17 expédition : e-mail unique avec suivi transporteur', 'ok',
    v_err = 'OK' and v_n = 1 and (select carrier from public.orders where id = op.o_id) = 'Colissimo', 'detail', v_err || format(' emails=%s', v_n));
  v_err := pg_temp.try_sql('authenticated', user_claims,
    format('select public.admin_set_tracking(%L, %L, %L, %L, true)', op.o_number, 'X', 'Y', null));
  res := res || jsonb_build_object('test', 'T17b un client ne peut pas modifier une expédition', 'ok', v_err = 'acces_refuse', 'detail', v_err);

  -- T18 : limitation de débit du suivi (anti-énumération)
  v_n := 0; v_err := null;
  perform set_config('request.headers', '{"x-forwarded-for":"198.51.100.77"}', true);
  for i in 1..25 loop
    begin
      perform * from public.track_order('NY-' || lpad(i::text, 6, '0'), 'inconnu@example.com');
      v_n := v_n + 1;
    exception when others then v_err := sqlerrm; exit;
    end;
  end loop;
  res := res || jsonb_build_object('test', 'T18 suivi limité à 20 essais / 10 min par IP', 'ok', v_n = 20 and v_err = 'trop_de_requetes', 'detail', format('%s essais puis %s', v_n, v_err));

  -- T19 : avis réservés aux acheteurs
  v_err := pg_temp.try_sql('authenticated', user_claims, $q$insert into public.reviews(site_id, rating, title, body) values ('dualsense', 5, 'Top', 'Très bien')$q$);
  res := res || jsonb_build_object('test', 'T19 avis refusé sans achat vérifié', 'ok', v_err = 'achat_requis', 'detail', v_err);
  v_err := pg_temp.try_sql('anon', anon_claims, 'select user_id from public.reviews limit 1');
  res := res || jsonb_build_object('test', 'T19b identifiant des auteurs d''avis non lisible', 'ok', v_err <> 'OK', 'detail', v_err);
  v_err := pg_temp.try_sql('anon', anon_claims, 'select id, site_id, rating, body, author_name from public.reviews limit 1');
  res := res || jsonb_build_object('test', 'T19c lecture publique des avis (colonnes autorisées)', 'ok', v_err = 'OK', 'detail', v_err);

  -- T20 : formulaire de contact : enregistré + alerte, anti-abus
  perform set_config('request.headers', '{"x-forwarded-for":"192.0.2.55"}', true);
  v_n := 0; v_err := null;
  for i in 1..7 loop
    v_txt := pg_temp.try_sql('anon', anon_claims, format(
      'insert into public.contact_messages(name, email, message) values (%L, %L, %L)', 'Test', 'test@example.com', 'Message ' || i));
    if v_txt = 'OK' then v_n := v_n + 1; else v_err := v_txt; exit; end if;
  end loop;
  res := res || jsonb_build_object('test', 'T20 contact : 5 messages / heure / IP puis blocage', 'ok', v_n = 5 and v_err = 'trop_de_requetes',
                                   'detail', format('%s acceptés puis %s', v_n, v_err));

  -- T21 : fonctions de service inaccessibles au public
  v_err := pg_temp.try_sql('anon', anon_claims, format('select public.svc_payment_succeeded(%L, null, null, 1, %L, null, true)', o1.o_id, 'eur'));
  res := res || jsonb_build_object('test', 'T21 fonctions de paiement réservées au serveur', 'ok', v_err like 'permission denied%', 'detail', v_err);
  v_err := pg_temp.try_sql('authenticated', user_claims, 'select public.svc_secret_get(''cd_internal_token'')');
  res := res || jsonb_build_object('test', 'T21b secrets internes illisibles', 'ok', v_err like 'permission denied%', 'detail', v_err);

  -- T22 : Storage : énumération des fichiers impossible pour le public
  v_err := pg_temp.try_sql('anon', anon_claims,
    $q$do $x$ begin if (select count(*) from storage.objects) > 0 then raise exception 'fichiers_visibles'; end if; end $x$$q$);
  res := res || jsonb_build_object('test', 'T22 liste des fichiers Storage non publique', 'ok', v_err <> 'fichiers_visibles', 'detail', v_err);

  -- T23 : reprise de paiement après échec (moins de 48 h)
  update public.orders set payment_status = 'failed', status = 'cancelled' where id = orf.o_id;
  v_txt := public.svc_reopen_for_payment(orf.o_id);
  res := res || jsonb_build_object('test', 'T23 reprise du paiement d''une commande échouée', 'ok',
    v_txt in ('ok', 'promo_expiree') and (v_txt <> 'ok' or (select payment_status from public.orders where id = orf.o_id) = 'pending'), 'detail', v_txt);

  -- T24 : fonctions de déclenchement non appelables par l'API
  v_err := pg_temp.try_sql('anon', anon_claims, 'select public.grant_owner_admin()');
  res := res || jsonb_build_object('test', 'T24 fonction grant_owner_admin non exposée', 'ok', v_err like 'permission denied%', 'detail', v_err);

  -- T25 : compatibilité avec le site actuellement en ligne (create_order, track_order, lecture du contenu)
  perform set_config('request.headers', '{"x-forwarded-for":"203.0.113.99"}', true);
  v_err := pg_temp.try_sql('anon', anon_claims,
    $q$select public.create_order('[{"slug":"dualsense","qty":1}]'::jsonb, 'ancien.site@example.com', 'Ancien Site', '{"adresse":"a","code_postal":"1","ville":"v","pays":"France"}'::jsonb, null)$q$);
  res := res || jsonb_build_object('test', 'T25 ancien parcours create_order toujours fonctionnel', 'ok', v_err = 'OK', 'detail', v_err);
  perform set_config('request.jwt.claims', anon_claims, true);
  execute 'set local role anon';
  select count(*) into v_n from public.track_order(o1.o_number, 'client.test@example.com');
  execute 'reset role';
  res := res || jsonb_build_object('test', 'T25b ancien suivi numéro + e-mail toujours fonctionnel', 'ok', v_n = 1, 'detail', v_n);


  -- T26 : rétractation en ligne (étape 8) — identification, accusé de réception, idempotence, droits
  if to_regprocedure('public.request_withdrawal(text,text,text,text,text,text)') is not null then
    perform set_config('request.headers', '{"x-forwarded-for":"203.0.113.140"}', true);
    perform set_config('request.jwt.claims', anon_claims, true);
    execute 'set local role anon';
    select * into orw from public.place_order('[{"slug":"dualsense","qty":1}]'::jsonb, 'retract.test@example.com', 'Client Test', ship, null, false);
    execute 'reset role';
    perform public.svc_payment_succeeded(orw.o_id, 'cs_test_w', 'pi_test_w', orw.o_total_cents, 'eur', 'card', true);
    o1 := orw;  -- commande payée dédiée à ces tests
    v_err := pg_temp.try_sql('anon', anon_claims, format($q$select public.request_withdrawal(%L, null, 'pas.moi@example.com', 'Camille Martin')$q$, o1.o_number));
    res := res || jsonb_build_object('test', 'T26 rétractation : mauvaise identification refusée', 'ok', v_err like '%commande_introuvable%', 'detail', v_err);

    perform set_config('request.jwt.claims', anon_claims, true);
    execute 'set local role anon';
    begin
      v := public.request_withdrawal(o1.o_number, null, 'RETRACT.TEST@EXAMPLE.COM', 'Client Test', 'tout', null);
    exception when others then v := jsonb_build_object('erreur', sqlerrm);
    end;
    execute 'reset role';
    select count(*) into v_n from public.email_outbox where order_id = o1.o_id and kind = 'withdrawal_ack' and to_email = 'retract.test@example.com'
       and payload ? 'recue_le' and payload->>'portee' = 'tout';
    select count(*) into v_m from public.email_outbox where kind = 'admin_alert' and payload->>'type' = 'retractation' and payload->>'commande' = o1.o_number;
    res := res || jsonb_build_object('test', 'T26b rétractation numéro + e-mail : enregistrée, accusé (date, heure, contenu) et alerte admin',
      'ok', coalesce((v->>'ok')::boolean, false) and v_n = 1 and v_m = 1, 'detail', format('%s ack=%s alerte=%s', v, v_n, v_m));

    perform set_config('request.jwt.claims', anon_claims, true);
    execute 'set local role anon';
    begin
      v := public.request_withdrawal(o1.o_number, o1.o_token::text, null, 'Client Test', 'tout', null);
    exception when others then v := jsonb_build_object('erreur', sqlerrm);
    end;
    execute 'reset role';
    select count(*) into v_n from public.withdrawals where order_id = o1.o_id;
    select count(*) into v_m from public.email_outbox where order_id = o1.o_id and kind = 'withdrawal_ack';
    res := res || jsonb_build_object('test', 'T26c rétractation par lien de suivi : double envoi = une seule demande, un seul accusé',
      'ok', coalesce((v->>'deja')::boolean, false) and v_n = 1 and v_m = 1, 'detail', format('%s demandes=%s accusés=%s', v, v_n, v_m));

    v_err := pg_temp.try_sql('anon', anon_claims, format($q$select public.request_withdrawal(%L, %L, null, 'Client Test', 'partiel', null)$q$, o1.o_number, o1.o_token));
    res := res || jsonb_build_object('test', 'T26d rétractation partielle : produits concernés obligatoires', 'ok', v_err like '%details_requis%', 'detail', v_err);

    perform set_config('request.headers', '{"x-forwarded-for":"203.0.113.141"}', true);
    perform set_config('request.jwt.claims', anon_claims, true);
    execute 'set local role anon';
    select * into op from public.place_order('[{"slug":"dualsense","qty":1}]'::jsonb, 'impaye@example.com', 'Client Impayé', ship, null, false);
    execute 'reset role';
    v_err := pg_temp.try_sql('anon', anon_claims, format($q$select public.request_withdrawal(%L, %L, null, 'Client Impayé')$q$, op.o_number, op.o_token));
    res := res || jsonb_build_object('test', 'T26e rétractation refusée sur une commande non payée', 'ok', v_err like '%commande_non_payee%', 'detail', v_err);

    v_err := pg_temp.try_sql('anon', anon_claims, 'select count(*) from public.withdrawals');
    res := res || jsonb_build_object('test', 'T26f demandes de rétractation illisibles par le public', 'ok', v_err like '%permission denied%', 'detail', v_err);
  end if;
  raise exception 'RAPPORT_TESTS %', res::text;
end $tests$;
