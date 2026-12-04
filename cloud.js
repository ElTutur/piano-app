'use strict';
/* Sauvegarde en ligne. Deux cas :
   1. Appli ouverte par son lien claude.ai : la progression va dans un espace privé du compte Claude
      (data/users/<toi>/progress et data/users/<toi>/song-<id>).
   2. Appli installée (site en HTTPS) : la progression va dans la base Supabase « Piano-App »,
      après connexion par e-mail + mot de passe dans Profil. Tables : progress et imported_songs,
      protégées pour que chaque compte ne lise et n'écrive que ses propres lignes.
   Dans les deux cas, la copie du téléphone reste en secours, et la sauvegarde la plus récente gagne.
   Les deux sauvegardes sont séparées : passer de l'une à l'autre avec Exporter / Importer. */

const SUPA_URL = 'https://ycaoekolpjbynsvzdann.supabase.co';
const SUPA_KEY = 'sb_publishable_x8JXBv0euPHNNbNBmP-6yg_dO13A9mj'; // clé publique (faite pour être dans l'appli)
const SUPA_SESSION_KEY = 'pianoapp.supa.session';

const Cloud = { kind: null, back: null, ready: false, status: 'local', busy: Promise.resolve(), timer: 0, songIds: new Set(), lastSig: '' };
const progressBody = () => { const { imported, ...rest } = save; return rest; };
const clone = (o) => JSON.parse(JSON.stringify(o));

/* ---------- Compte Claude ---------- */
async function claudeBackend() {
  const [db, user] = await Promise.all([window.claude.use('db'), window.claude.use('user')]);
  if (!db || !user) return null;
  const uid = await user.id();
  if (!uid) return null;
  const col = db.collection('data/users/' + uid);
  const doc = (id) => col.doc(id);
  return {
    async load() {
      const [snap, list] = await Promise.all([doc('progress').get(), col.get()]);
      return {
        progress: snap.exists ? clone(snap.data()) : null,
        songs: list.docs.filter((d) => d.id.startsWith('song-') && d.exists).map((d) => clone(d.data()))
      };
    },
    saveProgress: (body) => doc('progress').set(body),
    saveSong: (s) => doc('song-' + s.id).set(s),
    deleteSong: (id) => doc('song-' + id).delete()
  };
}

