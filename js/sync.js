/* Nutri — synchronisation entre appareils via un gist GitHub secret.

   Principe : un seul fichier `nutri.json` dans un gist privé sert de point de
   rendez-vous. À chaque synchro on télécharge la version distante, on la fusionne
   avec la version locale (entité par entité, le plus récent gagne), on
   ré-enregistre en local, puis on renvoie le résultat si besoin.

   Le jeton d'accès est rangé à part (clé `nutri.sync.v1`) : il n'apparaît donc
   jamais dans les sauvegardes exportées ni dans le gist lui-même. */

const Sync = (function () {
  'use strict';

  const CFG_KEY = 'nutri.sync.v1';
  const FILE = 'nutri.json';
  const DESC = 'Nutri — données de synchronisation (ne pas supprimer)';
  const API = 'https://api.github.com';
  const DEBOUNCE = 4000;      // délai après une modification locale
  const MIN_INTERVAL = 20000; // pas de synchro auto plus souvent que ça

  let cfg = loadCfg();
  let status = cfg.token ? 'idle' : 'off';
  let running = false;
  let pending = false;
  let timer = null;

  const self = {
    onStatus: null,   // (status, message) -> void
    onPulled: null    // appelé quand la fusion a modifié les données locales
  };

  /* ---------------- configuration locale ---------------- */

  function loadCfg() {
    try {
      const raw = localStorage.getItem(CFG_KEY);
      if (raw) return JSON.parse(raw);
    } catch (e) { /* configuration illisible : on repart de zéro */ }
    return { token: '', gistId: '', login: '', lastSyncAt: 0, lastError: '' };
  }

  function saveCfg() {
    try { localStorage.setItem(CFG_KEY, JSON.stringify(cfg)); } catch (e) {}
  }

  function setStatus(s, msg) {
    status = s;
    if (self.onStatus) self.onStatus(s, msg || '');
  }

  /* ---------------- appels à l'API GitHub ---------------- */

  async function gh(path, opts) {
    let res;
    try {
      res = await fetch(API + path, Object.assign({}, opts, {
        headers: Object.assign({
          'Authorization': 'Bearer ' + cfg.token,
          'Accept': 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28'
        }, (opts && opts.headers) || {})
      }));
    } catch (e) {
      throw new Error('Pas de connexion réseau');
    }
    if (res.status === 401) throw new Error('Jeton refusé : il est invalide ou a été révoqué');
    if (res.status === 403) throw new Error('Accès refusé par GitHub (permission « gist » manquante ?)');
    if (res.status === 404) throw new Error('Gist introuvable — reconfigure la synchronisation');
    if (!res.ok) throw new Error('GitHub a répondu ' + res.status);
    return res.json();
  }

  async function findOrCreateGist() {
    const list = await gh('/gists?per_page=100');
    const found = list.find(g => g.files && g.files[FILE]);
    if (found) return found.id;
    const created = await gh('/gists', {
      method: 'POST',
      body: JSON.stringify({
        description: DESC,
        public: false,
        files: { [FILE]: { content: Store.exportJSON(false) } }
      })
    });
    return created.id;
  }

  async function pull() {
    const g = await gh('/gists/' + cfg.gistId);
    const f = g.files && g.files[FILE];
    if (!f) return null;
    if (f.truncated && f.raw_url) {
      const res = await fetch(f.raw_url);
      if (!res.ok) throw new Error('Lecture du gist impossible');
      return res.text();
    }
    return f.content;
  }

  async function push(content) {
    await gh('/gists/' + cfg.gistId, {
      method: 'PATCH',
      body: JSON.stringify({ description: DESC, files: { [FILE]: { content: content } } })
    });
  }

  /* Sérialisation à clés triées : sert uniquement à comparer deux états
     sans être trompé par l'ordre des propriétés. */
  function canon(v) {
    if (v === null || typeof v !== 'object') return JSON.stringify(v);
    if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
    return '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
  }

  /* ---------------- cycle de synchronisation ---------------- */

  async function run(manual) {
    if (!cfg.token || !cfg.gistId) return false;
    if (running) { pending = true; return false; }
    // Trop tôt après la précédente : on reporte au lieu d'abandonner, sinon une
    // modification faite pendant une synchro ne serait pas envoyée.
    if (!manual && cfg.lastSyncAt && Date.now() - cfg.lastSyncAt < 2000) { schedule(); return false; }

    running = true;
    setStatus('syncing');
    try {
      const remoteText = await pull();
      let changedLocally = false;

      if (remoteText) {
        const remote = JSON.parse(remoteText);
        const before = canon(Store.state);
        Store.applyState(Store.mergeWith(remote));
        changedLocally = canon(Store.state) !== before;
      }

      const payload = Store.exportJSON(false);
      const needsPush = !remoteText || canon(JSON.parse(remoteText)) !== canon(Store.state);
      if (needsPush) await push(payload);

      cfg.lastSyncAt = Date.now();
      cfg.lastError = '';
      saveCfg();
      setStatus('ok');
      if (changedLocally && self.onPulled) self.onPulled();
      return true;
    } catch (e) {
      cfg.lastError = e.message;
      saveCfg();
      setStatus('error', e.message);
      return false;
    } finally {
      running = false;
      if (pending) { pending = false; setTimeout(() => run(false), 800); }
    }
  }

  function schedule() {
    if (!cfg.token) return;
    clearTimeout(timer);
    timer = setTimeout(() => run(false), DEBOUNCE);
  }

  function maybeSync() {
    if (!cfg.token) return;
    if (Date.now() - (cfg.lastSyncAt || 0) < MIN_INTERVAL) return;
    run(false);
  }

  /* ---------------- connexion / déconnexion ---------------- */

  async function connect(token) {
    cfg.token = String(token || '').trim();
    if (!cfg.token) throw new Error('Jeton vide');
    setStatus('syncing');
    try {
      const user = await gh('/user');
      cfg.login = user.login;
      cfg.gistId = await findOrCreateGist();
      saveCfg();
      await run(true);
      return cfg;
    } catch (e) {
      cfg.token = '';
      cfg.gistId = '';
      saveCfg();
      setStatus('off', e.message);
      throw e;
    }
  }

  function disconnect() {
    cfg = { token: '', gistId: '', login: '', lastSyncAt: 0, lastError: '' };
    saveCfg();
    clearTimeout(timer);
    setStatus('off');
  }

  /* ---------------- démarrage ---------------- */

  function init() {
    Store.onChange = schedule;

    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') maybeSync();
    });
    window.addEventListener('online', function () { run(false); });
    window.addEventListener('focus', maybeSync);

    if (cfg.token && cfg.gistId) run(true);
    else setStatus(cfg.token ? 'idle' : 'off');
  }

  Object.assign(self, {
    init: init,
    connect: connect,
    disconnect: disconnect,
    sync: run,
    schedule: schedule
  });

  // defineProperties, pas Object.assign : sinon les getters seraient figés
  // à leur valeur du moment de la copie.
  Object.defineProperties(self, {
    enabled:  { get: function () { return !!(cfg.token && cfg.gistId); } },
    status:   { get: function () { return status; } },
    login:    { get: function () { return cfg.login; } },
    gistId:   { get: function () { return cfg.gistId; } },
    lastSyncAt: { get: function () { return cfg.lastSyncAt; } },
    lastError:  { get: function () { return cfg.lastError; } },
    tokenUrl: { get: function () { return 'https://github.com/settings/tokens/new?scopes=gist&description=Nutri%20sync'; } },
    gistUrl:  { get: function () { return cfg.gistId ? 'https://gist.github.com/' + cfg.gistId : ''; } }
  });

  return self;
})();
