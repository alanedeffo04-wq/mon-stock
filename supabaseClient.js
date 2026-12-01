// =========================================================
// MON STOCK by NEXORA : supabaseClient.js
// Crée le client Supabase (window.db) pour toute l'application.
// Nécessite : config.js + la librairie supabase-js chargés avant.
// =========================================================

(function () {
  const { SUPABASE_URL, SUPABASE_ANON_KEY } = window.APP_CONFIG || {};

  if (!window.supabase) {
    throw new Error("Le SDK Supabase n'a pas pu être chargé.");
  }

  if (!SUPABASE_URL || !SUPABASE_ANON_KEY || SUPABASE_ANON_KEY.includes('COLLE_ICI')) {
    throw new Error('Configuration Supabase manquante : vérifie config.js');
  }

  window.db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: {
      persistSession: true,      // garde la session après fermeture du navigateur
      autoRefreshToken: true,
      detectSessionInUrl: true,  // nécessaire pour la réinitialisation du mot de passe
    },
  });
})();