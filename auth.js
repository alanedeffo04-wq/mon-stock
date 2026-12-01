// =========================================================
// MON STOCK by NEXORA : auth.js
// Inscription, connexion, session, protection des pages
// =========================================================

const Auth = {
  store: null, // boutique de l'utilisateur (mise en cache)

  async getSession() {
    const { data } = await db.auth.getSession();
    return data.session;
  },

  // Protège une page privée : redirige vers login si non connecté
  async requireAuth() {
    const session = await this.getSession();
    if (!session) {
      window.location.replace(new URL('login.html', window.location.href).href);
      return null;
    }
    return session;
  },

  // Boutique de l'utilisateur (null si pas encore configurée)
  async getStore(force = false) {
    if (this.store && !force) return this.store;
    const session = await this.getSession();
    if (!session) return null;
    const { data, error } = await db
      .from('stores')
      .select('*')
      .eq('owner_id', session.user.id)
      .maybeSingle();
    if (error) throw error;
    this.store = data;
    return data;
  },

  // Où envoyer l'utilisateur après connexion ?
  async routeAfterLogin() {
    const store = await this.getStore(true);
    window.location.replace(store ? 'dashboard.html' : 'onboarding.html');
  },

  // Pages login/register : si déjà connecté, on va directement à l'app
  async redirectIfLoggedIn() {
    const session = await this.getSession();
    if (session) await this.routeAfterLogin();
  },

  async signUp({ firstName, lastName, email, password }) {
    const fullName = `${firstName} ${lastName}`.trim();
    const { data, error } = await db.auth.signUp({
      email,
      password,
      options: { data: { full_name: fullName } },
    });
    if (error) throw error;
    return data; // data.session est null si la confirmation email est activée
  },

  async signIn(email, password) {
    const { data, error } = await db.auth.signInWithPassword({ email, password });
    if (error) throw error;
    return data;
  },

  async signOut() {
    await db.auth.signOut();
    this.store = null;
    window.location.replace('login.html');
  },

  async sendResetEmail(email) {
    const redirectTo = new URL('reset-password.html', window.location.href).href;
    const { error } = await db.auth.resetPasswordForEmail(email, { redirectTo });
    if (error) throw error;
  },

  async updatePassword(newPassword) {
    const { error } = await db.auth.updateUser({ password: newPassword });
    if (error) throw error;
  },
};

window.Auth = Auth;