/* ---------- Supabase (appli installée) ---------- */
const Supa = {
  session: null,
  load() { try { this.session = JSON.parse(localStorage.getItem(SUPA_SESSION_KEY)); } catch (e) { this.session = null; } },
  store(s) {
    this.session = s;
    try { s ? localStorage.setItem(SUPA_SESSION_KEY, JSON.stringify(s)) : localStorage.removeItem(SUPA_SESSION_KEY); } catch (e) { /* bloqué */ }
  },
  fromAuth(r) {
    return { access_token: r.access_token, refresh_token: r.refresh_token,
      expires_at: r.expires_at || Math.floor(Date.now() / 1000) + (r.expires_in || 3600),
      user_id: r.user && r.user.id, email: r.user && r.user.email };
  },
  async auth(path, body) {
    const res = await fetch(SUPA_URL + '/auth/v1/' + path, {
      method: 'POST', headers: { apikey: SUPA_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { const e = new Error(data.msg || data.error_description || data.message || 'erreur'); e.code = data.error_code || data.code || res.status; throw e; }
    return data;
  },
  // Mot de passe oublié : envoie un mail avec un lien (qui ramène ici avec type=recovery).
  async recover(email) {
    return this.auth('recover?redirect_to=' + encodeURIComponent(location.origin + location.pathname), { email });
  },
  async setPassword(accessToken, password) {
    const res = await fetch(SUPA_URL + '/auth/v1/user', {
      method: 'PUT', headers: { apikey: SUPA_KEY, Authorization: 'Bearer ' + accessToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ password })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { const e = new Error(data.msg || data.message || 'erreur'); e.code = data.error_code || data.code || res.status; throw e; }
    return data;
  },
  async token() {
    const s = this.session;
    if (!s) throw new Error('déconnecté');
    if (s.expires_at - 60 > Date.now() / 1000) return s.access_token;
    try {
      this.store(this.fromAuth(await this.auth('token?grant_type=refresh_token', { refresh_token: s.refresh_token })));
    } catch (e) {
      if (e.code !== 'refresh_token_not_found' && e.code !== 'refresh_token_already_used' && e.code !== 400) throw e;
      this.store(null); throw new Error('déconnecté'); // session refusée : il faut se reconnecter
    }
    return this.session.access_token;
  },
  async rest(method, path, body, prefer) {
    const headers = { apikey: SUPA_KEY, Authorization: 'Bearer ' + (await this.token()), 'Content-Type': 'application/json' };
    if (prefer) headers.Prefer = prefer;
    const res = await fetch(SUPA_URL + '/rest/v1/' + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return res.status === 204 || res.status === 201 ? null : res.json();
  }
};
// Lien de confirmation reçu par e-mail : il ramène dans l'appli avec la session dans l'adresse (#access_token=…).
let supaRecovery = null; // jeton reçu par un lien « mot de passe oublié » : sert à choisir un nouveau mot de passe
function supaReadHash() {
  if (/error_code=/.test(location.hash)) { // lien expiré ou déjà utilisé
    const p = new URLSearchParams(location.hash.slice(1));
    history.replaceState(null, '', location.pathname + location.search);
    setTimeout(() => toast(p.get('error_code') === 'otp_expired' ? 'Ce lien a expiré. Refais une demande « mot de passe oublié ».' : 'Ce lien ne marche plus.'), 600);
    return false;
  }
  if (!location.hash.includes('access_token=')) return false;
  const p = new URLSearchParams(location.hash.slice(1));
  history.replaceState(null, '', location.pathname + location.search);
  if (!p.get('refresh_token')) return false;
  if (p.get('type') === 'recovery') supaRecovery = p.get('access_token');
  let user = {};
  try { user = JSON.parse(atob(p.get('access_token').split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); } catch (e) { /* illisible */ }
  Supa.store(Supa.fromAuth({ access_token: p.get('access_token'), refresh_token: p.get('refresh_token'),
    expires_at: Number(p.get('expires_at')) || 0, expires_in: Number(p.get('expires_in')) || 3600,
    user: { id: user.sub, email: user.email } }));
  return true;
}
function supaBackend() {
  const uid = Supa.session.user_id;
  const up = 'resolution=merge-duplicates,return=minimal';
  return {
    async load() {
      const [prog, songs] = await Promise.all([
        Supa.rest('GET', 'progress?select=data'),
        Supa.rest('GET', 'imported_songs?select=data')
      ]);
      return { progress: prog && prog[0] ? prog[0].data : null, songs: (songs || []).map((r) => r.data) };
    },
    saveProgress: (body) => Supa.rest('POST', 'progress', { user_id: uid, data: body, updated_at: new Date().toISOString() }, up),
    saveSong: (s) => Supa.rest('POST', 'imported_songs', { user_id: uid, id: s.id, data: s }, up),
    deleteSong: (id) => Supa.rest('DELETE', 'imported_songs?id=eq.' + encodeURIComponent(id))
  };
}

/* ---------- Démarrage et fusion ---------- */
async function cloudInit() {
  try {
    if (window.claude && typeof window.claude.use === 'function') {
      Cloud.kind = 'claude';
      Cloud.back = await claudeBackend();
      if (!Cloud.back) return;
    } else {
      Cloud.kind = 'supa';
      Supa.load();
      const fromMail = supaReadHash();
      if (!Supa.session) { Cloud.status = 'login'; renderCloudStatus(); return; }
      Cloud.back = supaBackend();
      if (supaRecovery) { setTimeout(() => openNewPassword(supaRecovery), 500); supaRecovery = null; }
      else if (fromMail) toast('Compte confirmé, tu es connecté !');
    }
    await cloudConnect(false);
  } catch (e) {
    Cloud.status = 'error'; renderCloudStatus();
  }
}

// Récupère la sauvegarde en ligne et la fusionne avec celle du téléphone.
// choose = true (juste après une connexion) : si les deux diffèrent, on demande laquelle garder.
async function cloudConnect(choose) {
  Cloud.status = 'sync'; renderCloudStatus();
  const remote = await Cloud.back.load();
  Cloud.songIds = new Set(remote.songs.map((s) => s.id));
  Cloud.songRev = new Map(remote.songs.map((s) => [s.id, s.rev || 0]));
  const localIds = new Set(save.imported.map((s) => s.id));
  const merged = save.imported.concat(remote.songs.filter((s) => !localIds.has(s.id)));
  if (remote.progress) {
    let takeRemote;
    if (choose && hadLocalSave && remote.progress.xp !== save.xp) {
      takeRemote = await new Promise((resolve) => {
        const d = showDialog(`<p class="dlg-msg">Ce compte a déjà une progression (${remote.progress.xp} XP). Ce téléphone en a une autre (${save.xp} XP). Laquelle garder ?</p>
          <button class="btn" id="ch-remote">Celle du compte (${remote.progress.xp} XP)</button>
          <button class="btn ghost" id="ch-local">Celle du téléphone (${save.xp} XP)</button>`);
        d.addEventListener('click', (e) => { if (e.target === d) e.stopImmediatePropagation(); }, true); // pas de fermeture en touchant à côté
        d.querySelector('#ch-remote').addEventListener('click', () => { closeDialog(); resolve(true); });
        d.querySelector('#ch-local').addEventListener('click', () => { closeDialog(); resolve(false); });
      });
    } else {
      // Le plus récent gagne ; un téléphone tout neuf prend toujours la sauvegarde en ligne.
      takeRemote = !hadLocalSave || (remote.progress.updatedAt || 0) > (save.updatedAt || 0);
    }
    if (takeRemote) save = normalizeSave({ ...remote.progress, imported: merged });
    else save.imported = merged;
  } else save.imported = merged;
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* stockage local bloqué */ }
  hadLocalSave = true;
  Cloud.ready = true;
  render();
  await cloudPush(true);
}

// Appelée à chaque sauvegarde : regroupe les changements et envoie après 1,5 s de calme.
function cloudSchedule() {
  if (!Cloud.ready) return;
  clearTimeout(Cloud.timer);
  Cloud.timer = setTimeout(() => cloudPush(false), 1500);
}
function cloudPush(force) {
  Cloud.busy = Cloud.busy.then(async () => {
    if (!Cloud.ready) return;
    const back = Cloud.back;
    try {
      Cloud.status = 'sync'; renderCloudStatus();
      const body = clone(progressBody());
      const sig = JSON.stringify(body);
      if (force || sig !== Cloud.lastSig) { await back.saveProgress(body); Cloud.lastSig = sig; }
      const now = new Set(save.imported.map((s) => s.id));
      for (const s of save.imported) {
        // nouveau morceau, ou morceau modifié (nom, icône, couleur, favori : `rev` change)
        if (!Cloud.songIds.has(s.id) || (Cloud.songRev.get(s.id) || 0) !== (s.rev || 0)) { await back.saveSong(clone(s)); Cloud.songIds.add(s.id); Cloud.songRev.set(s.id, s.rev || 0); }
      }
      for (const id of [...Cloud.songIds]) if (!now.has(id)) { await back.deleteSong(id); Cloud.songIds.delete(id); }
      Cloud.status = 'ok';
    } catch (e) {
      if (e && e.message === 'déconnecté') { Cloud.ready = false; Cloud.status = 'login'; render(); return; }
      Cloud.status = e && e.code === 'quota_exceeded' ? 'full' : 'error';
    }
    renderCloudStatus();
  });
  return Cloud.busy;
}
// Hors connexion : on renvoie dès que le réseau revient.
window.addEventListener('online', () => { if (Cloud.ready && Cloud.status === 'error') cloudPush(true); });

/* ---------- Affichage dans Profil ---------- */
function cloudStatusText() {
  const where = Cloud.kind === 'supa' ? 'ton compte Piano-App' : 'ton compte Claude';
  return {
    local: '📱 Sauvegardée sur ce téléphone seulement.',
    login: '📱 Sauvegardée sur ce téléphone seulement. Connecte-toi pour la garder en ligne.',
    sync: '☁️ Envoi vers ' + where + '…',
    ok: '☁️ Sauvegardée dans ' + where + ' : tu la retrouves sur tous tes appareils.',
    error: '⚠️ ' + (Cloud.kind === 'supa' ? 'Pas de connexion' : 'Compte Claude injoignable') + ' : sauvegardée sur ce téléphone, nouvel essai au prochain changement.',
    full: '⚠️ Espace du compte plein : supprime un morceau importé.'
  }[Cloud.status];
}
function renderCloudStatus() { const el = document.getElementById('cloud-status'); if (el) el.textContent = cloudStatusText(); }

// Bouton de compte sous l'état de la sauvegarde (seulement dans l'appli installée).
function cloudAccountHtml() {
  if (Cloud.kind !== 'supa') return '';
  if (Supa.session && Cloud.status !== 'login') {
    return `<p class="muted" style="font-size:14px;font-weight:600">Connecté : ${esc(Supa.session.email || '')}</p>
      <button class="btn ghost" id="btn-logout">Se déconnecter</button>`;
  }
  return '<button class="btn" id="btn-login">Se connecter / créer mon compte</button>';
}
function bindCloudAccount() {
  const bi = document.getElementById('btn-login');
  if (bi) bi.addEventListener('click', openLogin);
  const bo = document.getElementById('btn-logout');
  if (bo) bo.addEventListener('click', async () => {
    if (!(await ask('Se déconnecter ? Ta progression reste sur ce téléphone, mais ne sera plus envoyée en ligne.', 'Se déconnecter'))) return;
    await Cloud.busy;
    try { await Supa.rest('POST', '../../auth/v1/logout'); } catch (e) { /* tant pis */ }
    Supa.store(null); Cloud.ready = false; Cloud.back = null; Cloud.status = 'login'; render();
  });
}
function openLogin() {
  const d = showDialog(`<p class="dlg-msg">Ton compte Piano-App garde ta progression en ligne.</p>
    <input class="dlg-input" id="lg-mail" type="email" autocomplete="email" placeholder="E-mail">
    <input class="dlg-input" id="lg-pass" type="password" autocomplete="current-password" placeholder="Mot de passe (6 caractères min.)">
    <p class="dlg-msg" id="lg-err" style="color:#e5484d;font-size:14px;min-height:1em"></p>
    <button class="btn" id="lg-in">Se connecter</button>
    <button class="btn ghost" id="lg-up">Créer mon compte</button>
    <button class="link-btn" id="lg-forgot" type="button">Mot de passe oublié ?</button>
    <button class="btn ghost" data-close>Annuler</button>`);
  const err = (m) => { d.querySelector('#lg-err').textContent = m; };
  const vals = () => ({ email: d.querySelector('#lg-mail').value.trim(), password: d.querySelector('#lg-pass').value });
  const busy = (on) => d.querySelectorAll('.btn').forEach((b) => { b.disabled = on; });
  d.querySelector('#lg-forgot').addEventListener('click', () => openForgot(d.querySelector('#lg-mail').value.trim()));
  d.querySelector('#lg-in').addEventListener('click', async () => {
    const v = vals(); if (!v.email || !v.password) return err('Écris ton e-mail et ton mot de passe.');
    busy(true);
    try { await supaSignedIn(await Supa.auth('token?grant_type=password', v)); }
    catch (e) {
      busy(false);
      err(e.code === 'email_not_confirmed' ? 'Confirme d’abord ton e-mail (lien reçu par mail).'
        : e.code === 'invalid_credentials' ? 'E-mail ou mot de passe incorrect.' : 'Connexion impossible. Vérifie ton réseau.');
    }
  });
  d.querySelector('#lg-up').addEventListener('click', async () => {
    const v = vals(); if (!v.email || v.password.length < 6) return err('Il faut un e-mail et un mot de passe de 6 caractères minimum.');
    busy(true);
    try {
      const r = await Supa.auth('signup', v);
      if (r.access_token) await supaSignedIn(r);
      else showDialog(`<p class="dlg-msg">Compte créé ! Ouvre le mail de confirmation envoyé à ${esc(v.email)} et clique sur le lien, puis reviens ici et clique « Se connecter ».</p>
        <button class="btn" data-close>OK</button>`);
    } catch (e) {
      busy(false);
      err(e.code === 'user_already_exists' ? 'Ce compte existe déjà : clique « Se connecter ».'
        : e.code === 'weak_password' ? 'Mot de passe trop faible.' : e.code === 'over_email_send_rate_limit' ? 'Trop d’e-mails envoyés : réessaie dans une heure.'
        : 'Création impossible. Vérifie ton réseau.');
    }
  });
}
// Mot de passe oublié : on demande l'e-mail, Supabase envoie un lien.
function openForgot(prefill) {
  const d = showDialog(`<p class="dlg-msg">Mot de passe oublié ? Écris ton e-mail : tu recevras un lien pour en choisir un nouveau.</p>
    <input class="dlg-input" id="fg-mail" type="email" autocomplete="email" placeholder="E-mail" value="${esc(prefill || '')}">
    <p class="dlg-msg" id="fg-err" style="color:#e5484d;font-size:14px;min-height:1em"></p>
    <button class="btn" id="fg-send">Envoyer le lien</button>
    <button class="btn ghost" data-close>Annuler</button>`);
  const err = (m) => { d.querySelector('#fg-err').textContent = m; };
  d.querySelector('#fg-send').addEventListener('click', async () => {
    const email = d.querySelector('#fg-mail').value.trim();
    if (!/^\S+@\S+\.\S+$/.test(email)) return err('Écris une adresse e-mail valide.');
    const btn = d.querySelector('#fg-send'); btn.disabled = true;
    try {
      await Supa.recover(email);
      closeDialog();
      showDialog(`<p class="dlg-msg">C’est envoyé ! Si un compte existe pour ${esc(email)}, un mail avec un lien vient d’arriver (regarde aussi les spams).</p>
        <p class="muted" style="font-weight:600;margin:-6px 0 14px">Clique le lien dans le mail : il ouvre l’appli et te laisse choisir un nouveau mot de passe.</p>
        <button class="btn" data-close>OK</button>`);
    } catch (e) {
      btn.disabled = false;
      err(e.code === 'over_email_send_rate_limit' || e.code === 429 ? 'Trop de mails envoyés : réessaie dans une heure.' : 'Envoi impossible. Vérifie ton réseau.');
    }
  });
}
// Arrivée par le lien du mail : choix du nouveau mot de passe (la session de récupération est déjà ouverte).
function openNewPassword(accessToken) {
  const d = showDialog(`<p class="dlg-msg">Choisis ton nouveau mot de passe.</p>
    <input class="dlg-input" id="np-pass" type="password" autocomplete="new-password" placeholder="Nouveau mot de passe (6 caractères min.)">
    <input class="dlg-input" id="np-pass2" type="password" autocomplete="new-password" placeholder="Écris-le une 2e fois">
    <p class="dlg-msg" id="np-err" style="color:#e5484d;font-size:14px;min-height:1em"></p>
    <button class="btn" id="np-ok">Enregistrer</button>`);
  d.addEventListener('click', (e) => { if (e.target === d) e.stopImmediatePropagation(); }, true); // pas de fermeture en touchant à côté
  const err = (m) => { d.querySelector('#np-err').textContent = m; };
  d.querySelector('#np-ok').addEventListener('click', async () => {
    const a = d.querySelector('#np-pass').value, b = d.querySelector('#np-pass2').value;
    if (a.length < 6) return err('6 caractères minimum.');
    if (a !== b) return err('Les deux mots de passe ne sont pas les mêmes.');
    const btn = d.querySelector('#np-ok'); btn.disabled = true;
    try {
      await Supa.setPassword(accessToken, a);
      closeDialog(); toast('Mot de passe changé ! Tu es connecté.'); render();
    } catch (e) {
      btn.disabled = false;
      err(e.code === 'same_password' ? 'Choisis un mot de passe différent de l’ancien.' : e.code === 'weak_password' ? 'Mot de passe trop faible.' : 'Changement impossible. Refais une demande de lien si celui-ci a expiré.');
    }
  });
}
async function supaSignedIn(r) {
  closeDialog();
  Supa.store(Supa.fromAuth(r));
  Cloud.back = supaBackend();
  try { await cloudConnect(true); toast('Connecté ! Ta progression est en ligne.'); }
  catch (e) { Cloud.status = 'error'; renderCloudStatus(); }
}

cloudInit();
