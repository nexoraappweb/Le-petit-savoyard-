// Projet Supabase « Console depot » (clé anon = publique par conception, protégée par les règles RLS)
// Utilise UNIQUEMENT la clé « anon / publishable ». Jamais la clé « service_role ».
window.CD_CONFIG = {
  SITE_NAME: 'CONSOL DÉPÔT',
  SUPABASE_URL: 'https://wrwezdqaaeuhptnlaofq.supabase.co',
  SUPABASE_ANON_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Indyd2V6ZHFhYWV1aHB0bmxhb2ZxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTcwMTUwMzcsImV4cCI6MjExMjU5MTAzN30.2QFYjbvj03QoF_rk_nnLuNzm2WAPA-EEReOxdtctvl8',
  // true = paiement réel via Stripe Checkout (Edge Functions « create-checkout » et « stripe-webhook »).
  // Le secret STRIPE_SECRET_KEY doit être renseigné dans Supabase (Edge Functions > Secrets) AVANT de publier.
  // false = retour au mode « commande simulée, sans paiement ».
  PAY_LIVE: true,
  CGV_URL: 'index.html#/info/CGV',
  PRIVACY_URL: 'index.html#/info/Confidentialit%C3%A9'
};
