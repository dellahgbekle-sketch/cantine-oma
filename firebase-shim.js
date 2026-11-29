/* Cantine OMA — connexion Firebase (Authentication + Firestore).
   Fournit à l'application l'objet window.claude.use('db' | 'downloads') et gère l'écran de connexion. */
(function(){
  'use strict';
  var cfg = window.FIREBASE_CONFIG || {};
  var demo = /^demo-/.test(cfg.projectId || '');      // mode test local uniquement
  var resolveDb, rejectDb;
  var dbPromise = new Promise(function(res, rej){ resolveDb = res; rejectDb = rej; });

  var downloads = {
    save: function(o){
      return new Promise(function(resolve){
        var a = document.createElement('a');
        a.href = URL.createObjectURL(o.data); a.download = o.filename;
        document.body.appendChild(a); a.click();
        setTimeout(function(){ URL.revokeObjectURL(a.href); a.remove(); resolve(); }, 1000);
      });
    }
  };
  window.claude = { use: function(name){
    if(name === 'db') return dbPromise;
    if(name === 'downloads') return Promise.resolve(downloads);
    return Promise.resolve(null);
  }};

  /* ---------- écran de connexion ---------- */
  var css = document.createElement('style');
  css.textContent =
    '#auth-overlay{position:fixed;inset:0;z-index:9999;background:#F6F8F7;display:flex;align-items:center;justify-content:center;padding:16px;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#16211D}' +
    '@media (prefers-color-scheme: dark){#auth-overlay{background:#101614;color:#E6EEEA}#auth-overlay .box{background:#18211E;border-color:#2A3733}#auth-overlay input{background:#101614;color:#E6EEEA;border-color:#2A3733}}' +
    '#auth-overlay .box{background:#fff;border:1px solid #DEE5E2;border-radius:14px;padding:26px;width:100%;max-width:380px;box-shadow:0 2px 14px rgba(20,30,26,.08)}' +
    '#auth-overlay h1{font-size:20px;margin:0 0 4px;display:flex;align-items:center;gap:10px}' +
    '#auth-overlay .mark{width:30px;height:30px;border-radius:8px;background:#0E6E66;color:#fff;display:inline-flex;align-items:center;justify-content:center;font-weight:700}' +
    '#auth-overlay p{font-size:14px;line-height:1.45;margin:8px 0}#auth-overlay label{display:block;font-size:13px;font-weight:600;margin:12px 0 4px}' +
    '#auth-overlay input{width:100%;box-sizing:border-box;padding:10px 12px;border:1px solid #CBD5D1;border-radius:8px;font-size:15px}' +
    '#auth-overlay button.main{width:100%;margin-top:16px;padding:11px;border:0;border-radius:8px;background:#0E6E66;color:#fff;font-size:15px;font-weight:600;cursor:pointer}' +
    '#auth-overlay button.main:disabled{opacity:.6;cursor:wait}' +
    '#auth-overlay button.link{background:none;border:0;color:#0E6E66;font-size:13.5px;cursor:pointer;padding:6px 0;text-decoration:underline}' +
    '#auth-overlay .err{color:#C23B3B;font-size:13.5px;margin-top:10px}#auth-overlay .ok{color:#1E7D45;font-size:13.5px;margin-top:10px}' +
    '.user-chip{display:flex;align-items:center;gap:8px;font-size:12.5px;color:var(--fg-muted)}' +
    '.user-chip button{background:none;border:1px solid var(--border);border-radius:6px;padding:3px 8px;font-size:12px;color:var(--fg);cursor:pointer}';
  document.head.appendChild(css);

  var overlay;
  function ensureOverlay(){
    if(!overlay){ overlay = document.createElement('div'); overlay.id = 'auth-overlay'; document.body.appendChild(overlay); }
    return overlay;
  }
  function hideOverlay(){ if(overlay){ overlay.remove(); overlay = null; } }
  function esc(s){ return String(s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
  function screen(inner){
    ensureOverlay().innerHTML = '<div class="box"><h1><span class="mark">C</span>Cantine OMA</h1>' + inner + '</div>';
    return overlay;
  }
  function frErr(e){
    var c = (e && e.code) || '';
    if(/invalid-credential|wrong-password|user-not-found|invalid-login/.test(c)) return 'E-mail ou mot de passe incorrect.';
    if(c === 'auth/email-already-in-use') return 'Un compte existe déjà avec cet e-mail : utilisez « Se connecter » ou « Mot de passe oublié ».';
    if(c === 'auth/weak-password') return 'Mot de passe trop court (6 caractères minimum).';
    if(c === 'auth/invalid-email') return "Cette adresse e-mail n'est pas valide.";
    if(c === 'auth/too-many-requests') return 'Trop de tentatives. Réessayez dans quelques minutes.';
    if(c === 'auth/network-request-failed') return 'Pas de connexion internet.';
    return 'Une erreur est survenue (' + (c || (e && e.message) || 'inconnue') + ').';
  }

  if(typeof firebase === 'undefined'){
    document.addEventListener('DOMContentLoaded', function(){
      screen('<p>Impossible de charger la connexion sécurisée. Vérifiez votre connexion internet puis rechargez la page.</p>' +
             '<button class="main" onclick="location.reload()">Recharger</button>');
    });
    return;
  }
  if(!demo && (!cfg.apiKey || /COLLER_ICI/.test(cfg.apiKey))){
    document.addEventListener('DOMContentLoaded', function(){
      screen('<p><strong>Configuration manquante.</strong></p><p>Ouvrez le fichier <code>config.js</code> et remplacez les valeurs « COLLER_ICI » par celles de votre projet Firebase (voir le guide de déploiement).</p>');
    });
    return;
  }

  var app = firebase.initializeApp(cfg);
  var auth = firebase.auth();
  var fs = firebase.firestore();
  try{ fs.enablePersistence({synchronizeTabs: true}).catch(function(){}); }catch(e){}

  /* ---------- base de données (API utilisée par l'application) ---------- */
  function clean(o){ return JSON.parse(JSON.stringify(o)); }   // retire les champs « undefined » refusés par Firestore
  var dbApi = {
    collection: function(name){
      var c = fs.collection(name);
      return { onSnapshot: function(ok, ko){ return c.onSnapshot(ok, ko); },
               add: function(d){ return c.add(clean(d)); } };
    },
    doc: function(path){
      var d = fs.doc(path);
      // En mode test local (pas de serveur), on n'attend pas l'accusé de réception du serveur.
      function w(p){ if(demo){ p.catch(function(){}); return Promise.resolve(); } return p; }
      return { onSnapshot: function(ok, ko){ return d.onSnapshot(ok, ko); },
               get: function(){ return d.get(); },
               set: function(x, o){ return w(o ? d.set(clean(x), o) : d.set(clean(x))); },
               update: function(x){ return w(d.update(clean(x))); },
               delete: function(){ return w(d.delete()); } };
    }
  };

  function remember(email, role){ try{ localStorage.setItem('cantine_role_' + email, role); }catch(e){} }
  function recall(email){ try{ return localStorage.getItem('cantine_role_' + email); }catch(e){ return null; } }

  function enter(user, role){
    window.CANTINE_ROLE = role;
    window.CANTINE_EMAIL = (user.email || '').toLowerCase();
    hideOverlay();
    var inner = document.querySelector('.topbar-inner');
    if(inner && !document.getElementById('user-chip')){
      var chip = document.createElement('div'); chip.className = 'user-chip'; chip.id = 'user-chip';
      var label = {admin: 'Administrateur', saisie: 'Saisie', lecture: 'Lecture seule'}[role] || role;
      chip.innerHTML = '<span>' + esc(window.CANTINE_EMAIL) + ' · ' + esc(label) + '</span><button type="button" id="logout-btn">Déconnexion</button>';
      inner.appendChild(chip);
      document.getElementById('logout-btn').addEventListener('click', function(){ auth.signOut().then(function(){ location.reload(); }); });
    }
    armLock();
    resolveDb(dbApi);
  }

  /* Verrouillage automatique après inactivité (réglage propre à chaque appareil) */
  var lockTimer = null, lockArmed = false, lastArm = 0;
  function lockMinutes(){ try{ var v = localStorage.getItem('cantine_lock_min'); return v === null ? 30 : (parseInt(v, 10) || 0); }catch(e){ return 30; } }
  function resetLock(){
    clearTimeout(lockTimer);
    var m = lockMinutes();
    if(m > 0 && !demo) lockTimer = setTimeout(function(){
      try{ sessionStorage.setItem('cantine_locked', '1'); }catch(e){}
      auth.signOut().then(function(){ location.reload(); });
    }, m * 60000);
  }
  function armLock(){
    resetLock();
    if(lockArmed) return; lockArmed = true;
    ['click', 'keydown', 'touchstart', 'mousemove', 'scroll'].forEach(function(ev){
      document.addEventListener(ev, function(){ var n = Date.now(); if(n - lastArm > 5000){ lastArm = n; resetLock(); } }, {passive: true, capture: true});
    });
    window.addEventListener('cantine-lock-change', resetLock);
  }

  function denied(user, msg){
    var o = screen('<p>' + msg + '</p><button class="main" id="a-out">Se déconnecter</button>');
    o.querySelector('#a-out').addEventListener('click', function(){ auth.signOut().then(function(){ location.reload(); }); });
  }

  async function proceed(user){
    var email = (user.email || '').toLowerCase();
    screen('<p>Vérification de votre accès…</p>');
    try{
      var snap = await fs.doc('utilisateurs/' + email).get();
      if(!snap.exists){
        return denied(user, '<strong>Accès non autorisé.</strong><br>L\'adresse <em>' + esc(email) + '</em> n\'est pas dans la liste des utilisateurs. Demandez à l\'administrateur de l\'ajouter, puis reconnectez-vous.');
      }
      var role = (snap.data() || {}).role;
      if(['admin', 'saisie', 'lecture'].indexOf(role) === -1){
        return denied(user, '<strong>Rôle invalide.</strong><br>Contactez l\'administrateur.');
      }
      remember(email, role);
      enter(user, role);
    }catch(e){
      var known = recall(email);
      if(known && (e.code === 'unavailable' || e.code === 'failed-precondition' || /offline/i.test(e.message || ''))){
        return enter(user, known);       // hors ligne : on reprend le dernier rôle connu
      }
      if(e.code === 'permission-denied'){
        return denied(user, '<strong>Accès non autorisé.</strong><br>Votre e-mail n\'est pas encore vérifié ou n\'est pas dans la liste des utilisateurs.');
      }
      denied(user, 'Impossible de vérifier votre accès (' + esc(e.code || e.message || 'erreur') + '). Vérifiez votre connexion internet puis rechargez.');
    }
  }

  function wasLocked(){ try{ var v = sessionStorage.getItem('cantine_locked'); sessionStorage.removeItem('cantine_locked'); return !!v; }catch(e){ return false; } }
  var mode = 'login';
  function loginScreen(msg, kind){
    var signup = mode === 'signup';
    var o = screen(
      '<p>' + (signup ? 'Première connexion : choisissez votre mot de passe. Utilisez l\'adresse e-mail que l\'administrateur a autorisée.' : 'Connectez-vous pour accéder à la gestion de la cantine.') + '</p>' +
      '<form id="a-form"><label for="a-email">Adresse e-mail</label><input id="a-email" type="email" autocomplete="username" required>' +
      '<label for="a-pass">Mot de passe</label><input id="a-pass" type="password" autocomplete="' + (signup ? 'new-password' : 'current-password') + '" required minlength="6">' +
      (signup ? '<label for="a-pass2">Confirmer le mot de passe</label><input id="a-pass2" type="password" autocomplete="new-password" required minlength="6">' : '') +
      '<button class="main" type="submit">' + (signup ? 'Créer mon compte' : 'Se connecter') + '</button></form>' +
      (msg ? '<div class="' + (kind || 'err') + '">' + esc(msg) + '</div>' : '') +
      (!msg && wasLocked() ? '<div class="ok">Session verrouillée après une période d\'inactivité. Reconnectez-vous.</div>' : '') +
      '<div style="margin-top:10px;display:flex;flex-direction:column;align-items:flex-start">' +
      '<button class="link" type="button" id="a-toggle">' + (signup ? 'J\'ai déjà un compte : me connecter' : 'Première connexion (créer mon mot de passe)') + '</button>' +
      (signup ? '' : '<button class="link" type="button" id="a-reset">Mot de passe oublié</button>') + '</div>');
    var form = o.querySelector('#a-form'), email = o.querySelector('#a-email'), pass = o.querySelector('#a-pass');
    form.addEventListener('submit', async function(ev){
      ev.preventDefault();
      var btn = form.querySelector('button.main'); btn.disabled = true;
      try{
        if(signup){
          if(pass.value !== o.querySelector('#a-pass2').value){ btn.disabled = false; return loginScreen('Les deux mots de passe sont différents.'); }
          await auth.createUserWithEmailAndPassword(email.value.trim(), pass.value);
        } else {
          await auth.signInWithEmailAndPassword(email.value.trim(), pass.value);
        }
      }catch(e){ var em = email.value; loginScreen(frErr(e)); document.getElementById('a-email').value = em; }
    });
    o.querySelector('#a-toggle').addEventListener('click', function(){ mode = signup ? 'login' : 'signup'; loginScreen(); });
    var rs = o.querySelector('#a-reset');
    if(rs) rs.addEventListener('click', async function(){
      var em = email.value.trim();
      if(!em){ return loginScreen("Saisissez d'abord votre adresse e-mail, puis cliquez sur « Mot de passe oublié »."); }
      try{ await auth.sendPasswordResetEmail(em); loginScreen('Un e-mail de réinitialisation a été envoyé à ' + em + '.', 'ok'); }
      catch(e){ loginScreen(frErr(e)); }
    });
  }

  var verifySent = {};
  async function verifyScreen(user, msg){
    if(!verifySent[user.uid]){ verifySent[user.uid] = true; try{ await user.sendEmailVerification(); }catch(e){} }
    var o = screen('<p>Un e-mail de vérification a été envoyé à <strong>' + esc(user.email) + '</strong>. Cliquez sur le lien qu\'il contient (pensez à vérifier les courriers indésirables), puis revenez ici.</p>' +
      '<button class="main" id="a-check">J\'ai vérifié mon e-mail</button>' +
      (msg ? '<div class="err">' + esc(msg) + '</div>' : '') +
      '<div style="margin-top:10px;display:flex;flex-direction:column;align-items:flex-start"><button class="link" id="a-resend">Renvoyer l\'e-mail</button><button class="link" id="a-out">Se déconnecter</button></div>');
    o.querySelector('#a-check').addEventListener('click', async function(){
      try{ await user.reload(); }catch(e){}
      var u = auth.currentUser;
      if(u && u.emailVerified){ try{ await u.getIdToken(true); }catch(e){} proceed(u); }
      else verifyScreen(user, "Votre e-mail n'est pas encore vérifié.");
    });
    o.querySelector('#a-resend').addEventListener('click', async function(){ try{ await user.sendEmailVerification(); verifyScreen(user, ''); }catch(e){ verifyScreen(user, frErr(e)); } });
    o.querySelector('#a-out').addEventListener('click', function(){ auth.signOut(); });
  }

  function start(){
    if(demo){            // mode test local (projet « demo-… ») : pas de connexion
      var u = {email: 'test@demo.local', uid: 'demo'};
      return enter(u, window.__TEST_ROLE || 'admin');
    }
    screen('<p>Connexion en cours…</p>');
    var seen = false;
    auth.onAuthStateChanged(function(user){
      if(!user){ seen = true; return loginScreen(); }
      if(!user.emailVerified){ return verifyScreen(user); }
      if(seen && window.CANTINE_ROLE){ return; }
      proceed(user);
    });
  }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
